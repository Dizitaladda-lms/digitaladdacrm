import express from "express";
import validate from "../middleware/validate.js";
import { capturePublicLeadValidator } from "../validators/leadCapture.validator.js";
import { capturePublicLead } from "../controllers/leadCaptureController.js";
import {
  verifyMetaWebhook,
  receiveMetaWebhook,
} from "../controllers/metaWebhookController.js";
import { receiveGoogleWebhook } from "../controllers/googleWebhookController.js";

const router = express.Router();

const KNOWN_SOURCES = [
  "META",
  "GOOGLE",
  "MAIN_WEBSITE",
  "WEBSITE",
  "LANDING_PAGE",
  "INSTAGRAM",
  "WHATSAPP",
  "REFERRAL",
  "OFFLINE",
  "CALL",
  "MANUAL",
  "DIRECT",
  "OTHER",
];

// Website attribution rule: paid campaign subdomains are landing pages, while
// every `www` host is treated as a main website enquiry. Keep this separate
// from the brand/domain mapping below so `ads.nidads.com` can still route to
// the Nidads team without being reported as a main-website lead.
const getWebsiteSourceByHost = (rawDomain) => {
  const candidate = String(rawDomain || "").trim().toLowerCase();
  if (!candidate) return null;

  let hostname = candidate;
  try {
    hostname = new URL(
      candidate.startsWith("http") ? candidate : `https://${candidate}`
    ).hostname.toLowerCase();
  } catch {
    hostname = candidate.split("/")[0].split(":")[0];
  }

  if (hostname.startsWith("ads.")) return "LANDING_PAGE";
  if (hostname.startsWith("www.")) return "MAIN_WEBSITE";
  return null;
};

/**
 * Payload Normalizer for External Website / Public Form submissions
 * Maps camelCase fields (fullName, phoneNumber, course, centre, campaignId)
 * to DB snake_case columns (full_name, mobile, interested_course, preferred_centre, campaign_id).
 */
const normalizePublicLeadPayload = (req, res, next) => {
  if (req.body) {
    if (!req.body.full_name && req.body.name) {
      req.body.full_name = req.body.name;
    }
    if (!req.body.full_name && req.body.fullName) {
      req.body.full_name = req.body.fullName;
    }
    if (!req.body.email && req.body.email_id) {
      req.body.email = req.body.email_id;
    }
    if (!req.body.mobile) {
      req.body.mobile =
        req.body.phoneNumber || req.body.phone || req.body.mobileNumber || req.body.contact || "";
    }
    if (req.body.mobile) {
      const cleaned = String(req.body.mobile).replace(/\D/g, "");
      req.body.mobile = cleaned.length >= 10 ? cleaned.slice(-10) : cleaned;
    }
    // Course normalization from multiple possible input formats / names
    const extractCourse = (obj) => {
      if (!obj || typeof obj !== "object") return "";
      const raw =
        obj.interested_course ||
        obj.interestedCourse ||
        obj.course ||
        obj.course_name ||
        obj.courseName ||
        obj.courses ||
        obj.selectedCourse ||
        obj.selected_course ||
        obj.select_course ||
        obj.selectCourse ||
        obj.choose_course ||
        obj.chooseCourse ||
        obj.program ||
        obj.programs ||
        obj.program_name ||
        obj.programName ||
        obj.subject ||
        obj.subjects ||
        obj.training ||
        obj.stream ||
        obj.service ||
        obj.service_name ||
        obj.serviceName ||
        obj.interest ||
        obj.interested_in ||
        obj.interestedIn ||
        obj.qualification ||
        "";

      if (Array.isArray(raw)) {
        return raw
          .map((item) => (typeof item === "object" ? item?.name || item?.label || item?.title || item?.value || "" : item))
          .filter(Boolean)
          .join(", ");
      }
      if (typeof raw === "object" && raw !== null) {
        return raw.name || raw.label || raw.title || raw.value || "";
      }
      return String(raw || "").trim();
    };

    let courseVal = extractCourse(req.body);
    if (!courseVal && req.body.formData) courseVal = extractCourse(req.body.formData);
    if (!courseVal && req.body.data) courseVal = extractCourse(req.body.data);
    if (!courseVal && req.body.fields) courseVal = extractCourse(req.body.fields);
    if (!courseVal && req.body.payload) courseVal = extractCourse(req.body.payload);
    if (!courseVal && req.query) courseVal = extractCourse(req.query);

    if (courseVal) {
      req.body.interested_course = courseVal;
      req.body.course = courseVal;
      req.body.course_name = courseVal;
    }

    if (!req.body.preferred_centre) {
      req.body.preferred_centre =
        req.body.centre || req.body.preferredCentre || req.body.campus || req.body.branch || "";
    }
    if (!req.body.campaign_id && req.body.campaignId) {
      req.body.campaign_id = req.body.campaignId;
    }

    if (!req.body.landing_page_url) {
      req.body.landing_page_url =
        req.body.page_url ||
        req.body.pageUrl ||
        req.body.source_url ||
        req.body.sourceUrl ||
        req.body.landingPageUrl ||
        req.body.url ||
        req.body.referrer ||
        req.headers.referer ||
        req.headers.origin ||
        null;
    }

    // Extract UTM & form/CTA/page details from URL query or body fields
    if (req.body.landing_page_url) {
      try {
        const parsedUrl = new URL(
          String(req.body.landing_page_url).startsWith("http")
            ? req.body.landing_page_url
            : `https://${req.body.landing_page_url}`
        );
        if (!req.body.utm_source && parsedUrl.searchParams.get("utm_source")) {
          req.body.utm_source = parsedUrl.searchParams.get("utm_source");
        }
        if (!req.body.utm_medium && parsedUrl.searchParams.get("utm_medium")) {
          req.body.utm_medium = parsedUrl.searchParams.get("utm_medium");
        }
        if (!req.body.utm_campaign && parsedUrl.searchParams.get("utm_campaign")) {
          req.body.utm_campaign = parsedUrl.searchParams.get("utm_campaign");
        }
        if (!req.body.utm_content && parsedUrl.searchParams.get("utm_content")) {
          req.body.utm_content = parsedUrl.searchParams.get("utm_content");
        }
        if (!req.body.utm_term && parsedUrl.searchParams.get("utm_term")) {
          req.body.utm_term = parsedUrl.searchParams.get("utm_term");
        }
      } catch {
        // Ignore malformed URLs during UTM extraction
      }
    }

    // Capture which form / chatbot / popup / button / widget on the page submitted the lead
    const rawOriginWidget =
      req.body.utm_content ||
      req.body.form_name ||
      req.body.formName ||
      req.body.form_type ||
      req.body.formType ||
      req.body.form_id ||
      req.body.formId ||
      req.body.source_form ||
      req.body.sourceForm ||
      req.body.widget ||
      req.body.widget_name ||
      req.body.widgetName ||
      req.body.bot_name ||
      req.body.botName ||
      req.body.chat_source ||
      req.body.chatSource ||
      req.body.popup_name ||
      req.body.popupName ||
      req.body.component ||
      req.body.cta ||
      req.body.button_text ||
      req.body.buttonText ||
      req.body.section ||
      req.body.channel ||
      req.body.lead_channel ||
      req.body.leadChannel ||
      req.body.source_detail ||
      req.body.sourceDetail ||
      req.body.lead_type ||
      req.body.leadType ||
      req.body.trigger ||
      "";

    const rawSourceHint = String(req.body.source || req.body.leadSource || "").trim();
    const rawMsgHint = String(req.body.message || req.body.remarks || req.body.notes || "").trim();

    let resolvedOriginWidget = String(rawOriginWidget || "").trim();
    if (!resolvedOriginWidget && rawSourceHint) {
      const hintUpper = rawSourceHint.toUpperCase().replace(/\s+/g, "_");
      if (!KNOWN_SOURCES.includes(hintUpper) && !["NIDADS.COM", "NIGAPE.COM"].includes(hintUpper)) {
        resolvedOriginWidget = rawSourceHint;
      } else if (hintUpper === "WHATSAPP" && req.body.landing_page_url) {
        resolvedOriginWidget = "WhatsApp Widget";
      }
    }
    if (!resolvedOriginWidget && rawMsgHint) {
      const lowerMsg = rawMsgHint.toLowerCase();
      if (lowerMsg.includes("chatbot") || lowerMsg.includes("ai bot") || lowerMsg.includes("live chat")) {
        resolvedOriginWidget = "Chatbot";
      } else if (lowerMsg.includes("brochure")) {
        resolvedOriginWidget = "Brochure Download";
      } else if (lowerMsg.includes("popup")) {
        resolvedOriginWidget = "Popup Form";
      } else if (lowerMsg.includes("callback") || lowerMsg.includes("call back")) {
        resolvedOriginWidget = "Callback Form";
      }
    }

    if (resolvedOriginWidget && !req.body.utm_content) {
      req.body.utm_content = resolvedOriginWidget.slice(0, 150);
    }

    const pageLabel =
      req.body.utm_term ||
      req.body.page_name ||
      req.body.pageName ||
      req.body.page_title ||
      req.body.pageTitle ||
      "";
    if (pageLabel && !req.body.utm_term) {
      req.body.utm_term = String(pageLabel).trim().slice(0, 150);
    }

    // 1. Domain normalization: identify main websites, agency, and registered brands
    let rawDomain =
      req.body.domain ||
      req.body.domains ||
      req.body.websiteDomain ||
      req.body.sourceDomain ||
      req.body.brand ||
      req.body.domainName ||
      req.body.website ||
      "";

    if (!rawDomain) {
      const urlCandidate =
        req.body.landing_page_url || req.headers.referer || req.headers.origin || "";
      if (urlCandidate) {
        try {
          const urlObj = new URL(
            urlCandidate.startsWith("http") ? urlCandidate : `https://${urlCandidate}`
          );
          rawDomain = urlObj.hostname;
        } catch {
          rawDomain = urlCandidate;
        }
      }
    }

    const rawSource = String(
      req.body.source || req.body.leadSource || ""
    ).trim();

    const domainLower = String(rawDomain).toLowerCase();
    const sourceLower = rawSource.toLowerCase();

    const isAgency =
      domainLower.includes("client") ||
      domainLower.includes("dizitaladdaagency") ||
      sourceLower.includes("agency");

    // Prefer the actual page URL for attribution. A form may send a brand
    // name (for routing) in `domain`, but the page host is what determines
    // whether it is an ad landing page or the main website.
    const websiteSourceByHost = getWebsiteSourceByHost(
      req.body.landing_page_url || rawDomain
    );
    let isMainWebsite = websiteSourceByHost === "MAIN_WEBSITE";

    if (isAgency) {
      req.body.domain = "www.dizitaladdaagency.com";
      req.body.source = "AGENCY_WEBSITE";
      req.body.is_agency_lead = true;
    } else if (domainLower.includes("nidads")) {
      req.body.domain = "Nidads";
    } else if (domainLower.includes("nipage") || domainLower.includes("nigape")) {
      req.body.domain = "Nigape";
    } else if (domainLower.includes("iidad")) {
      req.body.domain = "www.iidad.com";
      isMainWebsite = true;
    } else if (domainLower.includes("nihacs")) {
      req.body.domain = "Nihacs";
    } else if (domainLower.includes("hackingvidya")) {
      req.body.domain = "HackingVidya";
    } else if (domainLower.includes("languagevidya")) {
      req.body.domain = "LanguageVidya";
    } else if (domainLower.includes("designingvidya")) {
      req.body.domain = "DesigningVidya";
    } else if (domainLower.includes("nifase")) {
      req.body.domain = "Nifase";
    } else if (domainLower.includes("dizitaladda")) {
      req.body.domain = "DizitalAdda";
    } else if (rawDomain) {
      req.body.domain = rawDomain;
    } else {
      req.body.domain = "DizitalAdda";
    }

    // Service, Budget, Message / Subject normalization for agency & client leads
    if (req.body.service) {
      req.body.service = String(req.body.service).trim();
      if (!req.body.interested_course) {
        req.body.interested_course = req.body.service;
      }
    }
    if (req.body.budget) {
      req.body.budget = String(req.body.budget).trim();
    }

    const msg = req.body.message || req.body.subject || req.body.remarks || req.body.notes || "";
    const extraDetails = [];
    if (req.body.service) extraDetails.push(`Service: ${req.body.service}`);
    if (req.body.budget) extraDetails.push(`Budget: ${req.body.budget}`);
    if (msg) extraDetails.push(`Inquiry: ${msg}`);

    if (extraDetails.length > 0 && !req.body.remarks) {
      req.body.remarks = extraDetails.join(" | ");
    }

    // 2. Source normalization: preserve the server-assigned website brand
    // source; otherwise classify `ads.*` as landing pages and `www.*` as
    // main website enquiries.
    const upperSource = rawSource.toUpperCase().replace(/\s+/g, "_");

    if (isAgency) {
      req.body.source = "AGENCY_WEBSITE";
    } else if (["NIDADS.COM", "NIGAPE.COM"].includes(upperSource)) {
      req.body.source = upperSource.toLowerCase();
    } else if (websiteSourceByHost) {
      req.body.source = websiteSourceByHost;
    } else if (
      isMainWebsite ||
      upperSource === "MAIN_WEBSITE" ||
      upperSource === "MAIN WEBSITE" ||
      rawSource.toLowerCase().includes("main website")
    ) {
      req.body.source = "MAIN_WEBSITE";
    } else if (KNOWN_SOURCES.includes(upperSource)) {
      req.body.source = upperSource;
    } else if (
      upperSource.includes("META") ||
      upperSource.includes("FB") ||
      upperSource.includes("FACEBOOK")
    ) {
      req.body.source = "META";
    } else if (
      upperSource.includes("GOOGLE") ||
      upperSource.includes("GADS") ||
      upperSource.includes("ADWORDS")
    ) {
      req.body.source = "GOOGLE";
    } else if (upperSource.includes("INSTA")) {
      req.body.source = "INSTAGRAM";
    } else if (upperSource.includes("WHATSAPP")) {
      req.body.source = "WHATSAPP";
    } else if (upperSource.includes("WEB")) {
      req.body.source = isMainWebsite ? "MAIN_WEBSITE" : "WEBSITE";
    } else {
      req.body.source = isMainWebsite ? "MAIN_WEBSITE" : "LANDING_PAGE";
    }

    if (!req.body.redirect_url && req.body.redirect) {
      req.body.redirect_url = req.body.redirect;
    }
  }
  next();
};

/**
 * =====================================================
 * Meta (Facebook/Instagram) Lead Ads Webhook
 * =====================================================
 */
router.get("/meta-webhook", verifyMetaWebhook);
router.post("/meta-webhook", receiveMetaWebhook);

/**
 * =====================================================
 * Google Ads Lead Form Webhook
 * =====================================================
 */
router.post("/google-webhook", receiveGoogleWebhook);

/**
 * =====================================================
 * Public Lead Capture Endpoint (Forms / Webhooks / Zapier)
 * Supports /leads, /lead, and root /
 * =====================================================
 */
router.post(
  ["/leads", "/lead", "/"],
  normalizePublicLeadPayload,
  capturePublicLeadValidator,
  validate,
  capturePublicLead
);

export default router;
