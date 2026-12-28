export const getSafeLeadHref = (rawUrl) => {
  const cleaned = String(rawUrl || "").trim();
  if (!cleaned) return null;
  if (/^https?:\/\//i.test(cleaned)) return cleaned;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(cleaned)) {
    return `https://${cleaned}`;
  }
  return null;
};

export const formatLeadLinkLabel = (rawUrl, maxLength = 34) => {
  const cleaned = String(rawUrl || "").trim();
  if (!cleaned) return "";
  const withoutProtocol = cleaned.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/+$/, "");
  if (withoutProtocol.length <= maxLength) return withoutProtocol;
  return `${withoutProtocol.slice(0, maxLength - 1)}…`;
};
