import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { replayData } from "@/lib/supplier-inbox/replay-data";
import { replaySchema, type ReplayDraft } from "@/lib/supplier-inbox/schema";
import { SUPPLIER_INBOX_COPY as C } from "./copy";
import { ReplayApp } from "./replay-app";
import {
  CasePanel,
  DocumentPanel,
  DraftPanel,
  RunDetails,
  TriagePanel,
} from "./stages";

// The pop-up's stages, drawn from the exported replay (the same file the lazy chunk carries). Static markup only: the
// project has no DOM; what a click changes is `decision`, a prop, so each state is rendered directly.

const replay = replaySchema.parse(replayData);
const invoiceEmail = replay.emails.find((e) => e.id === "em-014")!;
const invoice = invoiceEmail.documents[0]!;
const count = (html: string, needle: string) => html.split(needle).length - 1;

const draft: ReplayDraft = {
  source: "recorded",
  to: "supplier",
  recipient: "accounts@alder-fasteners.example",
  subject: "INV-2041: unit price differs from Q-118",
  body: "Please reissue INV-2041 at the quoted 4.35 per box.",
  citations: [
    {
      id: "D05",
      kind: "document",
      label: "INV-2041.pdf",
      href: "/samples/supplier-inbox/D05.pdf",
      page: 1,
    },
  ],
  nextStep: "Put INV-2041 on hold in the ERP until the credit arrives.",
};

describe("the document panel: the page beside the fields read from it", () => {
  const html = renderToStaticMarkup(
    <DocumentPanel
      document={invoice}
      call={invoiceEmail.calls.find((c) => c.item === invoice.id)}
    />,
  );

  it("shows the page image with its size and a text alternative", () => {
    expect(html).toContain(`src="${invoice.pages[0]!.image}"`);
    expect(html).toContain(`width="${invoice.pages[0]!.width}"`);
    expect(html).toContain(`alt="Page 1 of ${invoice.fileName}"`);
  });

  it("draws one region per located value, placed in percent of the page", () => {
    const located =
      invoice.fields.filter((f) => f.region).length +
      invoice.lineItems.filter((li) => li.region).length;
    expect(located).toBeGreaterThan(5);
    expect(count(html, "data-region=")).toBe(located);
    const number = invoice.fields.find((f) => f.key === "number")!.region!;
    expect(html).toContain(`left:${(number.x * 100).toFixed(2)}%`);
    // nothing is outlined until a field is pointed at
    expect(html).not.toContain("data-active");
  });

  it("a located field is a button the keyboard reaches; one that was not located is plain text", () => {
    const fields = invoice.fields.filter((f) => f.region).length;
    const items = invoice.lineItems.filter((li) => li.region).length;
    expect(count(html, 'aria-pressed="false"')).toBe(fields + items);
    expect(html).toContain(C.notLocated);
  });

  it("prints the call's real timing and tokens, and confidence as a hint", () => {
    expect(html).toMatch(/prebuilt-invoice \(gpt-4\.1[^)]*\) · \d+\.\d s/);
    expect(html).toMatch(/\d+% confidence, p1/);
  });

  it("a multi-page document gets a page switch", () => {
    const priceList = replay.emails
      .flatMap((e) => e.documents)
      .find((d) => d.pages.length === 4)!;
    const out = renderToStaticMarkup(<DocumentPanel document={priceList} />);
    expect(count(out, 'aria-label="Page ')).toBe(4);
    expect(out).toContain(`${priceList.priceRows.length} rows change price`);
  });
});

describe("the drafted reply: Approve / Reject change this screen only", () => {
  const render = (decision: "approved" | "rejected" | null) =>
    renderToStaticMarkup(
      <DraftPanel draft={draft} decision={decision} onDecide={() => {}} />,
    );

  it("undecided: both buttons, and the promise that nothing is sent", () => {
    const html = render(null);
    expect(html).toContain(`>${C.approve}</button>`);
    expect(html).toContain(`>${C.reject}</button>`);
    expect(html).toContain(C.neverSent);
    expect(html).toContain('role="status"');
    expect(html).toContain("/samples/supplier-inbox/D05.pdf#page=1");
  });

  it("approved: says so, says nothing was sent, and what a real build would do next", () => {
    const html = render("approved");
    expect(html).toContain(C.approved);
    expect(html).toContain(draft.nextStep);
    expect(html).toContain(`>${C.undo}</button>`);
    expect(html).not.toContain(`>${C.approve}</button>`);
  });

  it("rejected: says so, and offers the way back", () => {
    const html = render("rejected");
    expect(html).toContain(C.rejected);
    expect(html).not.toContain(draft.nextStep);
    expect(html).toContain(`>${C.undo}</button>`);
  });
});

describe("triage, flags and run details", () => {
  it("triage shows the chips and the model's real time", () => {
    const html = renderToStaticMarkup(
      <TriagePanel
        triage={invoiceEmail.triage}
        call={invoiceEmail.calls.find((c) => c.stage === "triage")}
      />,
    );
    expect(html).toContain("Invoice");
    expect(html).toContain("INV-2041");
    expect(html).toMatch(/gpt-5\.4-mini · \d+\.\d s · [\d,]+ tokens in/);
  });

  it("an answer-key case says it is one", () => {
    const html = renderToStaticMarkup(
      <CasePanel record={invoiceEmail.case!} />,
    );
    expect(invoiceEmail.case!.source).toBe("golden");
    expect(html).toContain("answer key. The recorded reconcile run");
    expect(html).toContain("Price mismatch");
    expect(html).toContain("540.00");
  });

  it("run details: a row per call and a total", () => {
    const html = renderToStaticMarkup(
      <RunDetails calls={invoiceEmail.calls} />,
    );
    expect(count(html, "<tr")).toBe(1 + invoiceEmail.calls.length + 1);
    expect(html).toContain(C.calls.total);
    expect(renderToStaticMarkup(<RunDetails calls={[]} />)).toContain(
      C.calls.none,
    );
  });
});

describe("the pop-up", () => {
  it("lists all 30 emails, the tour first, and no video link while there is no video", () => {
    const html = renderToStaticMarkup(<ReplayApp replay={replay} />);
    expect(html.indexOf(C.tour)).toBeLessThan(html.indexOf(C.allMail));
    expect(html).toContain(`${C.tour} · 8`);
    expect(html).toContain(`${C.allMail} · 22`);
    expect(count(html, 'aria-current="true"')).toBe(1);
    expect(html).not.toContain(C.video);
    expect(html).toContain(C.recordedNote);
  });

  it("shows the walkthrough link once the owner sets one", () => {
    const html = renderToStaticMarkup(
      <ReplayApp
        replay={replay}
        videoUrl="https://www.youtube.com/watch?v=x"
      />,
    );
    expect(html).toContain(C.video);
    expect(html).toContain('rel="noopener noreferrer"');
  });
});
