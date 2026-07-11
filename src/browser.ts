import puppeteer, { Browser, Page } from "puppeteer";
import { config } from "./config";
import { logger } from "./logger";

const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";

let browserPromise: Promise<Browser> | null = null;

// Launch (or reuse) a single shared Chromium instance. Each scrape gets its own
// page/context so requests don't interfere, but they share the heavy browser.
export async function getBrowser(): Promise<Browser> {
  if (!browserPromise) {
    // Prefer a hosted browser (Browserless) when configured — nothing to
    // install locally or on the VPS.
    if (config.browserlessWs) {
      // A hosted session gets reaped between requests, so a cached connection
      // goes stale (blank pages, "Target closed"). Connect fresh each time and
      // dispose after the scrape — see disposePage().
      logger.info("Connecting to hosted browser (Browserless)");
      return puppeteer.connect({ browserWSEndpoint: config.browserlessWs });
    }

    logger.info("Launching headless Chromium", {
      headless: config.headless,
      executablePath: config.chromePath || "(bundled)",
    });
    browserPromise = puppeteer.launch({
      headless: config.headless,
      ...(config.chromePath ? { executablePath: config.chromePath } : {}),
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-blink-features=AutomationControlled",
        "--window-size=1366,900",
      ],
    });
    // If the browser dies, reset so the next call relaunches it.
    browserPromise
      .then((b) =>
        b.on("disconnected", () => {
          logger.warn("Chromium disconnected — will relaunch on next request");
          browserPromise = null;
        })
      )
      .catch(() => {
        browserPromise = null;
      });
  }
  return browserPromise;
}

// Create a page tuned for scraping: realistic UA/viewport, and image/font/media
// requests blocked (we only read DOM/markup, so this makes scrapes much faster).
export async function newScrapePage(): Promise<Page> {
  const browser = await getBrowser();
  const page = await browser.newPage();

  await page.setUserAgent(USER_AGENT);
  await page.setViewport({ width: 1366, height: 900 });
  await page.setExtraHTTPHeaders({
    "Accept-Language": "en-IN,en;q=0.9",
  });

  await page.setRequestInterception(true);
  page.on("request", (req) => {
    const type = req.resourceType();
    if (type === "image" || type === "media" || type === "font") {
      req.abort().catch(() => {});
    } else {
      req.continue().catch(() => {});
    }
  });

  return page;
}

// Dispose of a page after a scrape. For a hosted (Browserless) browser this
// closes the whole connection so the session is freed; for a local shared
// Chromium it only closes the page, leaving the browser up for reuse.
export async function disposePage(page: Page): Promise<void> {
  if (config.browserlessWs) {
    await page.browser().close().catch(() => {});
  } else {
    await page.close().catch(() => {});
  }
}

export async function closeBrowser(): Promise<void> {
  if (browserPromise) {
    const b = await browserPromise.catch(() => null);
    browserPromise = null;
    if (b) await b.close().catch(() => {});
  }
}
