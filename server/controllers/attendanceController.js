import asyncHandler from "../utils/asyncHandler.js";
import ApiResponse from "../utils/ApiResponse.js";
import {
  getMyBiometricStatusService,
  getBiometricRegistrationOptionsService,
  getBiometricAuthenticationOptionsService,
  getBiometricFaceChallengeService,
  registerBiometricService,
  resetEmployeeBiometricService,
  getPendingBiometricApprovalsService,
  approveBiometricService,
  rejectBiometricService,
  checkInAttendanceService,
  checkOutAttendanceService,
  syncOfflineAttendanceService,
  getMyAttendanceHistoryService,
  getHRAttendanceReportsService,
  exportHRAttendanceMonthlyExcelService,
  getOfficeIPsService,
  addOfficeIPService,
  deleteOfficeIPService,
  upsertEmployeeAttendanceByHRService,
  getAttendanceSettingsService,
  updateAttendanceSettingsService,
  getEmployeeAttendanceQuotaSummaryService,
} from "../services/attendanceService.js";
import {
  getCompanyPresenceService,
  setEmployeePresenceStatusService,
  setEmployeeWorkModeService,
} from "../services/employeePresenceService.js";

export const getMyBiometricStatus = asyncHandler(async (req, res) => {
  const targetDate = req.query.date || null;
  const result = await getMyBiometricStatusService(req.user, targetDate, req);
  return res.status(200).json(new ApiResponse(200, result, "Biometric status fetched successfully."));
});

export const registerBiometric = asyncHandler(async (req, res) => {
  const result = await registerBiometricService(req.body, req.user, req);
  const message = result.face_registered
    ? "Passkey and attendance face registered and locked."
    : "Passkey registered and locked.";
  return res.status(201).json(new ApiResponse(201, result, message));
});

export const getBiometricRegistrationOptions = asyncHandler(async (req, res) => {
  const result = await getBiometricRegistrationOptionsService(req.user);
  return res.status(200).json(new ApiResponse(200, result, "Passkey registration options created."));
});

export const getBiometricAuthenticationOptions = asyncHandler(async (req, res) => {
  const result = await getBiometricAuthenticationOptionsService(req.user);
  return res.status(200).json(new ApiResponse(200, result, "Passkey authentication options created."));
});

export const getBiometricFaceChallenge = asyncHandler(async (req, res) => {
  const result = await getBiometricFaceChallengeService(req.user, req.body?.purpose, req);
  return res.status(200).json(new ApiResponse(200, result, "Face verification challenge created."));
});

export const resetEmployeeBiometric = asyncHandler(async (req, res) => {
  const targetId = req.params.employeeId || req.body?.employee_id;
  const result = await resetEmployeeBiometricService(targetId, req.user);
  return res.status(200).json(new ApiResponse(200, result, "Biometric credential reset successfully. User can now register a new biometric."));
});

export const getPendingBiometricApprovals = asyncHandler(async (req, res) => {
  const result = await getPendingBiometricApprovalsService(req.user);
  return res.status(200).json(new ApiResponse(200, result, "Pending biometric approvals fetched successfully."));
});

export const approveBiometric = asyncHandler(async (req, res) => {
  const result = await approveBiometricService(req.params.id, req.user);
  return res.status(200).json(new ApiResponse(200, result, "Employee passkey approved successfully."));
});

export const rejectBiometric = asyncHandler(async (req, res) => {
  const { reason } = req.body || {};
  const result = await rejectBiometricService(req.params.id, reason, req.user);
  return res.status(200).json(new ApiResponse(200, result, "Employee passkey rejected."));
});

export const checkInAttendance = asyncHandler(async (req, res) => {
  const result = await checkInAttendanceService(req.body, req.user, req);
  return res.status(200).json(new ApiResponse(200, result, "Attendance check-in marked successfully."));
});

export const checkOutAttendance = asyncHandler(async (req, res) => {
  const result = await checkOutAttendanceService(req.body, req.user, req);
  return res.status(200).json(new ApiResponse(200, result, "Attendance check-out marked successfully."));
});

export const getMyAttendanceHistory = asyncHandler(async (req, res) => {
  const result = await getMyAttendanceHistoryService(req.query, req.user);
  return res.status(200).json(new ApiResponse(200, result, "Personal attendance history fetched successfully."));
});

export const getHRAttendanceReports = asyncHandler(async (req, res) => {
  const result = await getHRAttendanceReportsService(req.query, req.user);
  return res.status(200).json(new ApiResponse(200, result, "HR attendance reports fetched successfully."));
});

export const exportHRAttendanceMonthlyExcel = asyncHandler(async (req, res) => {
  const { buffer, fileName } = await exportHRAttendanceMonthlyExcelService(req.query, req.user);
  res.setHeader(
    "Content-Type",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  );
  res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
  return res.status(200).send(buffer);
});

export const getCompanyPresence = asyncHandler(async (req, res) => {
  const result = await getCompanyPresenceService(req.query.date);
  return res.status(200).json(new ApiResponse(200, result, "Company presence retrieved."));
});

export const setEmployeeWorkMode = asyncHandler(async (req, res) => {
  const result = await setEmployeeWorkModeService(
    req.params.employeeId,
    req.body?.work_mode,
    req.user
  );
  return res.status(200).json(new ApiResponse(200, result, "Employee work mode updated."));
});

export const setEmployeePresenceStatus = asyncHandler(async (req, res) => {
  const result = await setEmployeePresenceStatusService(
    req.params.employeeId,
    req.body?.status,
    req.user
  );
  return res.status(200).json(new ApiResponse(200, result, "Employee presence status updated."));
});

export const getOfficeIPs = asyncHandler(async (req, res) => {
  const result = await getOfficeIPsService();
  return res.status(200).json(new ApiResponse(200, result, "Whitelisted Office Wi-Fi IPs fetched successfully."));
});

export const addOfficeIP = asyncHandler(async (req, res) => {
  const result = await addOfficeIPService(req.body);
  return res.status(201).json(new ApiResponse(201, result, "Office Wi-Fi IP whitelisted successfully."));
});

export const deleteOfficeIP = asyncHandler(async (req, res) => {
  const result = await deleteOfficeIPService(req.params.id);
  return res.status(200).json(new ApiResponse(200, result, "Office Wi-Fi IP deleted successfully."));
});

export const upsertEmployeeAttendanceByHR = asyncHandler(async (req, res) => {
  const payload = {
    ...req.body,
    employee_id: req.params.employeeId || req.body?.employee_id,
  };
  const result = await upsertEmployeeAttendanceByHRService(payload, req.user, req);
  return res
    .status(200)
    .json(new ApiResponse(200, result, "Employee attendance saved & updated successfully."));
});

export const syncOfflineAttendance = asyncHandler(async (req, res) => {
  const result = await syncOfflineAttendanceService(req.body, req.user, req);
  return res
    .status(200)
    .json(new ApiResponse(200, result, "Offline attendance synchronized successfully."));
});

export const getAttendanceSettings = asyncHandler(async (req, res) => {
  const result = await getAttendanceSettingsService(req);
  return res.status(200).json(new ApiResponse(200, result, "Attendance settings fetched successfully."));
});

export const updateAttendanceSettings = asyncHandler(async (req, res) => {
  const result = await updateAttendanceSettingsService(req.body, req.user, req);
  return res.status(200).json(new ApiResponse(200, result, "Attendance settings updated successfully."));
});

export const getEmployeeAttendanceQuotaSummary = asyncHandler(async (req, res) => {
  const employeeId = req.params.employeeId;
  const date = req.query.date;
  const result = await getEmployeeAttendanceQuotaSummaryService(employeeId, date, req.user);
  return res.status(200).json(new ApiResponse(200, result, "Employee quota summary fetched successfully."));
});


