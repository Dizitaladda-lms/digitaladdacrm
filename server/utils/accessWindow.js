export const EVENING_LOGOUT_HOUR_IST = 19; // 7:00 PM IST
export const MORNING_RESUME_HOUR_IST = 6; // 6:00 AM IST

export const getIstTimeParts = (date = new Date()) => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const read = (type) => Number(parts.find((p) => p.type === type)?.value || 0);
  const rawHour = read("hour");
  return {
    hour: rawHour === 24 ? 0 : rawHour,
    minute: read("minute"),
    second: read("second"),
  };
};

export const isAfterEveningLogoutCutoff = (date = new Date()) => {
  const { hour } = getIstTimeParts(date);
  return hour >= EVENING_LOGOUT_HOUR_IST || hour < MORNING_RESUME_HOUR_IST;
};

export const isRoleSubjectToEveningLogout = (role) =>
  String(role || "").toUpperCase() !== "SUPER_ADMIN";
