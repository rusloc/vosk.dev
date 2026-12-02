import { describe, expect, it } from "vitest";
import {
  BUDGETS,
  BUDGET_BANDS,
  DELIVERY,
  FREE,
  HOURLY_RATE_USD,
  PRICE,
  RATE_BAND_USD,
  effectiveRate,
  formatUsd,
  roundPrice,
  volumeDiscount,
} from "./pricing";

/** The one pricing source (owner, 12-02): the $40/h rule, the owner's floors, the bands and the delivery times. */
describe("pricing", () => {
  it("prices every item at $35–$45 an hour", () => {
    expect(HOURLY_RATE_USD).toBe(40);
    for (const [id, p] of Object.entries(PRICE)) {
      const rate = effectiveRate(p);
      expect(rate, id).toBeGreaterThanOrEqual(RATE_BAND_USD.min);
      expect(rate, id).toBeLessThanOrEqual(RATE_BAND_USD.max);
    }
  });

  it("builds every price by the rule: hours × rate × (1 − discount), rounded", () => {
    for (const [id, p] of Object.entries(PRICE)) {
      expect(p.discount, id).toBe(volumeDiscount(p.hours));
      expect(p.usd, id).toBe(
        roundPrice(p.hours * HOURLY_RATE_USD * (1 - p.discount)),
      );
    }
  });

  it("lands on the owner's floors (12-02)", () => {
    expect(PRICE.small.label).toBe("from $500");
    expect(PRICE.medium.label).toBe("from $1,200");
    expect(PRICE.large.label).toBe("from $2,000");
    expect(PRICE.automation.label).toBe("from $300");
    expect(PRICE.urgent.label).toBe("$300+");
    expect(FREE).toMatchObject({ usd: 0, basis: "free", label: "Free" });
  });

  it("keeps monthly support at ~40 / 60 / 80 hours, cheaper per hour as it grows", () => {
    const plans = [PRICE.supportSmall, PRICE.supportMedium, PRICE.supportLarge];
    expect(plans.map((p) => p.hours)).toEqual([40, 60, 80]);
    expect(plans.map((p) => p.figure)).toEqual(["$1,600", "$2,300", "$2,900"]);
    const rates = plans.map(effectiveRate);
    expect(rates[1]!).toBeLessThan(rates[0]!);
    expect(rates[2]!).toBeLessThan(rates[1]!);
  });

  it("steps the volume discount and rounds as documented", () => {
    expect([0, 59.9, 60, 79, 80, 200].map(volumeDiscount)).toEqual([
      0, 0, 0.05, 0.05, 0.1, 0.1,
    ]);
    expect([524, 526, 975, 1049, 1050, 2280, 2880].map(roundPrice)).toEqual([
      500, 550, 1000, 1000, 1100, 2300, 2900,
    ]);
    expect(formatUsd(500)).toBe("$500");
    expect(formatUsd(12000)).toBe("$12,000");
  });

  it("derives the budget bands from the floors, contiguous and in order", () => {
    expect(BUDGET_BANDS.map((b) => b.value)).toEqual([...BUDGETS]);
    const f = (id: "small" | "medium" | "large") => formatUsd(PRICE[id].usd);
    expect(BUDGET_BANDS.map((b) => b.label)).toEqual([
      "Not sure yet",
      `Under ${f("small")}`,
      `${f("small")}–${f("medium")}`,
      `${f("medium")}–${f("large")}`,
      `${f("large")}+`,
      `Monthly subscription (from ${formatUsd(PRICE.supportSmall.usd)})`,
    ]);
    // each band starts where the one before it ends
    const bounds = BUDGET_BANDS.slice(1, 5).map(
      (b) => b.label.match(/\$[\d,]+/g) ?? [],
    );
    for (let i = 1; i < bounds.length; i++)
      expect(bounds[i]![0], BUDGET_BANDS[i + 1]!.value).toBe(
        bounds[i - 1]!.at(-1),
      );
  });

  it("keeps the owner's delivery times", () => {
    expect(DELIVERY).toEqual({
      small: "from 6 hours",
      medium: "from 3 business days",
      large: "from 1 business week",
    });
  });
});
