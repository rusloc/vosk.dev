// Content model for /about.

export interface AboutPage {
  name: string;                    // "Kirill Vosk" (H1)
  role: string;                    // second line of the H1
  intro: string;                   // one sentence, ≤ 2 lines
  available: boolean;              // shows "Available for new projects" (or bind to a site-wide flag)

  photo: {
    src: string;                   // square, ≥ 600×600
    alt: string;
    width: number;
    height: number;
    ogImage?: string;              // 1200×630 crop with name + role
  };

  services: { label: string; href: string }[];          // exactly 4 text links in the hero
  contacts: { label: string; href: string; kind: "email" | "linkedin" | "github" }[]; // no Upwork

  clients: {
    name: string;                  // used as alt text
    logo: string;                  // SVG preferred, monochrome-friendly
    href?: string;                 // optional link (e.g. a related case study)
  }[];                             // page shows ≤ 16, rest via "+N more"

  certifications: {
    name: string;                  // "Fabric Analytics Engineer Associate"
    code?: string;                 // "DP-600" (used on the fallback tile)
    issuer: string;                // "Microsoft"
    verifyUrl: string;
    badge?: string;                // official badge image; falls back to a dark code tile
    issued?: string;               // ISO date, for JSON-LD
  }[];                             // page shows ≤ 8, rest via "+N more"

  experience: {
    years: string;                 // "2023 – now"
    role: string;
    company: string;
    line: string;                  // one line, ideally with a number
  }[];

  howWeWork: { title: string; text: string }[];         // 4 steps
  tools: string[];
  yearsInBI?: string;              // "[N]+"
  languages?: string[];
}
