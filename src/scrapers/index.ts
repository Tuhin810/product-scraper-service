import { Page } from "puppeteer";
import { config } from "../config";
import { logger } from "../logger";
import { newScrapePage, disposePage } from "../browser";
import { abortError, badRequest, blockedError } from "../errors";
import { extractRaw, normalize } from "./extract";
import { ProductSource, ScrapedProduct } from "./types";

export { scrapeListing } from "./listing";
export { CATEGORIES } from "./categories";

export function detectSource(rawUrl: string): ProductSource {
  let host: string;
  try {
    host = new URL(rawUrl).hostname.toLowerCase();
  } catch {
    return "unknown";
  }
  if (host.includes("amazon.")) return "amazon";
  if (host.includes("flipkart.")) return "flipkart";
  if (host.includes("croma.")) return "croma";
  if (host.includes("reliancedigital.")) return "reliance";
  return "unknown";
}

// Best-effort wait for the meaningful content to render. We never hard-fail
// here: even if the ideal selector is missing we still try to extract.
async function waitForContent(page: Page, source: ProductSource): Promise<void> {
  const selectorMap: Record<string, string> = {
    amazon: "#productTitle, #corePriceDisplay_desktop_feature_div, .a-price",
    flipkart: "span.B_NuCI, .VU-ZEz, ._30jeq3, .Nx9bqj",
    croma: "h1.pd-title, .pdpPrice, #pdp-product-price, .amount",
    reliance: "h1.pdp__title, .pdp__offerPrice, .pdp__priceSection",
  };
  // For unknown/JSON-LD-driven pages, any JSON-LD or OG image is enough.
  const selectors =
    selectorMap[source] || 'script[type="application/ld+json"], meta[property="og:title"]';
  try {
    await page.waitForSelector(selectors, { timeout: 8000 });
  } catch {
    // give late-rendering prices a short grace period
    await new Promise((r) => setTimeout(r, 1500));
  }
}

export interface ScrapeOptions {
  signal?: AbortSignal;
}

export async function scrape(
  url: string,
  { signal }: ScrapeOptions = {}
): Promise<ScrapedProduct> {
  const source = detectSource(url);
  if (source === "unknown") {
    throw badRequest(
      "Only Amazon, Flipkart, Croma and Reliance Digital product URLs are supported."
    );
  }

  const page = await newScrapePage();
  let aborted = false;

  const cleanup = async () => {
    await disposePage(page);
  };
  const onAbort = () => {
    aborted = true;
    // Closing the page rejects the in-flight goto/evaluate promptly.
    cleanup();
  };

  if (signal) {
    if (signal.aborted) {
      await cleanup();
      throw abortError();
    }
    signal.addEventListener("abort", onAbort);
  }

  const startedAt = Date.now();
  try {
    logger.info("Scrape started", { source, url });
    await page.goto(url, {
      waitUntil: "domcontentloaded",
      timeout: config.scrapeTimeoutMs,
    });
    await waitForContent(page, source);

    const raw = await extractRaw(page, source);
    if (raw.blocked) throw blockedError();

    const product = normalize(raw, source, page.url());
    logger.info("Scrape finished", {
      source,
      ms: Date.now() - startedAt,
      title: product.title?.slice(0, 60),
      price: product.price,
      images: product.images.length,
    });
    return product;
  } catch (err) {
    if (aborted) throw abortError();
    throw err;
  } finally {
    if (signal) signal.removeEventListener("abort", onAbort);
    await cleanup();
  }
}
