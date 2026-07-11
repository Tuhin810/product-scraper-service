import express, { NextFunction, Request, Response } from "express";
import cors from "cors";
import { config } from "./config";
import { logger } from "./logger";
import { closeBrowser } from "./browser";
import { detectSource, CATEGORIES } from "./scrapers";
import {
  scrapeController,
  scrapeListingController,
  handleScrapeError,
} from "./controllers/scrape.controller";

const app = express();

app.use(cors({ origin: config.corsOrigins }));
app.use(express.json({ limit: "1mb" }));

// Health / readiness.
app.get("/health", (_req, res) => {
  res.json({ status: "ok", service: "product-scraper", uptime: process.uptime() });
});

// Quick "what site is this?" helper for the UI (no browser work).
app.get("/detect", (req, res) => {
  const url = String(req.query.url || "");
  res.json({ url, source: detectSource(url) });
});

// Preset categories for the admin dropdown.
app.get("/categories", (_req, res) => {
  res.json({ categories: CATEGORIES });
});

// Main scrape endpoint. Wrapped so thrown errors reach the error translator.
app.post("/scrape", (req: Request, res: Response) => {
  Promise.resolve(scrapeController(req, res)).catch((err) =>
    handleScrapeError(err, res)
  );
});

// Category listing scrape → array of product cards.
app.post("/scrape-listing", (req: Request, res: Response) => {
  Promise.resolve(scrapeListingController(req, res)).catch((err) =>
    handleScrapeError(err, res)
  );
});

// Fallback error handler.
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  handleScrapeError(err, res);
});

const server = app.listen(config.port, () => {
  logger.info(`Product scraper service listening on http://localhost:${config.port}`);
  logger.info(`CORS origins: ${JSON.stringify(config.corsOrigins)}`);
});

// Graceful shutdown so Chromium doesn't leak.
async function shutdown(signal: string) {
  logger.info(`${signal} received — shutting down`);
  server.close();
  await closeBrowser();
  process.exit(0);
}
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
