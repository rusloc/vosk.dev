# Pricing source — 2026-12-02

The owner's rule (12-02): "align all price tags on hourly rate basis: 40 usd/hour roughly (with possible price drop for
wholesale/large work scope)", ±$5. Floors Small $500, Medium $1,200, Large $2,000, shown as "from"; AI & n8n
automation from $300; delivery times unchanged.

One source: `src/lib/pricing.ts`. Drift guard: `src/lib/pricing-drift.test.ts`; rule checks: `src/lib/pricing.test.ts`.

## Rule

- price = round(hours × $40 × (1 − volume discount))
- Volume discount by the hours an item covers: under 60 h 0 %; 60–79 h 5 %; 80 h+ 10 %.
- Rounding: nearest $100 from $1,000 up, nearest $50 below $1,000.
- Every price must land at $35–$45/h (price ÷ hours): `pricing.ts` throws on import otherwise (the build fails), and
  `pricing.test.ts` checks it.
- The $40/h rate is internal; the site never shows it.

## Price table

| Item | Hours | Discount | Old | New | Effective $/h | Where it shows |
|---|---|---|---|---|---|---|
| Project, Small (was "Short") | 12.5 | 0 % | $2k–5k | from $500 | 40.00 | /services, JSON-LD `minPrice`, showcase Cost (small), FAQ, /contact bands, /lp/fab (Short), /lp/fab meta |
| Project, Medium (was "Mid") | 30 | 0 % | $5k–12k | from $1,200 | 40.00 | /services, JSON-LD, showcase Cost (medium), FAQ, /contact bands, /lp/fab (Mid) |
| Project, Large (was "Long") | 50 | 0 % | $10k–25k | from $2,000 | 40.00 | /services, JSON-LD, showcase Cost (large), FAQ, /contact bands, /lp/fab (Long) |
| AI & n8n automation (new card) | 7.5 | 0 % | — (showcases: from $300) | from $300 | 40.00 | /services (Other), JSON-LD, showcase Cost (automations), FAQ |
| Urgent, one-off | 7.5 | 0 % | $300+ | $300+ | 40.00 | /services (Other), JSON-LD `minPrice` |
| Monthly support, Small | 40 / month | 0 % | $1,500 | $1,600 | 40.00 | /services, JSON-LD `price`, /contact "Monthly subscription (from $1,600)", FAQ, `/services/power-bi-support` title |
| Monthly support, Medium | 60 / month | 5 % | $2,200 | $2,300 | 38.33 | /services, JSON-LD `price` |
| Monthly support, Large | 80 / month | 10 % | $3,000 | $2,900 | 36.25 | /services, JSON-LD `price` |
| Initial consulting | — | — | Free | Free | — | /services, JSON-LD `price: 0` |

## Derived copy

- /contact budget select: Not sure yet · Under $500 · $500–$1,200 · $1,200–$2,000 · $2,000+ · Monthly subscription
  (from $1,600). Keys: `not-sure`, `under-small`, `small-medium`, `medium-large`, `large-plus`, `subscription` (were
  `under-2k`, `2k-5k`, `5k-12k`, `12k-plus`); they name the floors, so a re-price keeps them.
- Showcase cost FAQ (and FAQPage JSON-LD): "Projects start from $500 (small), $1,200 (medium) and $2,000 (large);
  automations from $300; monthly support from $1,600."
- Delivery: small from 6 hours, medium from 3 business days, large from 1 business week (showcase Speed, /about pop-up,
  /contact promise).

## Outside the repo (owner)

- Google Ads copy for `/lp/fab` if it names "$2k" or the old ranges; the page now says "from $500".
- Upwork and other profiles that quote the old tiers or $1,500 a month.
- GA4: the `contact_submit` event's `budget` parameter now carries the new keys.
