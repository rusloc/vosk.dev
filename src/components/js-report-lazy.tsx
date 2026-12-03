"use client";

import dynamic from "next/dynamic";
import type { JsReport } from "@/lib/js-reports";

/**
 * The split point for each JS report's client chunk (its engine and its UI; hyparquet only for the reports that read
 * Parquet in the browser, since 11-27), same reason as
 * <SalesDashboardLazy>: only the page that renders a report downloads it, and only when the popup opens. The
 * report's data files load after that, in the browser.
 */
const REPORTS: Record<
  JsReport,
  React.ComponentType<{ chat?: boolean; chatOpen?: boolean }>
> = {
  pnl: dynamic(() => import("./pnl/shell").then((m) => m.Shell)),
  mirelo: dynamic(() => import("./mirelo/sales-app").then((m) => m.SalesApp)),
  nordmark: dynamic(() => import("./nordmark/exec-app").then((m) => m.ExecApp)),
  marketing: dynamic(() =>
    import("./marketing/marketing-app").then((m) => m.MarketingApp),
  ),
  trucks: dynamic(() => import("./trucks/trucks-app").then((m) => m.TrucksApp)),
  freight: dynamic(() =>
    import("./freight/freight-app").then((m) => m.FreightApp),
  ),
  cashflow: dynamic(() =>
    import("./cashflow/cashflow-app").then((m) => m.CashflowApp),
  ),
  "office-cost": dynamic(() =>
    import("./office-cost/office-cost-app").then((m) => m.OfficeCostApp),
  ),
};

/**
 * `chat`: the report shows the site's Ask AI button (Mirelo, ACME Marketing, the P&L and ACME Trucks; Nordmark and
 * the freight report ignore it). `chatOpen`: its chat
 * opens as soon as the report is up (the page's Ask AI button, 11-06).
 */
export function JsReportLazy({
  report,
  chat = false,
  chatOpen = false,
}: {
  report: JsReport;
  chat?: boolean;
  chatOpen?: boolean;
}) {
  const Report = REPORTS[report];
  return <Report chat={chat} chatOpen={chatOpen} />;
}
