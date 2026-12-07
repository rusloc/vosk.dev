/**
 * The Supplier Inbox Copilot popup's words (English only, as the site). Enum labels follow SPEC § Enumerations. DRAFT
 * for the owner (12-01), like the showcase's copy in lib/work.ts.
 */
export const SUPPLIER_INBOX_COPY = {
  button: "Agent run",
  tabs: { inbox: "Inbox", ask: "Ask the inbox", run: "Run" },
  recordedNote: "Recorded runs, replayed. Nothing runs live on this page.",
  syntheticNote:
    "Kestrel Supply Co. and its suppliers are made up; so is every email and document.",
  video: "Watch the walkthrough",
  // Shown on a stage that is still the dataset's answer key (source "golden"), not a recorded run.
  golden: {
    case: "Expected result from the dataset's answer key. The recorded reconcile run replaces it.",
    draft: "Expected draft from the dataset's answer key, not a recorded run.",
    ask: "Expected answers from the dataset's answer key. The recorded agent runs replace them.",
  },
  inbox: "Inbox",
  tour: "Guided tour",
  allMail: "All mail",
  backToInbox: "Inbox",
  replay: "Replay",
  stages: {
    triage: "Triage",
    documents: "Read documents",
    case: "Flags",
    draft: "Drafted reply",
    calls: "Run details",
  },
  waiting: "Waiting for the previous step…",
  from: "From",
  noAttachment: "No attachment: the email body is the only source.",
  openPdf: "Open PDF",
  fields: "Fields read",
  fieldsHint:
    "Point at a field, or tab to it, to see where it sits on the page.",
  lineItems: "Line items",
  priceRows: (changed: number, total: number) =>
    `${changed} of ${total} rows change price`,
  page: "Page",
  pageOf: (n: number, file: string) => `Page ${n} of ${file}`,
  confidence: "confidence",
  notLocated: "not located on the page",
  needsReview: "Needs review",
  noReview: "No review needed",
  noCase: "No case: nothing is stored.",
  nothingToFlag: "Nothing to flag.",
  ignored: "Ignored as noise.",
  evidence: "Evidence",
  draftTo: {
    supplier: "To the supplier",
    accounts_payable: "To accounts payable",
  },
  approve: "Approve",
  reject: "Reject",
  undo: "Undo",
  neverSent: "Nothing is sent from this page.",
  approved: "Approved, on this screen only. Nothing was sent.",
  rejected:
    "Rejected, on this screen only. Nothing was sent; the case stays with a person.",
  nextStep: "In a real build:",
  calls: {
    step: "Step",
    target: "Model or analyzer",
    time: "Time",
    tokensIn: "Tokens in",
    tokensOut: "Tokens out",
    pages: "Pages",
    cost: "Est. cost",
    total: "Total",
    cached: "cached",
    none: "No call was recorded for this email.",
  },
  run: {
    title: "The recorded run",
    calls: "Calls",
    time: "Model and service time",
    tokens: "Tokens in / out",
    pages: "PDF pages read",
    cost: "Estimated cost",
    models: "Models",
    gates: "The pipeline's own checks",
    passed: "Passed",
    failed: "Failed",
    notJudged: "Not judged yet",
    byStage: "By stage",
  },
  ask: "Pick a question",
  thinking: "Searching the emails and documents…",
  cites: "Sources",
  askNote:
    "Questions are picked from a fixed list here: typed questions reach a live agent, which this site does not run.",
} as const;

export const STAGE_LABEL: Record<string, string> = {
  triage: "Triage",
  "read-docs": "Read document",
  reconcile: "Reconcile",
  draft: "Draft reply",
  answer: "Answer",
};

/** The pipeline's gate names (foundry/supplier-inbox/pipeline/checks.py), in words. An unknown name shows as it is. */
export const GATE_LABEL: Record<string, string> = {
  "triage.type_28_of_30": "Triage: at least 28 of 30 email types right",
  "triage.em019_flags":
    "Triage: the bank-detail scam carries all three risk flags",
  "triage.noise_no_case": "Triage: the four noise emails open no case",
  "docs.header_digital_0.95":
    "Documents: header fields at least 95% right on digital PDFs",
  "docs.line_item_f1_0.90": "Documents: line items F1 at least 0.90",
  "docs.d13_all_rows":
    "Documents: every row of the four-page price list parsed",
};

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
