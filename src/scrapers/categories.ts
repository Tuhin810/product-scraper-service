import { ProductSource } from "./types";

// Preset categories offered in the admin dropdown. Each maps to a search query
// that works on both Amazon and Flipkart; the listing scraper opens the
// platform's search-results page for that query and reads the product cards.
export interface Category {
  id: string;
  label: string;
  query: string;
}

export const CATEGORIES: Category[] = [
  { id: "mobiles", label: "Mobiles", query: "mobile phones" },
  { id: "laptops", label: "Laptops", query: "laptops" },
  { id: "electronics", label: "Electronics", query: "electronics" },
  { id: "headphones", label: "Headphones", query: "headphones" },
  { id: "watches", label: "Watches", query: "watches" },
  { id: "shoes", label: "Shoes", query: "shoes" },
  { id: "fashion", label: "Fashion", query: "clothing" },
  { id: "home-kitchen", label: "Home & Kitchen", query: "home and kitchen" },
  { id: "beauty", label: "Beauty", query: "beauty products" },
  { id: "books", label: "Books", query: "books" },
  { id: "toys", label: "Toys", query: "toys" },
  { id: "sports", label: "Sports & Fitness", query: "sports fitness" },
];

export function categoryById(id: string): Category | undefined {
  return CATEGORIES.find((c) => c.id === id);
}

// Build the search-results URL for a platform + query.
export function listingUrl(source: ProductSource, query: string): string {
  const q = encodeURIComponent(query);
  if (source === "amazon") return `https://www.amazon.in/s?k=${q}`;
  if (source === "flipkart") return `https://www.flipkart.com/search?q=${q}`;
  if (source === "croma") return `https://www.croma.com/search/?q=${q}%3Arelevance&text=${q}`;
  if (source === "reliance") return `https://www.reliancedigital.in/search?q=${q}%3Arelevance`;
  return "";
}
