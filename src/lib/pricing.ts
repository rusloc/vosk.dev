import { z } from "zod";

/**
 * The one pricing source (owner, 2026-12-02: "build one pricing source that will feed the site so no discrepancies
 * occur"). Every price, monthly hour count, budget band and delivery time the site shows is built here; nothing else
 * in `src/` types a price (`pricing-drift.test.ts` scans for one and fails the tests).
 *
 * The rule (owner, 12-02): "align all price tags on hourly rate basis: 40 usd/hour roughly (with possible price drop
 * for wholesale/large work scope)", ±$5 allowed.
 *
 *   price = round(hours × $40 × (1 − volume discount))
 *
 * - Volume discount, by the hours an item covers: under 60 h none; 60–79 h 5 %; 80 h and more 10 %.
 * - Rounding: to the nearest $100 from $1,000 up, to the nearest $50 below $1,000.
 * - Every resulting price must land at $35–$45 per hour (price ÷ hours); a module that breaks it throws on import, so
 *   `next build` fails.
 *
 * The hourly rate is the internal basis: the site never shows it. Client-safe and framework-free (the contact form
 * imports it through `lib/contact.ts`).
 */

export const HOURLY_RATE_USD = 40;
/** The effective rate every price must land in (the owner's "+/- 5 usd"). */
export const RATE_BAND_USD = { min: 35, max: 45 } as const;

/** The wholesale steps: the first step whose `minHours` the item reaches, from the top. */
export const VOLUME_DISCOUNTS = [
  { minHours: 80, discount: 0.1 },
  { minHours: 60, discount: 0.05 },
  { minHours: 0, discount: 0 },
] as const;

export function volumeDiscount(hours: number): number {
  return VOLUME_DISCOUNTS.find((s) => hours >= s.minHours)!.discount;
}

/** Nearest $100 from $1,000 up, nearest $50 below. */
export function roundPrice(usd: number): number {
  const step = usd >= 1000 ? 100 : 50;
  return Math.round(usd / step) * step;
}

/** "$1,600": US grouping, no cents (every price is whole dollars). */
export function formatUsd(usd: number): string {
  return `$${String(Math.round(usd)).replace(/\B(?=(\d{3})+$)/g, ",")}`;
}

/**
 * How a price reads: "from" a floor (projects, automations: "from $500"), a fixed monthly price ("$1,600"), a floor
 * shown with a plus (the urgent one-off: "$300+"), or free (the initial call).
 */
type Basis = "from" | "fixed" | "plus" | "free";

const itemSchema = z
  .object({
    /** The effort the price stands for: per project floor, per automation, or per month. */
    hours: z.number().positive().max(200),
    basis: z.enum(["from", "fixed", "plus"]),
  })
  .strict();

/**
 * The billable items. Hours are chosen so the floors land on the owner's (12-02): small $500, medium $1,200, large
 * $2,000, automation $300; the urgent fix keeps "$300+"; monthly support keeps ~40 / 60 / 80 hours.
 */
const ITEMS = z
  .object({
    small: itemSchema,
    medium: itemSchema,
    large: itemSchema,
    automation: itemSchema,
    urgent: itemSchema,
    supportSmall: itemSchema,
    supportMedium: itemSchema,
    supportLarge: itemSchema,
  })
  .strict()
  .parse({
    small: { hours: 12.5, basis: "from" },
    medium: { hours: 30, basis: "from" },
    large: { hours: 50, basis: "from" },
    automation: { hours: 7.5, basis: "from" },
    urgent: { hours: 7.5, basis: "plus" },
    supportSmall: { hours: 40, basis: "fixed" },
    supportMedium: { hours: 60, basis: "fixed" },
    supportLarge: { hours: 80, basis: "fixed" },
  });

export type PriceId = keyof typeof ITEMS;

export type PriceTag = Readonly<{
  /** Whole US dollars; 0 when free. The JSON-LD reads this, never the display text. */
  usd: number;
  /** The effort behind the price (0 when free). */
  hours: number;
  /** The volume discount applied, 0–0.1. */
  discount: number;
  basis: Basis;
  /** The word before the figure: "from", or "" for a fixed, plus or free price. */
  lead: string;
  /** The figure as shown: "$500", "$1,600", "$300+", "Free". */
  figure: string;
  /** Lead and figure together: "from $500", "$1,600", "$300+", "Free". */
  label: string;
}>;

function tag(hours: number, basis: Basis): PriceTag {
  const discount = volumeDiscount(hours);
  const usd = roundPrice(hours * HOURLY_RATE_USD * (1 - discount));
  const figure = basis === "plus" ? `${formatUsd(usd)}+` : formatUsd(usd);
  const lead = basis === "from" ? "from" : "";
  return {
    usd,
    hours,
    discount,
    basis,
    lead,
    figure,
    label: lead ? `${lead} ${figure}` : figure,
  };
}

export const PRICE = Object.fromEntries(
  Object.entries(ITEMS).map(([id, item]) => [id, tag(item.hours, item.basis)]),
) as Record<PriceId, PriceTag>;

/** The initial consulting call (owner, 11-19: free). */
export const FREE: PriceTag = {
  usd: 0,
  hours: 0,
  discount: 0,
  basis: "free",
  lead: "",
  figure: "Free",
  label: "Free",
};

/** price ÷ hours. */
export function effectiveRate(p: PriceTag): number {
  return p.usd / p.hours;
}

// The rule is enforced where the prices are made: a price outside $35–$45/h stops the build, not only the tests.
for (const [id, p] of Object.entries(PRICE)) {
  const rate = effectiveRate(p);
  if (rate < RATE_BAND_USD.min || rate > RATE_BAND_USD.max)
    throw new Error(
      `pricing.ts: ${id} is ${p.figure} for ${p.hours} h, $${rate.toFixed(2)}/h, outside $${RATE_BAND_USD.min}–$${RATE_BAND_USD.max}/h`,
    );
}

/**
 * Delivery times by size (owner, 12-02, deliberately optimistic): the showcase "Speed" row, the /about pop-up and the
 * /contact promise.
 */
export const DELIVERY = z
  .object({
    small: z.string().regex(/^from \d+ /),
    medium: z.string().regex(/^from \d+ /),
    large: z.string().regex(/^from \d+ /),
  })
  .strict()
  .parse({
    small: "from 6 hours",
    medium: "from 3 business days",
    large: "from 1 business week",
  });

export type Size = keyof typeof DELIVERY;

/**
 * The /contact budget select, built from the project floors and the first monthly plan, so a price change moves the
 * bands with it. The keys name the floors, not amounts, so they survive a re-price (they go into the owner's email and
 * the `contact_submit` analytics event).
 */
export const BUDGETS = [
  "not-sure",
  "under-small",
  "small-medium",
  "medium-large",
  "large-plus",
  "subscription",
] as const;
export type Budget = (typeof BUDGETS)[number];

const { small, medium, large, supportSmall } = PRICE;

export const BUDGET_BANDS: readonly { value: Budget; label: string }[] = [
  { value: "not-sure", label: "Not sure yet" },
  { value: "under-small", label: `Under ${formatUsd(small.usd)}` },
  {
    value: "small-medium",
    label: `${formatUsd(small.usd)}–${formatUsd(medium.usd)}`,
  },
  {
    value: "medium-large",
    label: `${formatUsd(medium.usd)}–${formatUsd(large.usd)}`,
  },
  { value: "large-plus", label: `${formatUsd(large.usd)}+` },
  {
    value: "subscription",
    label: `Monthly subscription (from ${formatUsd(supportSmall.usd)})`,
  },
];
