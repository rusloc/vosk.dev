import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The drift guard (owner, 12-02: one pricing source, "so no discrepancies occur"): no file in `src/` or `content/`
 * types a price. A price belongs in `src/lib/pricing.ts` and reaches every page from there; a "$2k" typed into a page
 * again fails this test.
 *
 * The allowlist is short and explicit: the source itself, tests, and the demo reports, whose dollar figures are
 * report numbers (a "$21.0M" headline, a "$#,0" format), not prices.
 */
const ROOT = process.cwd();
const SCANNED = ["src", "content"];
const EXTENSIONS = /\.(tsx?|mdx?|json)$/;

/** Report engines and their UIs: report numbers, not prices. */
const REPORTS = [
  "cashflow",
  "ceo-digest",
  "freight",
  "marketing",
  "mirelo",
  "nordmark",
  "pnl",
  "trucks",
];

const ALLOWED: readonly RegExp[] = [
  /^src\/lib\/pricing\.ts$/, // the source
  /\.test\.tsx?$/, // tests pin figures on purpose
  /\/test-utils\//, // test fixtures
  /^src\/lib\/work\.ts$/, // the showcases' demo `metric` figures
  /^src\/app\/\[locale\]\/work\/report-mock\.tsx$/, // the card illustration's default demo figure
  new RegExp(`^src/(lib|components)/(${REPORTS.join("|")})/`),
];

/**
 * A price-shaped dollar figure: "$300", "$1,500", "$2k", "$2k–5k", "$300+", "$ 500". Not a SQL parameter ("$1",
 * "$1, $2") or a regex replacement ("$1 $2"): one bare digit is not a price.
 */
const DOLLAR = /\$\s?(?:\d{2,}|\d[,.]\d|\d\s?[kKmMbB+])/;
/** An amount in USD: "500 USD", "USD 500". */
const USD = /\b\d[\d,.]*\s?USD\b|\bUSD\s?\d/;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return files(full);
    return EXTENSIONS.test(name) ? [full] : [];
  });
}

function findPrices(text: string): string[] {
  return text
    .split("\n")
    .flatMap((line, i) =>
      DOLLAR.test(line) || USD.test(line)
        ? [`${i + 1}: ${line.trim().slice(0, 120)}`]
        : [],
    );
}

describe("pricing drift guard", () => {
  it("recognises a typed price and leaves code alone", () => {
    for (const typed of [
      'price: "$2k–5k"',
      "Fixed-scope projects from $2k.",
      '{ label: "Under $2,000" }',
      "from $300",
      "$300+",
      "Monthly support for 1500 USD",
    ])
      expect(findPrices(typed), typed).toHaveLength(1);
    for (const code of [
      "where token_hash = $1",
      "values ($1, $2, $3)",
      't.replace(/([a-z])([A-Z])/g, "$1 $2")',
      "`${PRICE.small.figure}`",
    ])
      expect(findPrices(code), code).toEqual([]);
  });

  it("finds no price typed outside src/lib/pricing.ts", () => {
    const hits = SCANNED.flatMap((d) => files(path.join(ROOT, d)))
      .map((f) => path.relative(ROOT, f).split(path.sep).join("/"))
      .filter((rel) => !ALLOWED.some((re) => re.test(rel)))
      .flatMap((rel) =>
        findPrices(readFileSync(path.join(ROOT, rel), "utf8")).map(
          (hit) => `${rel}:${hit}`,
        ),
      );
    expect(hits).toEqual([]);
  });

  it("keeps every allowlisted report folder real", () => {
    for (const r of REPORTS)
      expect(
        statSync(path.join(ROOT, "src/lib", r), { throwIfNoEntry: false }) ??
          statSync(path.join(ROOT, "src/components", r), {
            throwIfNoEntry: false,
          }),
        r,
      ).toBeTruthy();
  });
});
