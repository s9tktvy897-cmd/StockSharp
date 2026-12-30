export const SECTORS: Record<string, string> = {
  XLK: "Technologie", XLF: "Financieel", XLV: "Gezondheidszorg", XLE: "Energie", XLY: "Luxe consumptie", XLP: "Dagelijkse consumptie",
  XLI: "Industrie", XLB: "Grondstoffen", XLU: "Nutsbedrijven", XLRE: "Vastgoed", XLC: "Communicatie",
};
/** The industry names of Finnhub, and the sector fund that fits best. A few are a judgement: Retail and Media are mixed. */
const INDUSTRIES: Record<string, string[]> = {
  XLK: ["Technology", "Semiconductors", "Software", "Electronic Equipment", "Communications Equipment"],
  XLF: ["Banking", "Financial Services", "Insurance"],
  XLV: ["Biotechnology", "Health Care", "Pharmaceuticals", "Life Sciences Tools & Services"],
  XLE: ["Energy"],
  XLY: ["Automobiles", "Auto Components", "Retail", "Hotels, Restaurants & Leisure", "Textiles, Apparel & Luxury Goods", "Leisure Products", "Diversified Consumer Services", "Distributors", "Consumer Durables"],
  XLP: ["Beverages", "Food Products", "Tobacco", "Consumer products"],
  XLI: ["Aerospace & Defense", "Airlines", "Building", "Commercial Services & Supplies", "Construction", "Electrical Equipment", "Industrial Conglomerates", "Logistics & Transportation", "Machinery", "Marine", "Professional Services", "Road & Rail", "Trading Companies & Distributors", "Transportation Infrastructure"],
  XLB: ["Chemicals", "Metals & Mining", "Packaging", "Paper & Forest"],
  XLU: ["Utilities"],
  XLRE: ["Real Estate"],
  XLC: ["Communications", "Media", "Telecommunication"],
};
const BY_INDUSTRY = new Map(Object.entries(INDUSTRIES).flatMap(([etf, names]) => names.map((n) => [n.toLowerCase(), etf] as const)));
export const sectorOf = (industry: string | undefined): string | null => BY_INDUSTRY.get((industry ?? "").toLowerCase()) ?? null;
