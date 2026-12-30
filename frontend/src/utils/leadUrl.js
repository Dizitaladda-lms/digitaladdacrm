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

const toTitleCase = (slug) =>
  String(slug || "")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());

export const getLeadPageAndOriginInfo = (lead = {}) => {
  const rawUrl = String(lead.landing_page_url || "").trim();
  const href = getSafeLeadHref(rawUrl);

  let hostLabel = "";
  let pathLabel = "";
  let readablePage = String(lead.utm_term || "").trim();

  if (rawUrl) {
    try {
      const parsed = new URL(href || (rawUrl.startsWith("http") ? rawUrl : `https://${rawUrl}`));
      hostLabel = parsed.hostname.replace(/^www\./i, "");
      const pathname = parsed.pathname.replace(/\/+$/, "") || "/";
      pathLabel = pathname;
      if (!readablePage) {
        if (pathname === "/") {
          readablePage = "Home Page";
        } else {
          const segments = pathname.split("/").filter(Boolean);
          readablePage = toTitleCase(segments[segments.length - 1] || pathname);
        }
      }
    } catch {
      if (!readablePage) {
        readablePage = formatLeadLinkLabel(rawUrl, 30);
      }
    }
  }

  const rawFormOrThing = String(lead.utm_content || "").trim();
  const formOrThing = rawFormOrThing
    ? /^[a-z0-9_-]+$/i.test(rawFormOrThing) && /[_-]/.test(rawFormOrThing)
      ? toTitleCase(rawFormOrThing)
      : rawFormOrThing
    : "";
  const medium = String(lead.utm_medium || "").trim();
  const campaign = String(lead.campaign_name || lead.utm_campaign || "").trim();

  const originParts = [];
  if (formOrThing) originParts.push(formOrThing);
  else if (campaign) originParts.push(campaign);
  if (medium && !originParts.includes(medium)) originParts.push(medium);

  return {
    href,
    hostLabel,
    pathLabel,
    readablePage,
    originTag: originParts.join(" • "),
    formOrThing,
    medium,
    campaign,
  };
};
