"use client";

import dynamic from "next/dynamic";

/**
 * The split point for the Supplier Inbox Copilot replay, as <JsReportLazy> is for the reports: its chunk downloads
 * only when the "Agent run" popup opens. The replay itself comes from the server as props (lib/supplier-inbox/replay.ts).
 */
export const SupplierInboxReplayLazy = dynamic(() =>
  import("./replay-app").then((m) => m.ReplayApp),
);
