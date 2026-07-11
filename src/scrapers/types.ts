export type ProductSource =
  | "amazon"
  | "flipkart"
  | "croma"
  | "reliance"
  | "unknown";

export interface ScrapedProduct {
  source: ProductSource;
  url: string;
  title: string | null;
  brand: string | null;
  price: number | null; // selling price
  mrp: number | null; // original / struck-through price
  currency: string | null;
  discountPercent: number | null;
  rating: number | null;
  ratingsCount: number | null;
  availability: string | null;
  images: string[];
  highlights: string[];
  description: string | null;
  scrapedAt: string;
}

// A single product card from a category/search listing (lighter than a full
// product page — just what a grid tile needs).
export interface ScrapedCard {
  source: ProductSource;
  url: string;
  title: string | null;
  price: number | null;
  mrp: number | null;
  currency: string | null;
  discountPercent: number | null;
  rating: number | null;
  ratingsCount: number | null;
  image: string | null;
}

// Raw strings pulled from a listing card inside the page, normalized in Node.
export interface RawCard {
  href: string | null;
  title: string | null;
  priceText: string | null;
  mrpText: string | null;
  ratingText: string | null;
  ratingsCountText: string | null;
  image: string | null;
}

// Raw string bag extracted inside the page, normalized in Node afterwards.
export interface RawExtract {
  title: string | null;
  brand: string | null;
  priceText: string | null;
  mrpText: string | null;
  ratingText: string | null;
  ratingsCountText: string | null;
  availability: string | null;
  images: string[];
  highlights: string[];
  description: string | null;
  ogTitle: string | null;
  ogImage: string | null;
  jsonLd: string[]; // raw JSON-LD blobs
  pageTitle: string | null;
  blocked: boolean; // captcha / robot-check detected
}
