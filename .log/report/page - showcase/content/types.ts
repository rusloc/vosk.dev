// Content model for one showcase item (/work/{slug}).
// Store as JSON, MDX frontmatter or CMS entries — whatever the site already uses.

export type ItemKind = "powerbi" | "web-report" | "automation";

export interface ShowcaseItem {
  slug: string;                 // "pnl-suite"
  kind: ItemKind;
  title: string;                // H1, ≤ 50 chars recommended
  lede: string;                 // one sentence, ≤ 2 lines at 640px; default meta description
  chips: string[];              // extra chips after the kind chip, e.g. ["Finance · P&L"]; max 2
  syntheticData: boolean;       // adds "Demo on synthetic data" chip + footer note
  todayNote?: string;           // "15 November 2026" → “today” set to …
  about: [string, string, string]; // exactly 3 bullets; **bold** allowed

  glance: { label: string; value: string }[]; // At a glance rows, max 6

  media: {
    screenshot?: string;        // 16:9 image path (≥ 960×540), LCP image
    screenshotAlt: string;
    ogImage: string;            // 1200×630
    pagesCount?: number;        // "Power BI · 4 pages" pill
  };

  report?: {                    // powerbi | web-report only
    embedUrl: string;           // iframe src (Power BI embed or web report URL)
    openUrl: string;            // "open in new tab" target
    pages: { label: string; key: string }[]; // tabs; key = Power BI pageName or route param
  };

  workflow?: {                  // automation only
    n8nUrl?: string;            // "Open in n8n"
    steps: { tag: string; title: string; text: string; emphasis?: "ai" | "final" }[]; // 3–6
    canvasImage?: string;       // optional real n8n screenshot
    canvasImageAlt?: string;
  };

  aiChat?: {
    endpoint: string;           // chat backend URL
    suggestions: string[];      // 3 suggestion chips
    limitsNote?: string;        // "2 emails a day per visitor, 3 per address"
    sender?: string;            // "n8n.opc@gmail.com"
  };

  tryIt: string[];              // 3 short steps for the bottom strip

  caseStudy: {
    challenge: string;
    pipeline: string[];         // stack chips in order, e.g. ["Source systems","ETL","PostgreSQL","Power BI","AI chat"]
    howBuilt: string;
    results: { value: string; label: string }[]; // max 3
  };

  faq: { q: string; a: string }[]; // 2–4; also FAQPage JSON-LD

  related?: string[];           // slugs; fallback rule in SPEC §7
  seo?: { title?: string; description?: string };
  publishedAt: string;          // ISO date
  updatedAt: string;            // ISO date
}
