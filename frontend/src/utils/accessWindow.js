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

export const isRoleSubjectToEveningLogout = (role) =>
  String(role || "").toUpperCase() !== "SUPER_ADMIN";

export const isAfterEveningLogoutCutoff = (date = new Date()) => {
  const { hour } = getIstTimeParts(date);
  return hour >= EVENING_LOGOUT_HOUR_IST || hour < MORNING_RESUME_HOUR_IST;
};

export const getMsUntilEveningLogout = (date = new Date()) => {
  const { hour, minute, second } = getIstTimeParts(date);
  if (hour >= EVENING_LOGOUT_HOUR_IST || hour < MORNING_RESUME_HOUR_IST) {
    return 0;
  }
  const currentSeconds = hour * 3600 + minute * 60 + second;
  const cutoffSeconds = EVENING_LOGOUT_HOUR_IST * 3600;
  return Math.max(0, (cutoffSeconds - currentSeconds) * 1000);
};
