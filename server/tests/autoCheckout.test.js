import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockAutoCheckOutOpenAttendances } = vi.hoisted(() => ({
  mockAutoCheckOutOpenAttendances: vi.fn(),
}));

vi.mock("../config/db.js", () => ({
  default: { query: vi.fn(), connect: vi.fn() },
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
  autoCheckOutOpenAttendancesRepository: mockAutoCheckOutOpenAttendances,
  getMyAttendanceHistoryRepository: vi.fn(),
  getHRAttendanceReportsRepository: vi.fn(),
  getHRAttendanceMonthlyExportRepository: vi.fn(),
  findApprovedRosterDayForDateRepository: vi.fn(),
  findEmployeeByIdForAttendanceRepository: vi.fn(),
  upsertEmployeeAttendanceByHRRepository: vi.fn(),
  getEmployeeAttendanceQuotaSummaryRepository: vi.fn(),
}));

vi.mock("../repositories/employeeRepository.js", () => ({
  findEmployeeByUserIdRepository: vi.fn(),
}));

import { runScheduledAutoCheckout } from "../services/attendanceService.js";

describe("runScheduledAutoCheckout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAutoCheckOutOpenAttendances.mockResolvedValue([]);
  });

  it("before 7:00 PM IST only closes missed past-date check-ins (includeToday = false)", async () => {
    // 18:30:00 IST = 13:00:00 UTC
    const beforeSevenPm = new Date("2026-11-30T13:00:00.000Z");
    await runScheduledAutoCheckout(beforeSevenPm);

    expect(mockAutoCheckOutOpenAttendances).toHaveBeenCalledWith({
      date: "2026-11-30",
      checkOutTime: "2026-11-30T13:30:00.000Z",
      includeToday: false,
    });
  });

  it("at and after 7:00 PM IST closes today's open check-ins at 7:00 PM IST (includeToday = true)", async () => {
    // 19:05:00 IST = 13:35:00 UTC
    const afterSevenPm = new Date("2026-11-30T13:35:00.000Z");
    await runScheduledAutoCheckout(afterSevenPm);

    expect(mockAutoCheckOutOpenAttendances).toHaveBeenCalledWith({
      date: "2026-11-30",
      checkOutTime: "2026-11-30T13:30:00.000Z",
      includeToday: true,
    });
  });
});
