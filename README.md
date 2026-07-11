# product-scraper-service (Beta)

Standalone headless-browser scraper for **Amazon** and **Flipkart** product
pages, used by the BharatOne admin's **Scraper (Beta)** screen.

It runs as its own process/repo so the heavy headless browser can run freely,
independent of the main API. Scraping happens server-side, so the admin browser
never hits CORS or bot walls directly.

> **Beta scope:** scrape-and-preview only. **Nothing is written to the database
> yet.** The `DATABASE_URL` slot in `.env` exists so we can point this at the
> same DB as the main backend when we add "save to products" later.

## Run

```bash
cd product-scraper-service
cp .env.example .env        # already created for local dev
npm install                 # first run downloads Chromium (~200MB)
npm run dev                 # http://localhost:5055
```

## API

### `POST /scrape`
```json
{ "url": "https://www.amazon.in/dp/XXXXXXXXXX" }
```
Response:
```json
{
  "success": true,
  "source": "amazon",
  "data": {
    "title": "...", "brand": "...",
    "price": 1299, "mrp": 1999, "currency": "INR", "discountPercent": 35,
    "rating": 4.2, "ratingsCount": 1234,
    "availability": "In stock",
    "images": ["https://...", "..."],
    "highlights": ["...", "..."],
    "description": "...",
    "scrapedAt": "2026-07-10T..."
  }
}
```

Cancel a scrape by aborting the HTTP request (the admin "Stop" button does this) —
the service detects the dropped socket and closes the browser page.

### `GET /detect?url=...` → `{ source: "amazon" | "flipkart" | "unknown" }`
### `GET /health`

## Notes
- Selectors for Flipkart change often; the scraper falls back to JSON-LD and
  Open Graph tags, so partial results are expected on some pages.
- Amazon may occasionally return a captcha wall (`502 BLOCKED`). Retry, or a
  real session/proxy will be needed for high volume.
