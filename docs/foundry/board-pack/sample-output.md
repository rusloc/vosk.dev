# Sample board pack: ACME Advisory Services LLC, October 2026 (mock, one page)

> **Where the numbers come from.** Every figure below was **computed** on 2026-11-30 by a one-off read of the repo's
> data files: `data/cashflow/parquet/month.parquet` (revenue, net income, interest, depreciation, A/R, A/P, debt,
> cash) and `data/cashflow/checks/control_totals_usd.csv` (M01–M08, M15, the M05 adjustments, the DIRECT_LINE totals).
> The engine did not compute them; it will recompute them, and the golden key will pin them.
> **The commentary is ILLUSTRATIVE**: written by hand in the style the writer step targets, not model output.
> **There is no budget in the data**, so the "vs Budget" column is n/a until M1 generates one.
> Derived lines: EBITDA = NI + interest + depreciation (the firm is an LLC, and no income-tax line is in these files);
> operating costs = revenue − EBITDA.

---

## October 2026 at a glance

| KPI | Oct 2026 | vs Sep 2026 | vs Oct 2025 | vs Budget |
|---|---:|---:|---:|---:|
| Revenue | $133,616 | +$6,864 (+5.4 %) | +$11,793 (+9.7 %) | n/a |
| EBITDA | $2,670 (2.0 % of revenue) | −$27,868 (Sep margin 24.1 %) | −$16,133 (PY margin 15.4 %) | n/a |
| Net income | −$663 | −$27,847 | −$16,867 | n/a |
| Operating cash flow | −$18,781 | −$35,477 | −$46,167 | n/a |
| Closing cash | $315,129 | −$36,103 | +$74,521 | n/a |

**Year to date (Jan–Oct):** revenue is $1,268,033, up 20.1 % on Jan–Oct 2025 ($1,055,766). EBITDA is $226,874, up
3.5 %, so the EBITDA margin fell from 20.8 % to 17.9 %. Net income is $193,818, flat (−0.2 %). Operating cash flow is
$202,023, 104 % of net income.

*Illustrative commentary:* October was the strongest revenue month of the year and the weakest for profit. Operating
costs rose $34,732 (+36.1 %) on September, to $130,947. Year to date, the firm is growing quickly but keeping none of
the growth: costs are up 24.5 % against revenue up 20.1 %.

## Why profit is not cash: October bridge

| Step | Amount |
|---|---:|
| Net income | −$662.97 |
| + Depreciation (vehicles $691.67, office equipment $1,968.89) | +$2,660.56 |
| − Increase in receivables (A/R) | −$22,826.92 |
| + Prepaid expenses released | +$1,010.00 |
| − Payables paid down (A/P) | −$6,415.10 |
| − Credit card balance | −$22.70 |
| + Payroll tax liabilities (federal $7,639.61, state $1,486.21) | +$9,125.82 |
| − Sales tax paid down | −$1,649.60 |
| **= Operating cash flow** | **−$18,780.91** |
| − Capital expenditure | $0.00 |
| **= Free cash flow** | **−$18,780.91** |
| + Line of credit drawn | +$35,000.00 |
| − Term loan and vehicle loan principal | −$2,321.95 |
| − Owner draws | −$50,000.00 |
| **= Net change in cash** | **−$36,102.86** |
| Opening cash, 1 Oct | $351,232.32 |
| **Closing cash, 31 Oct** | **$315,129.46** |

Checks: R1 NI = statement NI ✓ · R2 NI + adjustments = CFO ✓ · R3 sections = net change ✓ · R4 opening + net change =
closing ✓ · R5 direct operating (receipts $111,611.28 − payments $130,392.19) = indirect CFO ✓

## Liquidity

| | Oct 2026 | Sep 2026 | Oct 2025 |
|---|---:|---:|---:|
| Closing cash | $315,129 | $351,232 | $240,608 |
| Debt (credit line + term + vehicle) | $140,230 | $107,552 | $102,207 |
| Net cash | $174,899 | $243,680 | $138,402 |
| Months of cover (cash ÷ average operating cash out, Aug–Oct: $106,905) | 2.95 | — | — |
| DSO, days | 46.4 | 42.0 | 41.3 |
| DPO, days | 4.7 | 10.2 | 4.7 |

## Risks

1. **Margin compression.** YTD EBITDA margin is 17.9 % against 20.8 % a year ago, while revenue grows 20.1 %.
2. **Receivables build.** A/R is $200,194: +$22,827 in the month and +$37,869 on October 2025. DSO is 46.4 days.
3. **Distributions funded in part by the credit line.** Owner draws ($50,000) exceeded October's operating cash flow
   (−$18,781) in the same month the line was drawn by $35,000.
4. **Data gaps a board will notice:** no budget, no A/R aging, no credit-line limit.

## Five questions a sceptical board member would ask

1. **"Record revenue and a loss. What happened?"** Operating costs were $130,947, up $34,732 on September. Payroll paid
   out was $76,209, against $56,953 in September. The same payroll amount appears in May 2026, when net income fell to
   $2,794. *The data does not record why; the FD should confirm the cause.*
2. **"Cash fell $36,103 in a month with almost no profit. Where did it go?"** Receivables absorbed $22,827, and paying
   down payables used $6,415. Financing was a net −$17,322: owner draws of $50,000, less $35,000 drawn on the line.
3. **"Are we borrowing to pay the owner?"** In October, yes on the figures: the line rose $35,000 while draws were
   $50,000 and operating cash flow was negative. Year to date, operating cash flow ($202,023) covers financing outflows
   ($157,612). *Distribution policy is the board's call, not the data's.*
4. **"Is collection slipping?"** DSO is 46.4 days, against 42.0 in September and 41.3 in October 2025. *Without an aging
   report the pack cannot say which customers are late.*
5. **"How long could we run if receipts stopped?"** Closing cash of $315,129 covers 2.95 months of average operating
   cash out. Debt is $140,230, so net cash is $174,899. *The undrawn credit line is not in the data.*

---

*Source: ACME Advisory Services LLC, synthetic QuickBooks Online data (seed 42), Jan 2024 – Oct 2026. Figures computed
from the repo files named above; commentary illustrative.*
