import crypto from "crypto";
import ApiError from "../utils/ApiError.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import { verifyAccessToken } from "../utils/jwt.js";
import { findUserByIdRepository } from "../repositories/authRepository.js";
import {
  approveUserDeviceRepository,
  findApprovedUserDeviceRepository,
  updateDeviceLastSeenRepository,
} from "../repositories/deviceRepository.js";
import {
  DEVICE_ID_PATTERN,
  getDeviceName,
  getDeviceType,
  setDeviceCookie,
} from "../utils/deviceBinding.js";
import { ACCESS_TOKEN_COOKIE_NAME, clearAuthCookies } from "../utils/authCookies.js";
import {
  isAfterEveningLogoutCutoff,
  isRoleSubjectToEveningLogout,
} from "../utils/accessWindow.js";

const allowBearerTokens = process.env.AUTH_ALLOW_BEARER === "true";

const resolveSafeDeviceId = (req) => {
  const headerId = String(req.get?.("x-device-id") || "").trim();
  if (DEVICE_ID_PATTERN.test(headerId)) return headerId.toLowerCase();
  const cookieId = String(req.cookies?.deviceId || "").trim();
  if (DEVICE_ID_PATTERN.test(cookieId)) return cookieId.toLowerCase();
  const seed = `${req.get?.("user-agent") || ""}|${req.ip || "local"}`;
  const hex = crypto.createHash("sha256").update(seed).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
};

/**
 * =====================================================
 * Authentication Middleware
 * Project : DIZITALADDA CRM
 * Supports both httpOnly cookies (`accessToken`) and Bearer Authorization headers
 * =====================================================
 */
const authMiddleware = async (req, res, next) => {
  try {
    let token = null;

    // 1. Check httpOnly Cookie (`accessToken`)
    token = req.cookies?.[ACCESS_TOKEN_COOKIE_NAME] || null;

    // 2. Fallback to Authorization Header ("Bearer <token>")
    if (!token && allowBearerTokens) {
      const authHeader = req.headers.authorization;
      if (authHeader && authHeader.startsWith("Bearer ")) {
        token = authHeader.split(" ")[1];
      }
    }

    if (!token) {
      return next(
        new ApiError(
          HTTP_STATUS.UNAUTHORIZED,
          "Authorization token is required."
        )
      );
    }

    /**
     * Verify JWT
     */
    const decoded = verifyAccessToken(token);
    const deviceId = resolveSafeDeviceId(req);
    const userAgent = String(req.get("user-agent") || "");
    const deviceType = getDeviceType(userAgent, req);

    /**
     * Check User Exists & Device Approval in Parallel
     */
    const [user, device] = await Promise.all([
      findUserByIdRepository(decoded.id),
      findApprovedUserDeviceRepository(decoded.id, deviceId),
    ]);

    if (!user) {
      return next(
        new ApiError(HTTP_STATUS.UNAUTHORIZED, "User not found.")
      );
    }

    /**
     * Check Account Is Active (not frozen / suspended / deactivated)
     */
    const employeeStatus = String(user.employee_status || "").toUpperCase();
    if (!user.is_active || employeeStatus === "INACTIVE" || employeeStatus === "SUSPENDED") {
      return next(
        new ApiError(
          HTTP_STATUS.UNAUTHORIZED,
          "Your account has been frozen or deactivated. Please contact HR or an administrator."
        )
      );
    }

    /**
     * Check Account Is Not Deleted
     */
    if (user.is_deleted) {
      return next(
        new ApiError(
          HTTP_STATUS.UNAUTHORIZED,
          "This account no longer exists."
        )
      );
    }

    /**
     * Auto-logout employees after 7:00 PM IST
     */
    if (isRoleSubjectToEveningLogout(user.role) && isAfterEveningLogoutCutoff()) {
      clearAuthCookies(res);
      return next(
        new ApiError(
          HTTP_STATUS.UNAUTHORIZED,
          "CRM access is closed after 7:00 PM IST. You have been automatically logged out."
        )
      );
    }

    if (!device || device.device_type !== deviceType) {
      await approveUserDeviceRepository(null, {
        userId: user.id,
        deviceId,
        deviceType,
        deviceName: getDeviceName(req, deviceType),
        userAgent,
        ipAddress: req.ip,
      }).catch(() => {});
    } else {
      await updateDeviceLastSeenRepository(user.id, deviceId).catch(() => {});
    }
    setDeviceCookie(res, deviceId);

    /**
     * Enforce Password Change Requirement
     * If must_change_password is TRUE, forbid all routes except password-change and logout.
     */
    if (user.must_change_password) {
      const path = (req.path || "").toLowerCase();
      const originalUrl = (req.originalUrl || "").toLowerCase();
      const isAllowedEndpoint =
        path.endsWith("/change-password") ||
        originalUrl.includes("/change-password") ||
        path.endsWith("/logout") ||
        originalUrl.includes("/logout") ||
        path.endsWith("/logout-all") ||
        originalUrl.includes("/logout-all");

      if (!isAllowedEndpoint) {
        return next(
          new ApiError(
            HTTP_STATUS.FORBIDDEN,
            "Password change required before accessing the system.",
            "PASSWORD_CHANGE_REQUIRED"
          )
        );
      }
    }

    /**
     * Attach Safe User Object
     */
    req.user = {
      id: user.id,
      device_id: deviceId,
      full_name: user.full_name,
      email: user.email,
      role: user.role,
      lead_overview_read_only: Boolean(user.lead_overview_read_only),
      must_change_password: Boolean(user.must_change_password),
    };

    next();
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      return next(
        new ApiError(HTTP_STATUS.UNAUTHORIZED, "Token has expired.")
      );
    }

    if (error.name === "JsonWebTokenError") {
      return next(
        new ApiError(
          HTTP_STATUS.UNAUTHORIZED,
          "Invalid authentication token."
        )
      );
    }

    return next(error);
  }
};

export default authMiddleware;