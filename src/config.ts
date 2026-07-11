import dotenv from "dotenv";

dotenv.config();

// Puppeteer v23: `true` = modern headless, `false` = headed, "shell" = old.
const parseHeadless = (v: string | undefined): boolean | "shell" => {
  if (v === "false" || v === "0") return false;
  if (v === "shell") return "shell";
  return true; // default & legacy "new"
};

export const config = {
  port: Number(process.env.PORT) || 5055,
  corsOrigins:
    !process.env.CORS_ORIGINS || process.env.CORS_ORIGINS === "*"
      ? "*"
      : process.env.CORS_ORIGINS.split(",").map((s) => s.trim()),
  headless: parseHeadless(process.env.HEADLESS),
  scrapeTimeoutMs: Number(process.env.SCRAPE_TIMEOUT_MS) || 45000,
  // Optional path to a Chromium-based browser. When set, Puppeteer uses this
  // instead of its bundled Chromium download (handy when the download is
  // blocked or you'd rather reuse a system Chrome/Brave/Edge).
  chromePath: process.env.CHROME_PATH?.trim() || null,
  // Optional Browserless (hosted headless Chrome) WebSocket endpoint. When set,
  // the service connects to it instead of launching a local browser — so no
  // Chromium install is needed locally or on the VPS.
  browserlessWs: process.env.BROWSERLESS_WS?.trim() || null,
  // Present but intentionally unused for now (beta = preview only).
  databaseUrl: process.env.DATABASE_URL || null,
};
