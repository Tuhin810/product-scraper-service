import { Request, Response } from "express";
import { scrape, detectSource, scrapeListing } from "../scrapers";
import { HttpError, badRequest } from "../errors";
import { logger } from "../logger";

// POST /scrape  { url }
export async function scrapeController(req: Request, res: Response) {
  const url = typeof req.body?.url === "string" ? req.body.url.trim() : "";
  if (!url) {
    throw badRequest("A product 'url' is required.");
  }
  if (!/^https?:\/\//i.test(url)) {
    throw badRequest("URL must start with http:// or https://");
  }

  // Tie the scrape lifetime to the HTTP request: if the admin hits "Stop"
  // (aborts the fetch), the socket closes and we cancel the browser work.
  // Note: listen on `res`, not `req` — `req` emits "close" as soon as its body
  // has been read (by express.json), which would abort every request instantly.
  // `res` closes only when the client actually disconnects or we've responded.
  const controller = new AbortController();
  let finished = false;
  res.on("close", () => {
    if (!finished) {
      logger.warn("Client disconnected — aborting scrape", { url });
      controller.abort();
    }
  });

  const product = await scrape(url, { signal: controller.signal });
  finished = true;

  res.json({ success: true, source: detectSource(url), data: product });
}

// POST /scrape-listing  { source, category?, query? }
// Opens the platform's category/search listing and returns product cards.
// Either a preset `category` id or a free-text `query` must be supplied.
export async function scrapeListingController(req: Request, res: Response) {
  const source = typeof req.body?.source === "string" ? req.body.source.trim() : "";
  const category =
    typeof req.body?.category === "string" ? req.body.category.trim() : "";
  const query =
    typeof req.body?.query === "string" ? req.body.query.trim() : "";
  if (!["amazon", "flipkart", "croma", "reliance"].includes(source)) {
    throw badRequest(
      "A 'source' of 'amazon', 'flipkart', 'croma' or 'reliance' is required."
    );
  }
  if (!category && !query) {
    throw badRequest("A 'category' or 'query' is required.");
  }

  const controller = new AbortController();
  let finished = false;
  res.on("close", () => {
    if (!finished) {
      logger.warn("Client disconnected — aborting listing scrape", {
        source,
        category,
        query,
      });
      controller.abort();
    }
  });

  const result = await scrapeListing(source, category, {
    signal: controller.signal,
    query,
  });
  finished = true;

  res.json({ success: true, ...result });
}

// Basic error translator so the controller can just throw.
export function handleScrapeError(err: unknown, res: Response) {
  if (err instanceof HttpError) {
    // 499 (client abort) — nothing to send, socket is gone.
    if (err.status === 499 || res.writableEnded) return;
    return res
      .status(err.status)
      .json({ success: false, code: err.code, message: err.message });
  }
  const message = err instanceof Error ? err.message : "Unknown scrape error";
  logger.error("Scrape failed", { message });
  if (!res.writableEnded) {
    res.status(500).json({ success: false, message });
  }
}
