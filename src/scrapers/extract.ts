import { Page } from "puppeteer";
import { ProductSource, RawExtract, ScrapedProduct } from "./types";

/**
 * Runs INSIDE the page (serialized to the browser). Gathers raw strings using
 * site-specific selectors plus universal JSON-LD / Open Graph signals. All
 * numeric parsing happens back in Node (normalize()).
 */
function inPage(source: string): RawExtract {
  const text = (sel: string): string | null => {
    const el = document.querySelector(sel);
    const t = el?.textContent?.trim();
    return t ? t : null;
  };
  const pick = (sels: string[]): string | null => {
    for (const s of sels) {
      const t = text(s);
      if (t) return t;
    }
    return null;
  };
  const attr = (sel: string, name: string): string | null =>
    document.querySelector(sel)?.getAttribute(name) || null;
  const meta = (prop: string): string | null =>
    document
      .querySelector(`meta[property="${prop}"], meta[name="${prop}"]`)
      ?.getAttribute("content") || null;

  const jsonLd = Array.from(
    document.querySelectorAll('script[type="application/ld+json"]')
  )
    .map((s) => s.textContent || "")
    .filter(Boolean);

  const ogTitle = meta("og:title");
  const ogImage = meta("og:image");
  const pageTitle = document.title || null;

  let title: string | null = null;
  let brand: string | null = null;
  let priceText: string | null = null;
  let mrpText: string | null = null;
  let ratingText: string | null = null;
  let ratingsCountText: string | null = null;
  let availability: string | null = null;
  let highlights: string[] = [];
  let description: string | null = null;
  let images: string[] = [];
  let blocked = false;

  if (source === "amazon") {
    blocked =
      /robot check|captcha|not a robot/i.test(pageTitle || "") ||
      !!document.querySelector('form[action*="validateCaptcha"]');

    title = text("#productTitle");
    brand = pick(["#bylineInfo", "#brand", "a#bylineInfo"]);
    priceText = pick([
      "#corePriceDisplay_desktop_feature_div .a-price .a-offscreen",
      "#corePrice_feature_div .a-price .a-offscreen",
      ".a-price .a-offscreen",
      "#priceblock_ourprice",
      "#priceblock_dealprice",
    ]);
    mrpText = pick([
      "#corePriceDisplay_desktop_feature_div .a-text-price .a-offscreen",
      ".basisPrice .a-offscreen",
      "span.a-price.a-text-price .a-offscreen",
      "#listPrice",
    ]);
    ratingText =
      attr("#acrPopover", "title") ||
      pick(['span[data-hook="rating-out-of-text"]', "#averageCustomerReviews .a-icon-alt"]);
    ratingsCountText = text("#acrCustomerReviewText");
    availability = pick(["#availability .a-color-success", "#availability"]);
    highlights = Array.from(
      document.querySelectorAll("#feature-bullets li span.a-list-item")
    )
      .map((el) => el.textContent?.trim() || "")
      .filter((t) => t && !/hide|show more/i.test(t));
    description = text("#productDescription");

    // Amazon stores every resolution in a JSON map on the main image.
    const dyn =
      attr("#landingImage", "data-a-dynamic-image") ||
      attr("#imgBlkFront", "data-a-dynamic-image") ||
      attr("#main-image", "data-a-dynamic-image");
    if (dyn) {
      try {
        images = Object.keys(JSON.parse(dyn));
      } catch {
        /* ignore */
      }
    }
    if (images.length === 0) {
      const main = attr("#landingImage", "src") || attr("#imgBlkFront", "src");
      if (main) images = [main];
    }
  } else if (source === "flipkart") {
    title = pick(["span.B_NuCI", ".VU-ZEz", "h1 span", "h1"]);
    priceText = pick([
      "div._30jeq3._16Jk6d",
      ".Nx9bqj.CxhGGd",
      "._30jeq3",
      "div._25b18c ._30jeq3",
    ]);
    mrpText = pick(["div._3I9_wc._2p6lqe", ".yRaY8j", "._3I9_wc"]);
    ratingText = pick(["div._3LWZlK", ".XQDdHH", "._3LWZlK"]);
    ratingsCountText = pick(["span._2_R_DZ", ".Wphh3N"]);
    highlights = Array.from(
      document.querySelectorAll(
        "div._2418kt li, ._7eSDEz li, li._21Ahn-, ._1mXcCf li"
      )
    )
      .map((el) => el.textContent?.trim() || "")
      .filter(Boolean);
    description = pick(["div._1mXcCf", "div.X3BRps"]);
    // Flipkart CDN images live on *.flixcart.com/rukminim*.
    images = Array.from(document.querySelectorAll("img"))
      .map((img) => (img as HTMLImageElement).src)
      .filter((src) => /rukmini|flixcart/i.test(src));
  } else if (source === "croma") {
    // Croma (SAP Hybris). Server-rendered JSON-LD carries most fields; these
    // DOM selectors are a best-effort supplement.
    title = pick(["h1.pd-title", "h1.pdp-title", ".pdp-e-i-head h1", "h1"]);
    priceText = pick([
      "#pdp-product-price .amount",
      ".pdpPrice .amount",
      "#pdp-product-price",
      "span.amount",
    ]);
    mrpText = pick([".prevPrice", ".old-price", ".pdpPrevPrice", "del"]);
    highlights = Array.from(
      document.querySelectorAll(".cp-highlights li, .pd-highlights li, .pdpKeyFeatures li")
    )
      .map((el) => el.textContent?.trim() || "")
      .filter(Boolean);
    description = pick([".cp-productdetail", "#product-overview", ".pd-summary"]);
    // Croma images live on media.croma.com.
    images = Array.from(document.querySelectorAll("img"))
      .map((img) => (img as HTMLImageElement).src)
      .filter((src) => /croma\.com|media\.croma/i.test(src));
  } else if (source === "reliance") {
    // Reliance Digital uses hashed styled-component class names, so DOM
    // selectors are unreliable — rely mostly on JSON-LD / OG in normalize().
    title = pick(["h1.pdp__title", ".pdp__title", "h1"]);
    priceText = pick([".pdp__offerPrice", "#sec_pdp_offerprice", ".pdp__priceSection span"]);
    mrpText = pick([".pdp__mrpInfo", ".pdp__mrpPrice", "del"]);
    description = pick([".pdp__productDesc", "#pdp_desc", ".product-description"]);
    // Reliance images live on rukminim*/reliancedigital CDN paths.
    images = Array.from(document.querySelectorAll("img"))
      .map((img) => (img as HTMLImageElement).src)
      .filter((src) => /reliancedigital|rrdms|rukmini/i.test(src));
  }

  return {
    title,
    brand,
    priceText,
    mrpText,
    ratingText,
    ratingsCountText,
    availability,
    images,
    highlights,
    description,
    ogTitle,
    ogImage,
    jsonLd,
    pageTitle,
    blocked,
  };
}

export async function extractRaw(
  page: Page,
  source: ProductSource
): Promise<RawExtract> {
  return page.evaluate(inPage, source);
}

// ── Node-side normalization ────────────────────────────────────────────────

export function parsePrice(text: string | null): number | null {
  if (!text) return null;
  // Keep digits, dots, commas; drop currency symbols/words.
  const cleaned = text.replace(/[^\d.,]/g, "");
  if (!cleaned) return null;
  // Indian formatting: commas are thousands separators.
  const n = Number(cleaned.replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function parseRating(text: string | null): number | null {
  if (!text) return null;
  const m = text.match(/(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n <= 5 ? n : null;
}

export function parseCount(text: string | null): number | null {
  if (!text) return null;
  const cleaned = text.replace(/[^\d]/g, "");
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

// Pull a Product node out of any of the page's JSON-LD blobs.
function productFromJsonLd(blobs: string[]): any | null {
  for (const blob of blobs) {
    try {
      const parsed = JSON.parse(blob);
      const nodes = Array.isArray(parsed)
        ? parsed
        : parsed["@graph"] && Array.isArray(parsed["@graph"])
        ? parsed["@graph"]
        : [parsed];
      for (const node of nodes) {
        const t = node && node["@type"];
        const isProduct = Array.isArray(t)
          ? t.includes("Product")
          : t === "Product";
        if (isProduct) return node;
      }
    } catch {
      /* ignore malformed blobs */
    }
  }
  return null;
}

export function normalize(
  raw: RawExtract,
  source: ProductSource,
  url: string
): ScrapedProduct {
  const ld = productFromJsonLd(raw.jsonLd);

  const offers = ld
    ? Array.isArray(ld.offers)
      ? ld.offers[0]
      : ld.offers
    : null;

  const title = raw.title || ld?.name || raw.ogTitle || raw.pageTitle || null;

  const brand =
    raw.brand ||
    (typeof ld?.brand === "string" ? ld.brand : ld?.brand?.name) ||
    null;

  const price = parsePrice(raw.priceText) ?? parsePrice(offers?.price ?? null);
  const mrp = parsePrice(raw.mrpText) ?? parsePrice(offers?.highPrice ?? null);

  const currency =
    offers?.priceCurrency ||
    (raw.priceText && /₹|inr|rs/i.test(raw.priceText) ? "INR" : null);

  const rating =
    parseRating(raw.ratingText) ??
    (ld?.aggregateRating?.ratingValue != null
      ? parseRating(String(ld.aggregateRating.ratingValue))
      : null);

  const ratingsCount =
    parseCount(raw.ratingsCountText) ??
    (ld?.aggregateRating?.reviewCount != null
      ? parseCount(String(ld.aggregateRating.reviewCount))
      : null);

  // Merge + dedupe images from DOM, JSON-LD and OG.
  const ldImages: string[] = ld?.image
    ? Array.isArray(ld.image)
      ? ld.image
      : [ld.image]
    : [];
  const images = Array.from(
    new Set(
      [...raw.images, ...ldImages, raw.ogImage || ""]
        .map((s) => (s || "").trim())
        .filter((s) => /^https?:\/\//.test(s))
    )
  ).slice(0, 12);

  let discountPercent: number | null = null;
  if (price != null && mrp != null && mrp > price) {
    discountPercent = Math.round(((mrp - price) / mrp) * 100);
  }

  return {
    source,
    url,
    title,
    brand,
    price,
    mrp,
    currency,
    discountPercent,
    rating,
    ratingsCount,
    availability: raw.availability,
    images,
    highlights: raw.highlights.slice(0, 15),
    description: raw.description || ld?.description || null,
    scrapedAt: new Date().toISOString(),
  };
}
