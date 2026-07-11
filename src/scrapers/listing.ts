import { Page } from "puppeteer";
import { config } from "../config";
import { logger } from "../logger";
import { newScrapePage, disposePage } from "../browser";
import { abortError, badRequest, blockedError } from "../errors";
import { parsePrice, parseRating, parseCount } from "./extract";
import { ProductSource, RawCard, ScrapedCard } from "./types";
import { categoryById, listingUrl } from "./categories";

/**
 * Runs INSIDE the page. Reads the product cards off a search-results grid.
 * Returns `{ blocked }` separately so Node can decide to throw a captcha error.
 * Everything else is raw strings — parsing happens back in Node.
 */
function inPageListing(
  source: string,
  limit: number
): { blocked: boolean; cards: RawCard[] } {
  const pageTitle = document.title || "";
  const cards: RawCard[] = [];

  if (source === "amazon") {
    const blocked =
      /robot check|captcha|not a robot/i.test(pageTitle) ||
      !!document.querySelector('form[action*="validateCaptcha"]');

    // Include both organic (s-search-result) and other product tiles
    // (s-result-item[data-asin]); dedupe by ASIN. This roughly doubles the
    // count vs. organic-only.
    const results = Array.from(
      document.querySelectorAll(
        'div[data-component-type="s-search-result"], div.s-result-item[data-asin]'
      )
    );
    const seenAsin = new Set<string>();
    for (const el of results) {
      if (cards.length >= limit) break;
      const asin = el.getAttribute("data-asin");
      if (!asin || seenAsin.has(asin)) continue;
      seenAsin.add(asin);

      const linkEl =
        el.querySelector("h2 a") ||
        el.querySelector("a.a-link-normal.s-line-clamp-2") ||
        el.querySelector("a.a-link-normal.s-no-outline");
      let href = linkEl?.getAttribute("href") || "";
      if (href && href.startsWith("/")) href = "https://www.amazon.in" + href;
      if (!href) href = "https://www.amazon.in/dp/" + asin;

      const title =
        el.querySelector("h2 span")?.textContent?.trim() ||
        el.querySelector("h2 a span")?.textContent?.trim() ||
        el.querySelector("img.s-image")?.getAttribute("alt") ||
        null;

      const priceText =
        el.querySelector(".a-price .a-offscreen")?.textContent?.trim() || null;
      const mrpText =
        el.querySelector(".a-text-price .a-offscreen")?.textContent?.trim() ||
        null;
      const ratingText =
        el.querySelector(".a-icon-alt")?.textContent?.trim() || null;
      const ratingsCountText =
        el
          .querySelector("span.a-size-base.s-underline-text")
          ?.textContent?.trim() ||
        el
          .querySelector(".a-size-base.s-underline-text")
          ?.textContent?.trim() ||
        null;
      const image =
        el.querySelector("img.s-image")?.getAttribute("src") || null;

      if (!title && !priceText) continue; // skip empty/ad shells
      cards.push({
        href,
        title,
        priceText,
        mrpText,
        ratingText,
        ratingsCountText,
        image,
      });
    }
    return { blocked, cards };
  }

  // ── Flipkart / Croma / Reliance: markup varies a lot per category, so go
  // generic. All three use `/p/` product URLs. Collect every product anchor,
  // climb to its card container, and read from there. ──
  const host =
    source === "croma"
      ? "https://www.croma.com"
      : source === "reliance"
      ? "https://www.reliancedigital.in"
      : "https://www.flipkart.com";
  const seen = new Set<string>();
  const anchors = Array.from(
    document.querySelectorAll('a[href*="/p/"]')
  ) as HTMLAnchorElement[];

  for (const a of anchors) {
    if (cards.length >= limit) break;
    const rawHref = a.getAttribute("href") || "";
    if (!rawHref) continue;
    const key = rawHref.split("?")[0];
    if (seen.has(key)) continue;
    seen.add(key);

    let href = rawHref;
    if (href.startsWith("/")) href = host + href;

    // Climb until we hit a container that has both an image and a price.
    let card: HTMLElement = a;
    for (let i = 0; i < 6 && card.parentElement; i++) {
      const c = card.parentElement;
      if (c.querySelector("img") && /₹/.test(c.textContent || "")) {
        card = c;
        break;
      }
      card = c;
    }

    const img = card.querySelector("img") as HTMLImageElement | null;
    const q = (sels: string): string | null => {
      const el = card.querySelector(sels);
      const t = el?.textContent?.trim();
      return t ? t : null;
    };

    // Prefer specific elements over whole-card text (which mashes together
    // specs, ratings and prices). Class names change often, so list several.
    let title =
      q("div.KzDlHZ, a.wjcEIp, div._4rR01T, a.s1Q9rs, .WKTcLC") ||
      a.getAttribute("title") ||
      img?.getAttribute("alt") ||
      null;
    if (title) title = title.replace(/^Add to Compare/i, "").trim();

    // Price: a single ₹ amount from the price element (not the whole card).
    const priceRaw =
      q("div.Nx9bqj._4b5DiR, div.Nx9bqj, div._30jeq3, ._1_WHN1") ||
      (card.textContent || "").match(/₹\s?[\d,]+/)?.[0] ||
      null;
    const priceText = priceRaw
      ? priceRaw.match(/₹?\s?[\d,]+/)?.[0] || null
      : null;
    const mrpRaw = q("div.yRaY8j, div._3I9_wc, .yRaY8j");
    const mrpText = mrpRaw ? mrpRaw.match(/₹?\s?[\d,]+/)?.[0] || null : null;

    const ratingText = q("div.XQDdHH, div._3LWZlK, span._1lRcqv, ._5Oesnf");

    // These sites lazy-load images and pepper the card with logos/badges. Skip
    // placeholders and known non-product assets (Flipkart's logo lives on
    // static-assets-web.flixcart.com), and prefer the product CDN (rukmini*).
    const candidates = Array.from(card.querySelectorAll("img")).map(
      (i) =>
        (i as HTMLImageElement).getAttribute("src") ||
        (i as HTMLImageElement).getAttribute("data-src") ||
        ""
    );
    const isBadImg = (s: string): boolean =>
      !s ||
      !/^https?:|^\/\//.test(s) ||
      /placeholder|\.svg|static-assets|flipkart-plus|fk-cp-zion|promos?|logo|sprite|icon/i.test(s);
    let image =
      candidates.find((s) => /rukminim?\d?/i.test(s) && !isBadImg(s)) ||
      candidates.find((s) => !isBadImg(s)) ||
      null;
    if (image && image.startsWith("//")) image = "https:" + image;

    if (!title && !priceText) continue;
    cards.push({
      href,
      title,
      priceText,
      mrpText,
      ratingText,
      ratingsCountText: null,
      image,
    });
  }

  // Flipkart rarely serves a hard captcha to this UA, but guard anyway.
  const blocked = cards.length === 0 && /captcha|robot/i.test(pageTitle);
  return { blocked, cards };
}

function normalizeCard(raw: RawCard, source: ProductSource): ScrapedCard {
  const price = parsePrice(raw.priceText);
  const mrp = parsePrice(raw.mrpText);
  const currency =
    raw.priceText && /₹|inr|rs/i.test(raw.priceText) ? "INR" : "INR";
  let discountPercent: number | null = null;
  if (price != null && mrp != null && mrp > price) {
    discountPercent = Math.round(((mrp - price) / mrp) * 100);
  }
  return {
    source,
    url: raw.href || "",
    title: raw.title,
    price,
    mrp,
    currency,
    discountPercent,
    rating: parseRating(raw.ratingText),
    ratingsCount: parseCount(raw.ratingsCountText),
    image: raw.image,
  };
}

export interface ListingOptions {
  signal?: AbortSignal;
  limit?: number;
  // Free-text search query. When provided it takes precedence over categoryId,
  // letting the admin search any product term (e.g. "boat rockerz 450") instead
  // of only the preset categories.
  query?: string;
}

export async function scrapeListing(
  source: ProductSource,
  categoryId: string,
  { signal, limit = 60, query }: ListingOptions = {}
): Promise<{ source: ProductSource; category: string; cards: ScrapedCard[] }> {
  if (!["amazon", "flipkart", "croma", "reliance"].includes(source)) {
    throw badRequest(
      "source must be 'amazon', 'flipkart', 'croma' or 'reliance'."
    );
  }

  // Resolve what we actually search for: a raw query wins; otherwise fall back
  // to the preset category's query. `label` is echoed back for the UI.
  let searchQuery: string;
  let label: string;
  const trimmedQuery = (query || "").trim();
  if (trimmedQuery) {
    searchQuery = trimmedQuery;
    label = trimmedQuery;
  } else {
    const category = categoryById(categoryId);
    if (!category) {
      throw badRequest(`Unknown category '${categoryId}'.`);
    }
    searchQuery = category.query;
    label = category.id;
  }

  const url = listingUrl(source, searchQuery);
  const page = await newScrapePage();
  let aborted = false;

  const cleanup = async () => {
    await disposePage(page);
  };
  const onAbort = () => {
    aborted = true;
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
    logger.info("Listing scrape started", { source, category: label, url });
    await page.goto(url, {
      waitUntil: "domcontentloaded",
      timeout: config.scrapeTimeoutMs,
    });
    // Give the results grid a moment to render.
    const gridSel =
      source === "amazon"
        ? 'div[data-component-type="s-search-result"]'
        : 'a[href*="/p/"]'; // flipkart, croma, reliance all use /p/ product URLs
    await page
      .waitForSelector(gridSel, { timeout: 8000 })
      .catch(() => new Promise((r) => setTimeout(r, 1500)));

    // Both sites lazy-load most of the page's products as you scroll. Scroll to
    // the bottom in steps so the full first page (~40-60 items) renders before
    // we extract.
    await page
      .evaluate(async () => {
        await new Promise<void>((resolve) => {
          let y = 0;
          const step = 900;
          const timer = setInterval(() => {
            window.scrollBy(0, step);
            y += step;
            if (y >= document.body.scrollHeight - window.innerHeight - step) {
              clearInterval(timer);
              resolve();
            }
          }, 300);
          // hard stop after ~6s regardless
          setTimeout(() => {
            clearInterval(timer);
            resolve();
          }, 6000);
        });
      })
      .catch(() => {});

    // Flipkart sometimes navigates/redirects right after load (login modal,
    // client-side nav), destroying the execution context mid-evaluate. Retry
    // once after a short settle if that happens.
    let evalResult;
    try {
      evalResult = await page.evaluate(inPageListing, source, limit);
    } catch (e) {
      if (/execution context was destroyed|Cannot find context/i.test(String((e as Error).message))) {
        await new Promise((r) => setTimeout(r, 1500));
        evalResult = await page.evaluate(inPageListing, source, limit);
      } else {
        throw e;
      }
    }
    const { blocked, cards: rawCards } = evalResult;
    if (blocked) throw blockedError();

    const cards = rawCards.map((c) => normalizeCard(c, source));
    logger.info("Listing scrape finished", {
      source,
      category: label,
      ms: Date.now() - startedAt,
      count: cards.length,
    });
    return { source, category: label, cards };
  } catch (err) {
    if (aborted) throw abortError();
    throw err;
  } finally {
    if (signal) signal.removeEventListener("abort", onAbort);
    await cleanup();
  }
}
