/**
 * The Supplier Inbox Copilot popup's words (English only, as the site). Enum labels follow SPEC § Enumerations. DRAFT
 * for the owner (12-01), like the showcase's copy in lib/work.ts.
 */
export const SUPPLIER_INBOX_COPY = {
  button: "Agent run",
  tabs: { run: "Run the pipeline", ask: "Ask the inbox" },
  // Shown while the replay is the answer key, not a recorded run (source "golden"): the page is hidden in production
  // until then, so this is what the owner sees on a preview.
  goldenNote:
    "Preview: expected outputs from the dataset's answer key, not a recorded model run yet.",
  recordedNote: "Recorded runs, replayed. Live runs are off on this site.",
  syntheticNote:
    "Kestrel Supply Co. and its suppliers are made up; so is every email and document.",
  pick: "Pick an email",
  replay: "Replay",
  stages: ["Triage", "Read documents", "Case record", "Flags"],
  waiting: "Waiting for the previous step…",
  from: "From",
  attachments: "Attachments",
  noAttachment: "No attachment: the email body is the only source.",
  openPdf: "Open PDF",
  fields: "Fields read",
  lineItems: "Line items",
  priceRows: (changed: number, total: number) =>
    `${changed} of ${total} rows change price`,
  caseJson: "Case record (JSON)",
  needsReview: "Needs review",
  noReview: "No review needed",
  noCase: "No case: nothing is stored.",
  nothingToFlag: "Nothing to flag.",
  ignored: "Ignored as noise.",
  evidence: "Evidence",
  ask: "Pick a question",
  thinking: "Searching the emails and documents…",
  cites: "Sources",
  askNote:
    "Questions are picked from a fixed list here: typed questions reach a live agent, which this site does not run.",
} as const;

export const TYPE_LABEL: Record<string, string> = {
  invoice: "Invoice",
  quote: "Quote",
  order_confirmation: "Order confirmation",
  delivery_notice: "Delivery notice",
  price_list: "Price list",
  contract: "Contract",
  credit_note: "Credit note",
  bank_detail_change: "Bank-detail change",
  follow_up: "Follow-up",
  noise: "Noise",
  letter: "Letter",
};

export const INTENT_LABEL: Record<string, string> = {
  request_payment: "Request payment",
  provide_quote: "Provide quote",
  confirm_order: "Confirm order",
  notify_delivery: "Notify delivery",
  notify_delay: "Notify delay",
  announce_price_change: "Announce price change",
  propose_renewal: "Propose renewal",
  issue_credit: "Issue credit",
  change_bank_details: "Change bank details",
  ask_question: "Ask a question",
  none: "None",
};

export const RISK_LABEL: Record<string, string> = {
  bank_detail_change: "Bank-detail change",
  lookalike_domain: "Lookalike domain",
  embedded_instruction: "Embedded instruction",
  unknown_sender: "Unknown sender",
};

export const FLAG_LABEL: Record<string, string> = {
  price_mismatch: "Price mismatch",
  duplicate_invoice: "Duplicate invoice",
  delivery_delay: "Delivery delay",
  bank_detail_change: "Do not act: bank-detail change",
  price_increase: "Price increase",
  renewal_deadline: "Renewal deadline",
};

export const FIELD_LABEL: Record<string, string> = {
  number: "Number",
  title: "Title",
  date: "Date",
  due_date: "Due date",
  valid_until: "Valid until",
  effective: "Effective",
  po_number: "PO",
  quote_ref: "Quote",
  invoice_ref: "Invoice",
  supplier_name: "Supplier",
  currency: "Currency",
  subtotal: "Subtotal",
  tax: "Tax",
  total: "Total",
  iban: "IBAN",
  renewal_date: "Renews",
  notice_period_days: "Notice, days",
  auto_renews: "Auto-renews",
  price_clause_summary: "Price clause",
};

export const LANGUAGE_LABEL: Record<string, string> = {
  en: "English",
  de: "German",
};
