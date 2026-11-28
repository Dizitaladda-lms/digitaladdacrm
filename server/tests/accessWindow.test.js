import { describe, expect, it } from "vitest";
import {
  getIstTimeParts,
  isAfterEveningLogoutCutoff,
  isRoleSubjectToEveningLogout,
} from "../utils/accessWindow.js";

describe("7:00 PM IST auto-logout access window", () => {
  it("allows employees during daytime hours before 7:00 PM IST", () => {
    // 18:59:59 IST = 13:29:59 UTC
    const beforeCutoff = new Date("2026-11-28T13:29:59.000Z");
    expect(getIstTimeParts(beforeCutoff).hour).toBe(18);
    expect(isAfterEveningLogoutCutoff(beforeCutoff)).toBe(false);
  });

  it("blocks employees at and after 7:00 PM IST", () => {
    // 19:00:00 IST = 13:30:00 UTC
    const atCutoff = new Date("2026-11-28T13:30:00.000Z");
    expect(getIstTimeParts(atCutoff).hour).toBe(19);
    expect(isAfterEveningLogoutCutoff(atCutoff)).toBe(true);

    // 23:30:00 IST = 18:00:00 UTC
    const lateNight = new Date("2026-11-28T18:00:00.000Z");
    expect(isAfterEveningLogoutCutoff(lateNight)).toBe(true);
  });

  it("resumes access at 6:00 AM IST", () => {
    // 05:59:00 IST = 00:29:00 UTC
    const earlyMorning = new Date("2026-11-28T00:29:00.000Z");
    expect(isAfterEveningLogoutCutoff(earlyMorning)).toBe(true);

    // 06:00:00 IST = 00:30:00 UTC
    const sixAmIst = new Date("2026-11-28T00:30:00.000Z");
    expect(isAfterEveningLogoutCutoff(sixAmIst)).toBe(false);
  });

  it("applies cutoff to employees/HR/managers and exempts SUPER_ADMIN", () => {
    expect(isRoleSubjectToEveningLogout("EMPLOYEE")).toBe(true);
    expect(isRoleSubjectToEveningLogout("COUNSELLOR")).toBe(true);
    expect(isRoleSubjectToEveningLogout("HR")).toBe(true);
    expect(isRoleSubjectToEveningLogout("MANAGER")).toBe(true);
    expect(isRoleSubjectToEveningLogout("SUPER_ADMIN")).toBe(false);
  });
});
