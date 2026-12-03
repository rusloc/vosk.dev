import { describe, expect, it } from "vitest";
import { resolveArtifact } from "./artifacts";
import { monthSchema } from "./schema";
import {
  MAX_ERROR_TEXT,
  MAX_FILE_ERRORS,
  MAX_FILE_NAME,
  NO_FILTER,
  buildMonth,
  deadlineOf,
  defaultMonth,
  filterLines,
  monthLabel,
  monthRange,
  monthTotals,
  officeStatus,
  type FileRow,
  type GroupRow,
  type LineRow,
  type OfficeRow,
} from "./shape";

const file = (
  submission_id: number,
  office_id: string | null,
  status: FileRow["status"],
  received_at: string,
  errors: unknown = [],
): FileRow => ({
  submission_id,
  office_id,
  file_name: `f${submission_id}.xlsx`,
  received_at,
  status,
  errors,
  row_count: 10,
});

describe("months", () => {
  it("lists every month of a span, across a year end", () => {
    expect(monthRange("2024-11", "2025-02")).toEqual([
      "2024-11",
      "2024-12",
      "2025-01",
      "2025-02",
    ]);
    expect(monthRange("2026-11", "2026-11")).toEqual(["2026-11"]);
    expect(monthRange("2024-12", "2026-11")).toHaveLength(24);
  });

  it("opens on the newest closed month, or on the only month there is", () => {
    expect(defaultMonth(["2026-09", "2026-10", "2026-11"], "2026-11")).toBe(
      "2026-10",
    );
    expect(defaultMonth(["2026-11"], "2026-11")).toBe("2026-11");
  });

  it("labels a month without parsing a date", () => {
    expect(monthLabel("2026-01")).toBe("Jan 2026");
    expect(monthLabel("2024-12")).toBe("Dec 2024");
  });
});

describe("an office's status (the rule of fn_month_status)", () => {
  it("is late from day 6 of the following month, 00:00 UTC", () => {
    expect(deadlineOf("2026-10")).toBe(Date.parse("2026-11-06T00:00:00Z"));
    // December rolls into January of the next year
    expect(deadlineOf("2026-12")).toBe(Date.parse("2027-01-06T00:00:00Z"));
    const at = (received_at: string) =>
      officeStatus([{ status: "accepted", received_at }], "2026-10", "2026-11");
    expect(at("2026-11-05T23:59:59Z")).toBe("sent");
    expect(at("2026-11-06T00:00:00Z")).toBe("late");
  });

  it("is missing with no file, rejected with no accepted one", () => {
    expect(officeStatus([], "2026-10", "2026-11")).toBe("missing");
    expect(
      officeStatus(
        [{ status: "rejected", received_at: "2026-11-01T08:00:00Z" }],
        "2026-10",
        "2026-11",
      ),
    ).toBe("rejected");
    // a superseded file alone is not an accepted one
    expect(
      officeStatus(
        [{ status: "superseded", received_at: "2026-11-01T08:00:00Z" }],
        "2026-10",
        "2026-11",
      ),
    ).toBe("rejected");
  });

  it("is never late in the open month, which has no deadline yet", () => {
    const at = (received_at: string) =>
      officeStatus([{ status: "accepted", received_at }], "2026-11", "2026-11");
    expect(at("2026-12-05T23:59:59Z")).toBe("sent");
    expect(at("2026-12-06T00:00:00Z")).toBe("sent");
    expect(at("2027-03-01T12:00:00Z")).toBe("sent");
    // still rejected or missing without an accepted file
    expect(officeStatus([], "2026-11", "2026-11")).toBe("missing");
    expect(
      officeStatus(
        [{ status: "rejected", received_at: "2026-12-08T08:00:00Z" }],
        "2026-11",
        "2026-11",
      ),
    ).toBe("rejected");
  });

  it("judges lateness by the first good file, not by a rejected one or a later resend", () => {
    // in time, then resent after the deadline: still sent
    expect(
      officeStatus(
        [
          { status: "superseded", received_at: "2026-11-02T08:00:00Z" },
          { status: "accepted", received_at: "2026-11-20T08:00:00Z" },
        ],
        "2026-10",
        "2026-11",
      ),
    ).toBe("sent");
    // rejected in time, the first good file after the deadline: late
    expect(
      officeStatus(
        [
          { status: "rejected", received_at: "2026-11-02T08:00:00Z" },
          { status: "accepted", received_at: "2026-11-09T08:00:00Z" },
        ],
        "2026-10",
        "2026-11",
      ),
    ).toBe("late");
  });
});

const OFFICES: OfficeRow[] = [
  { office_id: "OF01", office_name: "North office", city: "North" },
  { office_id: "OF02", office_name: "South office", city: "South" },
  { office_id: "OF03", office_name: "East office", city: "East" },
];

const group = (
  office_id: string,
  category: string,
  status: GroupRow["status"],
  n: number,
  diff_cents = 0,
  damaged_qty = 0,
  damaged_cents = 0,
): GroupRow => ({
  office_id,
  category,
  status,
  n,
  diff_cents,
  damaged_qty,
  damaged_cents,
});

const line = (
  office_id: string,
  sku: string,
  category: string,
  status: LineRow["status"],
  diff_qty: number,
  unit_cost_cents: number,
): LineRow => ({
  office_id,
  sku,
  product_name: `Product ${sku}`,
  category,
  unit: "pcs",
  unit_cost_cents,
  book_qty: status === "not_in_crm" ? 0 : 50,
  counted_qty: (status === "not_in_crm" ? 0 : 50) + diff_qty,
  damaged_qty: 0,
  diff_qty,
  diff_cents: diff_qty * unit_cost_cents,
  status,
});

const ROWS = {
  offices: OFFICES,
  files: [
    file(1, "OF01", "accepted", "2026-11-02T09:00:00Z"),
    file(2, "OF02", "rejected", "2026-11-03T09:00:00Z", [
      {
        sheet: "Revision",
        cell: "E19",
        problem: "Counted qty must be a whole number.",
      },
      { sheet: null, cell: null, problem: "Not the registered sender." },
      { cell: "E20" }, // no problem text: dropped
      "noise",
    ]),
    file(3, "OF01", "rejected", "2026-11-01T09:00:00Z", "not an array"),
    // an unknown office code, a readable month: belongs to no office
    file(4, null, "rejected", "2026-11-04T09:00:00Z", [
      {
        sheet: "Revision",
        cell: "B2",
        problem: 'Office code "OF17" is not known.',
      },
    ]),
  ],
  groups: [
    group("OF01", "Cleaning", "match", 90, 0, 3, 1200),
    group("OF01", "Cleaning", "shortage", 4, -5000),
    group("OF01", "Packaging", "shortage", 1, -700),
    group("OF01", "Packaging", "surplus", 2, 900),
    group("OF01", "Packaging", "not_counted", 5),
    group("OF01", "IT accessories", "not_in_crm", 1, 2500),
  ],
  lines: [
    line("OF01", "SKU-00001", "Cleaning", "shortage", -10, 500),
    line("OF01", "SKU-00009", "IT accessories", "not_in_crm", 5, 500),
    line("OF01", "SKU-00002", "Packaging", "surplus", 9, 100),
    line("OF01", "SKU-00003", "Packaging", "shortage", -7, 100),
  ],
};

describe("one month's document", () => {
  const doc = buildMonth("2026-10", "2026-11", ROWS);

  it("passes its own schema", () => {
    expect(monthSchema.safeParse(doc).success).toBe(true);
    expect(doc.open).toBe(false);
    expect(buildMonth("2026-11", "2026-11", ROWS).open).toBe(true);
  });

  it("gives every office a status, its files and its lines by status", () => {
    expect(doc.offices.map((o) => [o.id, o.status, o.files])).toEqual([
      ["OF01", "sent", 2],
      ["OF02", "rejected", 1],
      ["OF03", "missing", 0],
    ]);
    const [of01, of02, of03] = doc.offices;
    expect(of01).toMatchObject({
      lastReceivedAt: "2026-11-02T09:00:00Z",
      lines: { match: 90, shortage: 5, surplus: 2, notCounted: 5, notInCrm: 1 },
      shortageCents: 5700,
      surplusCents: 900,
      notInCrmCents: 2500,
      damagedQty: 3,
      damagedCents: 1200,
    });
    expect(of02?.shortageCents).toBe(0);
    expect(of03?.lastReceivedAt).toBeNull();
  });

  it("reads an office of the open month as sent, whatever the date of its file", () => {
    const nov = buildMonth("2026-11", "2026-11", {
      ...ROWS,
      files: [file(5, "OF03", "accepted", "2027-01-15T09:00:00Z")],
    });
    expect(nov.offices.map((o) => o.status)).toEqual([
      "missing",
      "missing",
      "sent",
    ]);
  });

  it("sums the gaps by category, the largest shortage first", () => {
    expect(doc.categories).toEqual([
      { category: "Cleaning", shortageCents: 5000, surplusCents: 0, lines: 4 },
      {
        category: "Packaging",
        shortageCents: 700,
        surplusCents: 900,
        lines: 3,
      },
      {
        category: "IT accessories",
        shortageCents: 0,
        surplusCents: 2500,
        lines: 1,
      },
    ]);
    // every line that differs, whether or not it was loaded
    expect(doc.linesTotal).toBe(8);
  });

  it("keeps a file's readable errors and drops the rest", () => {
    expect(doc.files).toHaveLength(4);
    expect(doc.files[1]?.errors).toEqual([
      {
        sheet: "Revision",
        cell: "E19",
        problem: "Counted qty must be a whole number.",
      },
      { sheet: null, cell: null, problem: "Not the registered sender." },
    ]);
    expect(doc.files[2]?.errors).toEqual([]);
    expect(doc.files[3]?.officeId).toBeNull();
  });

  it("totals the month", () => {
    expect(monthTotals(doc)).toEqual({
      offices: { sent: 1, late: 0, rejected: 1, missing: 1 },
      shortageCents: 5700,
      surplusCents: 3400, // surplus + not in the CRM
      netCents: -2300,
      damagedQty: 3,
      damagedCents: 1200,
      counted: 98,
      notCounted: 5,
      matchRate: 90 / 98,
    });
    expect(
      monthTotals(buildMonth("2026-11", "2026-11", { ...ROWS, groups: [] }))
        .matchRate,
    ).toBeNull();
  });

  it("filters the lines by office, status, category and text, keeping their order", () => {
    expect(filterLines(doc.lines, NO_FILTER)).toHaveLength(4);
    expect(
      filterLines(doc.lines, { ...NO_FILTER, status: "shortage" }).map(
        (l) => l.sku,
      ),
    ).toEqual(["SKU-00001", "SKU-00003"]);
    expect(
      filterLines(doc.lines, { ...NO_FILTER, category: "Packaging" }),
    ).toHaveLength(2);
    expect(filterLines(doc.lines, { ...NO_FILTER, office: "OF02" })).toEqual(
      [],
    );
    expect(
      filterLines(doc.lines, { ...NO_FILTER, query: "  sku-00009 " }).map(
        (l) => l.status,
      ),
    ).toEqual(["not_in_crm"]);
    expect(
      filterLines(doc.lines, { ...NO_FILTER, query: "product sku-0000" }),
    ).toHaveLength(4);
  });
});

describe("text a visitor's file brings in", () => {
  it("clips a long file name and long error text, and caps the list", () => {
    const doc = buildMonth("2026-11", "2026-11", {
      ...ROWS,
      files: [
        {
          ...file(9, "OF03", "rejected", "2026-12-01T09:00:00Z"),
          file_name: "x".repeat(200),
          errors: Array.from({ length: 60 }, () => ({
            sheet: "Revision",
            cell: "E8",
            problem: "p".repeat(300),
          })),
        },
      ],
    });
    const [f] = doc.files;
    expect(f?.fileName).toHaveLength(MAX_FILE_NAME);
    expect(f?.fileName.endsWith("…")).toBe(true);
    expect(f?.errors).toHaveLength(MAX_FILE_ERRORS);
    expect(f?.errors[0]?.problem).toHaveLength(MAX_ERROR_TEXT);
  });
});

describe("the route's artifact names", () => {
  it("takes `months` and a well-formed month, nothing else", () => {
    expect(resolveArtifact("months")).toEqual({
      kind: "document",
      name: "months",
    });
    expect(resolveArtifact("month/2026-10")).toEqual({
      kind: "document",
      name: "month/2026-10",
    });
    for (const bad of [
      "",
      "month",
      "month/",
      "month/2026-13",
      "month/2026-1",
      "month/2026-10-01",
      "month/2026-10/x",
      "month/2026-10'; drop table offices; --",
      "manifest.json",
      "../months",
    ])
      expect(resolveArtifact(bad), bad).toBeNull();
  });
});
