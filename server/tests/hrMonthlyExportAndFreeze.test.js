import { beforeEach, describe, expect, it, vi } from "vitest";
import zlib from "zlib";

const {
  mockGetHRAttendanceMonthlyExport,
  mockFindEmployeeById,
  mockUpdateEmployee,
  mockUpdateUser,
  mockClientQuery,
} = vi.hoisted(() => ({
  mockGetHRAttendanceMonthlyExport: vi.fn(),
  mockFindEmployeeById: vi.fn(),
  mockUpdateEmployee: vi.fn(),
  mockUpdateUser: vi.fn(),
  mockClientQuery: vi.fn(),
}));

vi.mock("../config/db.js", () => ({
  default: { query: vi.fn(), connect: vi.fn() },
  withTransaction: vi.fn(async (fn) => fn({ query: mockClientQuery })),
}));

vi.mock("../repositories/attendanceRepository.js", () => ({
  getAttendanceSettingsRepository: vi.fn(),
  upsertAttendanceSettingRepository: vi.fn(),
  getWhitelistedIPsRepository: vi.fn(),
  addWhitelistedIPRepository: vi.fn(),
  deleteWhitelistedIPRepository: vi.fn(),
  findEmployeeBiometricRepository: vi.fn(),
  saveEmployeeBiometricRepository: vi.fn(),
  deleteEmployeeBiometricRepository: vi.fn(),
  getPendingBiometricApprovalsRepository: vi.fn(),
  saveEmployeeBiometricChallengeRepository: vi.fn(),
  consumeEmployeeBiometricChallengeRepository: vi.fn(),
  updateEmployeeBiometricCounterRepository: vi.fn(),
  approveBiometricRepository: vi.fn(),
  rejectBiometricRepository: vi.fn(),
  findTodayAttendanceRepository: vi.fn(),
  createAttendanceCheckInRepository: vi.fn(),
  updateAttendanceCheckOutRepository: vi.fn(),
  autoCheckOutOpenAttendancesRepository: vi.fn(),
  getMyAttendanceHistoryRepository: vi.fn(),
  getHRAttendanceReportsRepository: vi.fn(),
  getHRAttendanceMonthlyExportRepository: mockGetHRAttendanceMonthlyExport,
  findEmployeeByIdForAttendanceRepository: vi.fn(),
  upsertEmployeeAttendanceByHRRepository: vi.fn(),
  getEmployeeAttendanceQuotaSummaryRepository: vi.fn(),
}));

vi.mock("../repositories/employeeRepository.js", () => ({
  getNextEmployeeCodeRepository: vi.fn(),
  createEmployeeRepository: vi.fn(),
  findEmployeeByIdRepository: mockFindEmployeeById,
  findEmployeeByEmailRepository: vi.fn(),
  findEmployeeByMobileRepository: vi.fn(),
  findEmployeeByCodeRepository: vi.fn(),
  updateEmployeeRepository: mockUpdateEmployee,
  deleteEmployeeRepository: vi.fn(),
  restoreEmployeeRepository: vi.fn(),
  getEmployeesRepository: vi.fn(),
  getActiveCounsellorsForLeadAssignmentRepository: vi.fn(),
  getEmployeeStatisticsRepository: vi.fn(),
  getEmployeePerformanceRepository: vi.fn(),
  findEmployeeByUserIdRepository: vi.fn(),
}));

vi.mock("../repositories/userRepository.js", () => ({
  createUserRepository: vi.fn(),
  findUserByEmailRepository: vi.fn(),
  updateUserRepository: mockUpdateUser,
  softDeleteUserRepository: vi.fn(),
  restoreUserRepository: vi.fn(),
}));

vi.mock("../services/reportVisibilityPolicy.js", () => ({
  invalidateReportVisibilityCache: vi.fn(),
}));

vi.mock("../utils/auditLogger.js", () => ({
  default: vi.fn().mockResolvedValue(undefined),
}));

import { buildXlsxBuffer } from "../utils/xlsxBuilder.js";
import { exportHRAttendanceMonthlyExcelService } from "../services/attendanceService.js";
import { toggleEmployeeFreezeService } from "../services/employeeService.js";

const extractZipEntries = (buf) => {
  const files = {};
  let offset = 0;
  while (offset + 30 <= buf.length && buf.readUInt32LE(offset) === 0x04034b50) {
    const compressedSize = buf.readUInt32LE(offset + 18);
    const nameLen = buf.readUInt16LE(offset + 26);
    const extraLen = buf.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLen + extraLen;
    const name = buf.subarray(nameStart, nameStart + nameLen).toString("utf8");
    const compressed = buf.subarray(dataStart, dataStart + compressedSize);
    files[name] = zlib.inflateRawSync(compressed).toString("utf8");
    offset = dataStart + compressedSize;
  }
  return files;
};

describe("buildXlsxBuffer", () => {
  it("builds a valid OOXML .xlsx ZIP archive with multiple sheets", () => {
    const buffer = buildXlsxBuffer([
      {
        name: "Monthly Summary",
        rows: [
          ["Employee", "Present"],
          ["Aarav & Co <Test>", 22],
        ],
      },
      {
        name: "Daily Attendance",
        rows: [
          ["Date", "Status"],
          ["2026-11-01", "PRESENT"],
        ],
      },
    ]);

    expect(buffer.readUInt32LE(0)).toBe(0x04034b50);
    const entries = extractZipEntries(buffer);
    expect(entries["[Content_Types].xml"]).toContain("sheet1.xml");
    expect(entries["[Content_Types].xml"]).toContain("sheet2.xml");
    expect(entries["xl/workbook.xml"]).toContain("Monthly Summary");
    expect(entries["xl/workbook.xml"]).toContain("Daily Attendance");
    expect(entries["xl/worksheets/sheet1.xml"]).toContain("Aarav &amp; Co &lt;Test&gt;");
    expect(entries["xl/worksheets/sheet2.xml"]).toContain("PRESENT");
  });
});

describe("exportHRAttendanceMonthlyExcelService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects non-HR roles", async () => {
    await expect(
      exportHRAttendanceMonthlyExcelService({ month: "2026-11" }, { id: 1, role: "EMPLOYEE" })
    ).rejects.toThrow("not authorized");
  });

  it("aggregates monthly summary and generates an .xlsx workbook for HR", async () => {
    mockGetHRAttendanceMonthlyExport.mockResolvedValue([
      {
        employee_id: 10,
        employee_name: "Priya Sharma",
        employee_code: "EMP010",
        designation: "Counsellor",
        role: "COUNSELLOR",
        employee_status: "ACTIVE",
        department_name: "Admissions",
        date: "2026-11-01",
        status: "PRESENT",
        work_mode: "OFFICE",
        check_in_time: "2026-11-01T04:30:00.000Z",
        check_out_time: "2026-11-01T13:00:00.000Z",
        live_hours: "8.50",
        is_office_wifi: true,
      },
      {
        employee_id: 10,
        employee_name: "Priya Sharma",
        employee_code: "EMP010",
        designation: "Counsellor",
        role: "COUNSELLOR",
        employee_status: "ACTIVE",
        department_name: "Admissions",
        date: "2026-11-02",
        status: "LATE",
        work_mode: "WFH",
        check_in_time: "2026-11-02T05:15:00.000Z",
        check_out_time: "2026-11-02T13:15:00.000Z",
        live_hours: "8.00",
        is_office_wifi: false,
      },
      {
        employee_id: 10,
        employee_name: "Priya Sharma",
        employee_code: "EMP010",
        designation: "Counsellor",
        role: "COUNSELLOR",
        employee_status: "ACTIVE",
        department_name: "Admissions",
        date: "2026-11-03",
        status: "HALF_DAY",
        work_mode: "OFFICE",
        check_in_time: "2026-11-03T04:30:00.000Z",
        check_out_time: "2026-11-03T08:30:00.000Z",
        live_hours: "4.00",
        is_office_wifi: true,
      },
      {
        employee_id: 10,
        employee_name: "Priya Sharma",
        employee_code: "EMP010",
        designation: "Counsellor",
        role: "COUNSELLOR",
        employee_status: "ACTIVE",
        department_name: "Admissions",
        date: "2026-11-04",
        status: "ABSENT",
        work_mode: "OFFICE",
        check_in_time: null,
        check_out_time: null,
        live_hours: "0.00",
        is_office_wifi: false,
      },
    ]);

    const result = await exportHRAttendanceMonthlyExcelService(
      { month: "2026-11" },
      { id: 2, role: "HR" }
    );

    expect(result.fileName).toBe("attendance-monthly-2026-11.xlsx");
    expect(result.totalEmployees).toBe(1);
    expect(result.totalRows).toBe(4);

    const entries = extractZipEntries(result.buffer);
    expect(entries["xl/worksheets/sheet1.xml"]).toContain(
      "Total Attended Days (Present + Late + Half Day)"
    );
    expect(entries["xl/worksheets/sheet1.xml"]).toContain("Priya Sharma");
    // 1 Present + 1 Late + 1 Half Day = 3 attended days; 8.5 + 8 + 4 = 20.5 hours
    expect(entries["xl/worksheets/sheet1.xml"]).toContain("<v>3</v>");
    expect(entries["xl/worksheets/sheet1.xml"]).toContain("<v>20.5</v>");
    expect(entries["xl/worksheets/sheet2.xml"]).toContain("2026-11-02");
  });
});

describe("toggleEmployeeFreezeService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockClientQuery.mockResolvedValue({ rows: [] });
  });

  it("blocks non-HR/Admin roles from freezing accounts", async () => {
    await expect(
      toggleEmployeeFreezeService(5, true, { id: 1, role: "MANAGER" })
    ).rejects.toThrow("Only HR or an administrator");
  });

  it("prevents freezing own account", async () => {
    mockFindEmployeeById.mockResolvedValue({
      id: 5,
      user_id: 99,
      role: "HR",
      status: "ACTIVE",
    });

    await expect(
      toggleEmployeeFreezeService(5, true, { id: 99, role: "HR" })
    ).rejects.toThrow("cannot freeze your own account");
  });

  it("prevents HR from freezing SUPER_ADMIN or ADMIN accounts", async () => {
    mockFindEmployeeById.mockResolvedValue({
      id: 1,
      user_id: 1,
      role: "SUPER_ADMIN",
      status: "ACTIVE",
    });

    await expect(
      toggleEmployeeFreezeService(1, true, { id: 2, role: "HR" })
    ).rejects.toThrow("HR cannot freeze Admin or Super Admin");
  });

  it("freezes an employee account, deactivates user, and revokes refresh tokens", async () => {
    mockFindEmployeeById.mockResolvedValue({
      id: 12,
      user_id: 42,
      role: "COUNSELLOR",
      status: "ACTIVE",
    });
    mockUpdateEmployee.mockResolvedValue({ id: 12, status: "SUSPENDED" });
    mockUpdateUser.mockResolvedValue({ id: 42, is_active: false });

    const res = await toggleEmployeeFreezeService(12, true, { id: 2, role: "HR" });

    expect(res.status).toBe("SUSPENDED");
    expect(mockUpdateEmployee).toHaveBeenCalledWith(expect.anything(), 12, {
      status: "SUSPENDED",
      updated_by: 2,
    });
    expect(mockUpdateUser).toHaveBeenCalledWith(expect.anything(), 42, {
      is_active: false,
      is_deleted: false,
    });
    expect(mockClientQuery).toHaveBeenCalledWith(
      expect.stringContaining("UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP"),
      [42]
    );
  });

  it("unfreezes an employee account and reactivates user", async () => {
    mockFindEmployeeById.mockResolvedValue({
      id: 12,
      user_id: 42,
      role: "COUNSELLOR",
      status: "SUSPENDED",
    });
    mockUpdateEmployee.mockResolvedValue({ id: 12, status: "ACTIVE" });
    mockUpdateUser.mockResolvedValue({ id: 42, is_active: true });

    const res = await toggleEmployeeFreezeService(12, false, { id: 2, role: "HR" });

    expect(res.status).toBe("ACTIVE");
    expect(mockUpdateUser).toHaveBeenCalledWith(expect.anything(), 42, {
      is_active: true,
      is_deleted: false,
    });
  });
});
