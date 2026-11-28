import { Router } from "express";

import {
  createEmployeeController,
  getAllEmployeesController,
  getLeadAssigneesController,
  getEmployeeByIdController,
  updateEmployeeController,
  toggleEmployeeFreezeController,
  deleteEmployeeController,
  restoreEmployeeController,
  getEmployeeStatisticsController,
  getEmployeePerformanceController,
  getMyPerformanceController,
  getMyLeadsController,
  getEmployeeApprovalRequestsController,
  approveEmployeeApprovalRequestController,
  rejectEmployeeApprovalRequestController,
} from "../controllers/employeeController.js";

import authenticate from "../middleware/authMiddleware.js";
import authorize from "../middleware/authorize.js";
import roleMiddleware from "../middleware/roleMiddleware.js";
import PERMISSIONS from "../constants/permissions.js";
import deviceAdminMiddleware from "../middleware/deviceAdminMiddleware.js";
import {
  getEmployeeDeviceOverviewController,
  renameEmployeeDeviceController,
  revokeEmployeeDeviceController,
} from "../controllers/deviceController.js";
import {
  getHREmployeeDocuments,
  getHREmployeeDocumentAccessUrl,
} from "../controllers/employeeDocument.controller.js";

import {
  validateCreateEmployee,
  validateUpdateEmployee,
  validateEmployeeId,
  validateEmployeeFilters,
} from "../validators/employee.validator.js";

const router = Router();

/**
 * =====================================================
 * Static Routes (Must be defined BEFORE /:id dynamic routes)
 * =====================================================
 */
router.get(
  "/my-leads",
  authenticate,
  getMyLeadsController
);

router.get(
  "/my-performance",
  authenticate,
  getMyPerformanceController
);

router.get(
  "/lead-assignees",
  authenticate,
  roleMiddleware("SALES_HEAD", "MANAGER", "ADMIN"),
  getLeadAssigneesController
);

router.get(
  "/statistics",
  authenticate,
  authorize(PERMISSIONS.VIEW_EMPLOYEE),
  getEmployeeStatisticsController
);

router.get(
  "/approval-requests",
  authenticate,
  roleMiddleware("SUPER_ADMIN"),
  getEmployeeApprovalRequestsController
);

// Aadhaar, PAN and other employee documents are sensitive: HR and Super Admin only.
router.get(
  "/documents",
  authenticate,
  roleMiddleware("HR", "SUPER_ADMIN"),
  getHREmployeeDocuments
);

router.get(
  "/documents/:id/access",
  authenticate,
  roleMiddleware("HR", "SUPER_ADMIN"),
  getHREmployeeDocumentAccessUrl
);

router.get(
  "/:id/devices",
  authenticate,
  deviceAdminMiddleware,
  validateEmployeeId,
  getEmployeeDeviceOverviewController
);

router.patch(
  "/:id/devices/:deviceId",
  authenticate,
  deviceAdminMiddleware,
  validateEmployeeId,
  renameEmployeeDeviceController
);

router.post(
  "/:id/devices/:deviceId/revoke",
  authenticate,
  deviceAdminMiddleware,
  validateEmployeeId,
  revokeEmployeeDeviceController
);

router.post(
  "/approval-requests/:id/approve",
  authenticate,
  roleMiddleware("SUPER_ADMIN"),
  validateEmployeeId,
  approveEmployeeApprovalRequestController
);

router.post(
  "/approval-requests/:id/reject",
  authenticate,
  roleMiddleware("SUPER_ADMIN"),
  validateEmployeeId,
  rejectEmployeeApprovalRequestController
);

/**
 * =====================================================
 * Employee CRUD & Dynamic Parameterized Routes
 * =====================================================
 */
router.post(
  "/",
  authenticate,
  authorize(PERMISSIONS.CREATE_EMPLOYEE),
  validateCreateEmployee,
  createEmployeeController
);

router.get(
  "/",
  authenticate,
  authorize(PERMISSIONS.VIEW_EMPLOYEE),
  validateEmployeeFilters,
  getAllEmployeesController
);

router.get(
  "/:id/performance",
  authenticate,
  authorize(PERMISSIONS.VIEW_EMPLOYEE),
  validateEmployeeId,
  getEmployeePerformanceController
);

router.get(
  "/:id",
  authenticate,
  authorize(PERMISSIONS.VIEW_EMPLOYEE),
  validateEmployeeId,
  getEmployeeByIdController
);

router.put(
  "/:id",
  authenticate,
  authorize(PERMISSIONS.UPDATE_EMPLOYEE),
  validateEmployeeId,
  validateUpdateEmployee,
  updateEmployeeController
);

router.patch(
  "/:id/freeze",
  authenticate,
  authorize(PERMISSIONS.UPDATE_EMPLOYEE),
  validateEmployeeId,
  toggleEmployeeFreezeController
);

router.delete(
  "/:id",
  authenticate,
  authorize(PERMISSIONS.DELETE_EMPLOYEE),
  validateEmployeeId,
  deleteEmployeeController
);

router.patch(
  "/:id/restore",
  authenticate,
  authorize(PERMISSIONS.RESTORE_EMPLOYEE),
  validateEmployeeId,
  restoreEmployeeController
);

export default router;
