// The "Office cost" synthetic company (docs/office-cost/README.md, "Synthetic company" and "Data contract"): 12 offices
// x 1,000 SKUs x 24 months of CRM book stock, the month-end counts, the emailed files and the registry that reconciles
// them. Pure and seeded: the same seed gives the same rows, byte for byte. Nothing here touches the disk.

export const SEED = 20261203;

/** The 24 months, as the first day of each (Dec 2024 … Nov 2026). */
export const MONTHS: readonly string[] = Array.from({ length: 24 }, (_, i) => {
  const y = 2024 + Math.floor((11 + i) / 12);
  const m = ((11 + i) % 12) + 1;
  return `${y}-${String(m).padStart(2, "0")}-01`;
});
/** Left without files for the live try-it (CRM rows only). */
export const OPEN_MONTH = MONTHS[MONTHS.length - 1]!;
/** Loaded with accepted files: Dec 2024 … Oct 2026. */
export const LOADED_MONTHS = MONTHS.slice(0, -1);
/** A file is on time until the end of this day of the next month, UTC (fn_month_status in data/office-cost/sql/003). */
export const DEADLINE_DAYS = 5;
export const LAYOUT_VERSION = "v1";

// ---------- contract rows ----------

export interface Office {
  office_id: string;
  office_name: string;
  city: string;
  manager_email: string;
  sends_late: boolean;
}
export interface Product {
  sku: string;
  product_name: string;
  category: string;
  unit: "pcs" | "box" | "kg" | "m";
  unit_cost_cents: number;
}
export interface CrmRow {
  office_id: string;
  sku: string;
  month: string;
  opening_qty: number;
  received_qty: number;
  sold_qty: number;
  transfer_in_qty: number;
  transfer_out_qty: number;
  written_off_qty: number;
  book_qty: number;
}
export interface FileError {
  sheet: string;
  cell: string;
  problem: string;
}
export type SubmissionStatus = "accepted" | "rejected" | "superseded";
export interface Submission {
  submission_id: number;
  office_id: string;
  month: string;
  file_name: string;
  sender: string;
  received_at: Date;
  layout_version: string;
  status: SubmissionStatus;
  errors: FileError[];
  row_count: number;
}
export interface RevisionLine {
  submission_id: number;
  office_id: string;
  sku: string;
  month: string;
  counted_qty: number;
  damaged_qty: number;
  comment: string | null;
}
export type RegistryStatus =
  "match" | "shortage" | "surplus" | "not_counted" | "not_in_crm";
/** One row of the `registry` view (data/office-cost/sql/001): not_counted has null count and diff; not_in_crm book 0. */
export interface RegistryRow {
  month: string;
  office_id: string;
  office_name: string;
  city: string;
  sku: string;
  product_name: string;
  category: string;
  unit: string;
  unit_cost_cents: number;
  book_qty: number;
  counted_qty: number | null;
  damaged_qty: number | null;
  diff_qty: number | null;
  diff_value_cents: number | null;
  status: RegistryStatus;
}

// ---------- the counts behind the files (every month, Nov 2026 included) ----------

export type Story =
  | "none"
  | "shrinkage"
  | "surplus"
  | "damaged"
  | "steady_shrinkage"
  | "miscoded_missing"
  | "miscoded_extra";
/** One line of an office's file: a CRM line, or (miscoded_extra) a line the office added. Null count = left blank. */
export interface Count {
  office_id: string;
  sku: string;
  month: string;
  counted_qty: number | null;
  damaged_qty: number;
  comment: string | null;
  story: Story;
}

export interface StoryNote {
  story: string;
  office_id: string;
  month: string;
  detail: string;
}

export interface Company {
  seed: number;
  offices: Office[];
  products: Product[];
  crm: CrmRow[];
  counts: Count[];
  submissions: Submission[];
  revisionLines: RevisionLine[];
  stories: StoryNote[];
}

// ---------- the fixed stories (docs: "Injected stories") ----------

/** One office loses stock in one category every month from a given month. */
export const STEADY = {
  office_id: "OF05",
  category: "IT accessories",
  from: "2025-06-01",
};
/** Sends late every third month, Oct 2026 included. */
export const LATE_OFFICE = "OF09";
const isLateMonth = (mi: number) => mi % 3 === 1;
/** One SKU counted under the wrong code: the right line left blank, a line added for a SKU the office does not stock. */
export const MISCODE = { office_id: "OF03", month: "2026-10-01" };
type Rejection =
  | "wrong_office"
  | "text_in_count"
  | "deleted_column"
  | "last_month"
  | "negative_count";
export const REJECTIONS: readonly {
  office_id: string;
  month: string;
  kind: Rejection;
}[] = [
  { office_id: "OF02", month: "2025-03-01", kind: "wrong_office" },
  { office_id: "OF11", month: "2025-08-01", kind: "text_in_count" },
  { office_id: "OF06", month: "2026-01-01", kind: "deleted_column" },
  { office_id: "OF04", month: "2026-05-01", kind: "last_month" },
  { office_id: "OF10", month: "2026-09-01", kind: "text_in_count" },
  { office_id: "OF07", month: "2026-10-01", kind: "negative_count" },
];
/** An accepted file replaced by a corrected one the next day. */
export const SUPERSEDED = { office_id: "OF08", month: "2025-11-01" };

// ---------- helpers ----------

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const ym = (month: string) => month.slice(0, 7);
export const fileName = (office_id: string, month: string) =>
  `office-cost-revision-${office_id}-${ym(month)}.xlsx`;
/** First day of the month after `month`, UTC. */
export function nextMonthStart(month: string): Date {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(m === 12 ? y + 1 : y, m === 12 ? 0 : m, 1));
}
export const deadline = (month: string) =>
  new Date(nextMonthStart(month).getTime() + DEADLINE_DAYS * 86_400_000);
export const isLate = (s: Pick<Submission, "month" | "received_at">) =>
  s.received_at.getTime() >= deadline(s.month).getTime();

// ---------- catalogue ----------

const CITIES = [
  "Quillmere",
  "Varenholt",
  "Corrowind",
  "Lissendale",
  "Myrtlewick",
  "Fennaport",
  "Brannock Hill",
  "Selbourne Key",
  "Tarrowfield",
  "Wexhollow",
  "Ornsby Cross",
  "Halcombe Reach",
];

interface CategoryDef {
  name: string;
  units: Product["unit"][];
  cost: [number, number]; // cents, per unit
  demand: [number, number]; // units a month, per office before its size factor
  nouns: string[];
  attrs: string[];
}
const CATEGORIES: CategoryDef[] = [
  {
    name: "Office supplies",
    units: ["pcs"],
    cost: [90, 2_800],
    demand: [3, 40],
    nouns: [
      "Stapler",
      "Hole punch",
      "Binder clips",
      "Paper clips",
      "Desk organiser",
      "Letter tray",
      "Scissors",
      "Tape dispenser",
      "Ruler",
      "Calculator",
      "Push pins",
      "Magazine file",
    ],
    attrs: [
      "small",
      "medium",
      "large",
      "black",
      "blue",
      "metal",
      "heavy-duty",
      "compact",
      "grey",
      "recycled",
    ],
  },
  {
    name: "Paper & stationery",
    units: ["box", "pcs"],
    cost: [40, 3_200],
    demand: [4, 60],
    nouns: [
      "Copy paper A4",
      "Copy paper A3",
      "Notebook",
      "Sticky notes",
      "Envelopes C5",
      "Envelopes DL",
      "Ballpoint pens",
      "Gel pens",
      "Highlighters",
      "Markers",
      "Index tabs",
      "Spiral pad",
    ],
    attrs: [
      "80 g",
      "100 g",
      "lined",
      "squared",
      "plain",
      "assorted",
      "yellow",
      "white",
      "pack of 10",
      "pack of 50",
    ],
  },
  {
    name: "IT accessories",
    units: ["pcs"],
    cost: [600, 14_500],
    demand: [2, 25],
    nouns: [
      "USB-C cable",
      "HDMI cable",
      "Wireless mouse",
      "Keyboard",
      "Headset",
      "Webcam",
      "USB hub",
      "Laptop stand",
      "Power adapter",
      "Docking station",
      "Flash drive",
      "Monitor arm",
    ],
    attrs: [
      "1 m",
      "2 m",
      "65 W",
      "64 GB",
      "128 GB",
      "4-port",
      "7-port",
      "wired",
      "wireless",
      "black",
    ],
  },
  {
    name: "Printer consumables",
    units: ["pcs", "box"],
    cost: [900, 12_000],
    demand: [1, 18],
    nouns: [
      "Toner black",
      "Toner cyan",
      "Toner magenta",
      "Toner yellow",
      "Drum unit",
      "Ink cartridge",
      "Label roll",
      "Fuser kit",
      "Waste toner box",
      "Staple cartridge",
    ],
    attrs: [
      "type A",
      "type B",
      "type C",
      "high yield",
      "standard",
      "XL",
      "office",
      "mono",
      "colour",
      "twin pack",
    ],
  },
  {
    name: "Furniture parts",
    units: ["pcs"],
    cost: [250, 9_000],
    demand: [1, 12],
    nouns: [
      "Chair castor",
      "Gas lift",
      "Armrest",
      "Desk leg",
      "Cable tray",
      "Shelf bracket",
      "Drawer runner",
      "Cabinet lock",
      "Hinge",
      "Desk screen",
      "Footrest",
      "Seat cushion",
    ],
    attrs: [
      "50 mm",
      "65 mm",
      "left",
      "right",
      "steel",
      "aluminium",
      "black",
      "white",
      "set of 5",
      "universal",
    ],
  },
  {
    name: "Cleaning",
    units: ["kg", "pcs"],
    cost: [120, 2_600],
    demand: [5, 70],
    nouns: [
      "Floor cleaner",
      "Glass cleaner",
      "Hand soap",
      "Disinfectant",
      "Paper towels",
      "Toilet paper",
      "Bin liners",
      "Microfibre cloths",
      "Sponges",
      "Mop head",
      "Dish soap",
      "Descaler",
    ],
    attrs: [
      "1 l",
      "5 l",
      "lemon",
      "unscented",
      "60 l",
      "120 l",
      "pack of 6",
      "pack of 24",
      "blue",
      "industrial",
    ],
  },
  {
    name: "Kitchen & breakroom",
    units: ["pcs", "box", "kg"],
    cost: [90, 2_400],
    demand: [5, 80],
    nouns: [
      "Coffee beans",
      "Ground coffee",
      "Tea bags",
      "Sugar sticks",
      "Paper cups",
      "Stirrers",
      "Milk portions",
      "Water bottles",
      "Napkins",
      "Cocoa",
      "Biscuits",
      "Filter papers",
    ],
    attrs: [
      "1 kg",
      "500 g",
      "200 ml",
      "300 ml",
      "pack of 100",
      "pack of 500",
      "decaf",
      "green",
      "organic",
      "classic",
    ],
  },
  {
    name: "Packaging",
    units: ["pcs", "box", "m"],
    cost: [20, 1_600],
    demand: [10, 200],
    nouns: [
      "Cardboard box",
      "Bubble wrap",
      "Packing tape",
      "Stretch film",
      "Mailing bag",
      "Void fill",
      "Pallet wrap",
      "Labels",
      "Strapping",
      "Corner protectors",
      "Tissue paper",
      "Courier pouch",
    ],
    attrs: [
      "S",
      "M",
      "L",
      "XL",
      "brown",
      "clear",
      "50 mm",
      "75 mm",
      "printed",
      "plain",
    ],
  },
  {
    name: "Safety & first aid",
    units: ["pcs", "box"],
    cost: [150, 7_500],
    demand: [1, 20],
    nouns: [
      "First aid kit",
      "Plasters",
      "Safety gloves",
      "Hi-vis vest",
      "Ear plugs",
      "Safety glasses",
      "Fire blanket",
      "Eye wash",
      "Face masks",
      "Burn gel",
      "Hard hat",
      "Warning sign",
    ],
    attrs: [
      "small",
      "large",
      "M",
      "L",
      "XL",
      "refill",
      "pack of 10",
      "pack of 50",
      "yellow",
      "orange",
    ],
  },
  {
    name: "Electrical",
    units: ["pcs", "m"],
    cost: [60, 4_800],
    demand: [3, 120],
    nouns: [
      "Extension lead",
      "Power cable",
      "LED bulb",
      "Fluorescent tube",
      "Batteries AA",
      "Batteries AAA",
      "Cable ties",
      "Fuse",
      "Socket strip",
      "Network cable",
      "Light switch",
      "Plug",
    ],
    attrs: [
      "E27",
      "E14",
      "GU10",
      "4-way",
      "6-way",
      "Cat6",
      "3 A",
      "13 A",
      "white",
      "pack of 4",
    ],
  },
];

const COMMENTS = {
  shrinkage: [
    "Not found on the shelf",
    "Short, checked twice",
    "Missing after the move",
    "Could not find the rest",
  ],
  steady: ["Short again", "Missing, as last month", "Not on the shelf"],
  surplus: [
    "Found an extra box",
    "Delivery not booked?",
    "Extra on the back shelf",
  ],
  damaged: [
    "Box torn, units wet",
    "Broken in transit",
    "Damaged packaging",
    "Water damage",
  ],
  miscoded: ["Added: found on the shelf, not on our list"],
};

// ---------- the generator ----------

export function generate(seed = SEED): Company {
  const rnd = mulberry32(seed);
  const uniform = (a: number, b: number) => a + (b - a) * rnd();
  const int = (a: number, b: number) => Math.floor(uniform(a, b + 1)); // inclusive
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)]!;
  const chance = (p: number) => rnd() < p;

  // offices
  const offices: Office[] = CITIES.map((city, i) => {
    const id = `OF${String(i + 1).padStart(2, "0")}`;
    return {
      office_id: id,
      office_name: `${city} office`,
      city,
      manager_email: `manager.${id.toLowerCase()}@example.com`,
      sends_late: id === LATE_OFFICE,
    };
  });
  const size = offices.map(() => uniform(0.5, 1.6));
  const stockShare = offices.map(() => uniform(0.7, 0.9));

  // products: 100 per category, names unique inside the category
  const products: Product[] = [];
  const demand: number[] = [];
  const order = Array.from({ length: 1000 }, (_, i) => i % CATEGORIES.length);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  const used = new Map<string, Set<string>>();
  order.forEach((ci, i) => {
    const c = CATEGORIES[ci]!;
    const names = used.get(c.name) ?? new Set<string>();
    used.set(c.name, names);
    let name = "";
    do name = `${pick(c.nouns)}, ${pick(c.attrs)}`;
    while (names.has(name));
    names.add(name);
    const unit = pick(c.units);
    const [clo, chi] = c.cost;
    const [dlo, dhi] = c.demand;
    products.push({
      sku: `SKU-${String(i + 1).padStart(5, "0")}`,
      product_name: name,
      category: c.name,
      unit,
      unit_cost_cents: Math.round(
        Math.exp(uniform(Math.log(clo), Math.log(chi))),
      ),
    });
    demand.push(Math.exp(uniform(Math.log(dlo), Math.log(dhi))));
  });

  // which office stocks which SKU, and its monthly demand there
  const O = offices.length;
  const P = products.length;
  const stocks: boolean[][] = offices.map((_, o) =>
    products.map(() => chance(stockShare[o]!)),
  );
  const lambda: number[][] = offices.map((_, o) =>
    products.map((_, p) => demand[p]! * size[o]! * uniform(0.6, 1.4)),
  );

  // the mis-coded SKU: an OF03 line whose code with its last two digits swapped is a SKU OF03 does not stock
  const mcOffice = offices.findIndex((x) => x.office_id === MISCODE.office_id);
  let mcFrom = -1;
  let mcTo = -1;
  for (let p = 100; p < P && mcFrom < 0; p++) {
    const d = String(p + 1).padStart(5, "0");
    if (d[3] === d[4]) continue;
    const q = Number(`${d.slice(0, 3)}${d[4]}${d[3]}`) - 1;
    if (
      stocks[mcOffice]![p] &&
      q >= 0 &&
      q < P &&
      !stocks[mcOffice]![q] &&
      lambda[mcOffice]![p]! > 4
    ) {
      mcFrom = p;
      mcTo = q;
    }
  }
  if (mcFrom < 0) throw new Error("no SKU pair for the mis-coded story");

  // state carried month to month: book closing, and the CRM corrections a count triggers next month
  const book: number[][] = offices.map((_, o) =>
    products.map((_, p) =>
      stocks[o]![p] ? Math.round(lambda[o]![p]! * uniform(0.8, 2.5)) : 0,
    ),
  );
  const adjOut: number[][] = offices.map(() => new Array<number>(P).fill(0)); // shortage + damaged, written off
  const adjIn: number[][] = offices.map(() => new Array<number>(P).fill(0)); // surplus, booked as received

  const crm: CrmRow[] = [];
  const counts: Count[] = [];
  const steadyOffice = offices.findIndex(
    (x) => x.office_id === STEADY.office_id,
  );

  MONTHS.forEach((month) => {
    // 1. receipts, write-offs and sales, per office x SKU
    const rows: (CrmRow | null)[][] = offices.map(() =>
      new Array<CrmRow | null>(P).fill(null),
    );
    const left: number[][] = offices.map(() => new Array<number>(P).fill(0));
    for (let o = 0; o < O; o++)
      for (let p = 0; p < P; p++) {
        if (!stocks[o]![p]) continue;
        const l = lambda[o]![p]!;
        const opening = book[o]![p]!;
        let written = adjOut[o]![p]!;
        if (chance(0.01)) written += int(1, 2); // expired, broken in use
        written = Math.min(written, opening);
        let received = adjIn[o]![p]!;
        if (opening - written < l * 1.2)
          received += Math.max(
            0,
            Math.round(l * uniform(1.6, 2.4)) - (opening - written),
          );
        const avail = opening + received - written;
        const sold = Math.min(
          avail,
          Math.max(0, Math.round(l * uniform(0.6, 1.4))),
        );
        left[o]![p] = avail - sold;
        rows[o]![p] = {
          office_id: offices[o]!.office_id,
          sku: products[p]!.sku,
          month,
          opening_qty: opening,
          received_qty: received,
          sold_qty: sold,
          transfer_in_qty: 0,
          transfer_out_qty: 0,
          written_off_qty: written,
          book_qty: 0,
        };
      }
    // 2. transfers between offices: ~1.5 % of SKUs, from the fullest office to the emptiest one
    for (let p = 0; p < P; p++) {
      if (!chance(0.015)) continue;
      let from = -1;
      let to = -1;
      for (let o = 0; o < O; o++) {
        if (!stocks[o]![p]) continue;
        if (from < 0 || left[o]![p]! > left[from]![p]!) from = o;
        if (to < 0 || left[o]![p]! < left[to]![p]!) to = o;
      }
      if (from < 0 || from === to || left[from]![p]! < 6) continue;
      const qty = Math.floor(left[from]![p]! / 3);
      left[from]![p] = left[from]![p]! - qty;
      left[to]![p] = left[to]![p]! + qty;
      rows[from]![p]!.transfer_out_qty += qty;
      rows[to]![p]!.transfer_in_qty += qty;
    }
    // 3. book closing, then the count and what it corrects next month
    for (let o = 0; o < O; o++) {
      const office_id = offices[o]!.office_id;
      for (let p = 0; p < P; p++) {
        adjOut[o]![p] = 0;
        adjIn[o]![p] = 0;
        const r = rows[o]![p];
        if (!r) continue;
        const b = left[o]![p]!;
        r.book_qty = b;
        book[o]![p] = b;
        crm.push(r);

        const c: Count = {
          office_id,
          sku: r.sku,
          month,
          counted_qty: b,
          damaged_qty: 0,
          comment: null,
          story: "none",
        };
        const steady =
          o === steadyOffice &&
          month >= STEADY.from &&
          products[p]!.category === STEADY.category;
        if (o === mcOffice && month === MISCODE.month && p === mcFrom) {
          c.counted_qty = null;
          c.story = "miscoded_missing";
        } else if (steady && b > 0 && chance(0.6)) {
          const s = Math.min(b, int(1, 3));
          c.counted_qty = b - s;
          c.story = "steady_shrinkage";
          if (chance(0.3)) c.comment = pick(COMMENTS.steady);
          adjOut[o]![p] = s;
        } else if (b > 0 && chance(0.02)) {
          const s = Math.min(b, int(1, Math.max(1, Math.round(b * 0.08))));
          c.counted_qty = b - s;
          c.story = "shrinkage";
          if (chance(0.4)) c.comment = pick(COMMENTS.shrinkage);
          adjOut[o]![p] = s;
        } else if (chance(0.003)) {
          const u = int(1, 4);
          c.counted_qty = b + u;
          c.story = "surplus";
          if (chance(0.5)) c.comment = pick(COMMENTS.surplus);
          adjIn[o]![p] = u;
        } else if (b > 0 && chance(0.005)) {
          const d = Math.min(b, int(1, 3));
          c.damaged_qty = d;
          c.story = "damaged";
          c.comment = pick(COMMENTS.damaged);
          adjOut[o]![p] = d;
        }
        counts.push(c);
        if (c.story === "miscoded_missing")
          counts.push({
            office_id,
            sku: products[mcTo]!.sku,
            month,
            counted_qty: b,
            damaged_qty: 0,
            comment: COMMENTS.miscoded[0]!,
            story: "miscoded_extra",
          });
      }
    }
  });

  // ---------- the emailed files ----------

  const linesOf = new Map<string, number>(); // office|month → rows in its file
  for (const c of counts) {
    const k = `${c.office_id}|${c.month}`;
    linesOf.set(k, (linesOf.get(k) ?? 0) + 1);
  }
  type Draft = Omit<Submission, "submission_id">;
  const drafts: Draft[] = [];
  const hours = (d: Date, h: number) => new Date(d.getTime() + h * 3_600_000);
  LOADED_MONTHS.forEach((month, mi) => {
    for (const office of offices) {
      const rowCount = linesOf.get(`${office.office_id}|${month}`) ?? 0;
      const base: Draft = {
        office_id: office.office_id,
        month,
        file_name: fileName(office.office_id, month),
        sender: office.manager_email,
        received_at: hours(nextMonthStart(month), uniform(7, 40)),
        layout_version: LAYOUT_VERSION,
        status: "accepted",
        errors: [],
        row_count: rowCount,
      };
      if (office.sends_late && isLateMonth(mi))
        base.received_at = hours(
          nextMonthStart(month),
          uniform(6 * 24, 11 * 24),
        );
      base.received_at = new Date(
        Math.round(base.received_at.getTime() / 1000) * 1000,
      );
      const rej = REJECTIONS.find(
        (r) => r.office_id === office.office_id && r.month === month,
      );
      if (rej) {
        drafts.push({
          ...base,
          ...rejection(
            rej.kind,
            office.office_id,
            month,
            rowCount,
            linesOf,
            int,
          ),
        });
        base.received_at = hours(base.received_at, Math.round(uniform(2, 26)));
      }
      if (
        office.office_id === SUPERSEDED.office_id &&
        month === SUPERSEDED.month
      ) {
        drafts.push({ ...base, status: "superseded" });
        base.received_at = hours(base.received_at, Math.round(uniform(20, 30)));
        base.file_name = base.file_name.replace(".xlsx", " (corrected).xlsx");
      }
      drafts.push(base);
    }
  });
  drafts.sort(
    (a, b) =>
      a.received_at.getTime() - b.received_at.getTime() ||
      a.office_id.localeCompare(b.office_id),
  );
  const submissions: Submission[] = drafts.map((d, i) => ({
    submission_id: i + 1,
    ...d,
  }));
  const acceptedId = new Map(
    submissions
      .filter((s) => s.status === "accepted")
      .map((s) => [`${s.office_id}|${s.month}`, s.submission_id]),
  );
  const revisionLines: RevisionLine[] = [];
  for (const c of counts) {
    if (c.counted_qty === null) continue; // left blank: not counted
    const id = acceptedId.get(`${c.office_id}|${c.month}`);
    if (id === undefined) continue; // Nov 2026: no file yet
    revisionLines.push({
      submission_id: id,
      office_id: c.office_id,
      sku: c.sku,
      month: c.month,
      counted_qty: c.counted_qty,
      damaged_qty: c.damaged_qty,
      comment: c.comment,
    });
  }

  const stories: StoryNote[] = [
    {
      story: "steady_shrinkage",
      office_id: STEADY.office_id,
      month: STEADY.from,
      detail: `${STEADY.category}: short most months from ${ym(STEADY.from)} on`,
    },
    {
      story: "late_office",
      office_id: LATE_OFFICE,
      month: LOADED_MONTHS.find((_, i) => isLateMonth(i))!,
      detail: `late (after day ${DEADLINE_DAYS} of the next month) for ${LOADED_MONTHS.filter(
        (_, i) => isLateMonth(i),
      )
        .map(ym)
        .join(", ")}`,
    },
    {
      story: "miscoded_sku",
      office_id: MISCODE.office_id,
      month: MISCODE.month,
      detail: `${products[mcFrom]!.sku} left blank, its count typed under ${products[mcTo]!.sku} (not stocked there)`,
    },
    ...REJECTIONS.map((r) => ({
      story: `rejected_${r.kind}`,
      office_id: r.office_id,
      month: r.month,
      detail: "rejected, then resent and accepted",
    })),
    {
      story: "superseded",
      office_id: SUPERSEDED.office_id,
      month: SUPERSEDED.month,
      detail: "accepted, then replaced by a corrected file",
    },
  ];

  return {
    seed,
    offices,
    products,
    crm,
    counts,
    submissions,
    revisionLines,
    stories,
  };
}

function rejection(
  kind: Rejection,
  office_id: string,
  month: string,
  rowCount: number,
  linesOf: Map<string, number>,
  int: (a: number, b: number) => number,
): Pick<Submission, "status" | "errors" | "file_name" | "row_count"> {
  const row = 8 + int(0, rowCount - 1); // the Count table's data starts on row 8
  const err = (
    cell: string,
    problem: string,
  ): Pick<Submission, "status" | "errors"> => ({
    status: "rejected",
    errors: [{ sheet: "Revision", cell, problem }],
  });
  const file = { file_name: fileName(office_id, month), row_count: rowCount };
  switch (kind) {
    case "wrong_office":
      return {
        ...file,
        ...err(
          "B2",
          `Office code OF12 is not the sender's office ${office_id}`,
        ),
      };
    case "text_in_count":
      return {
        ...file,
        ...err(`E${row}`, 'Counted qty is not a whole number: "12 pcs"'),
      };
    case "negative_count":
      return { ...file, ...err(`E${row}`, "Counted qty is negative: -4") };
    case "deleted_column":
      return {
        ...file,
        ...err(
          "F7",
          'Column "Damaged qty" is missing; layout v1 has SKU, Product, Unit, Book qty, Counted qty, Damaged qty, Comment',
        ),
      };
    case "last_month": {
      const prev = MONTHS[MONTHS.indexOf(month) - 1]!;
      return {
        status: "rejected",
        errors: [
          {
            sheet: "Revision",
            cell: "B3",
            problem: `Month ${ym(prev)} is already accepted; the open month is ${ym(month)}`,
          },
        ],
        file_name: fileName(office_id, prev),
        row_count: linesOf.get(`${office_id}|${prev}`) ?? 0,
      };
    }
  }
}

// ---------- the registry and the control totals ----------

/** The `registry` view, for the months that have an accepted file. */
export function registry(
  c: Company,
  months: readonly string[] = LOADED_MONTHS,
): RegistryRow[] {
  const want = new Set(months);
  const office = new Map(c.offices.map((o) => [o.office_id, o]));
  const product = new Map(c.products.map((p) => [p.sku, p]));
  const lines = new Map<string, RevisionLine>();
  for (const l of c.revisionLines)
    if (want.has(l.month)) lines.set(`${l.office_id}|${l.sku}|${l.month}`, l);
  const out: RegistryRow[] = [];
  const row = (
    month: string,
    office_id: string,
    sku: string,
    book: number,
    l: RevisionLine | undefined,
    inCrm: boolean,
  ): RegistryRow => {
    const o = office.get(office_id)!;
    const p = product.get(sku)!;
    const diff = l ? l.counted_qty - book : null;
    const status: RegistryStatus = !inCrm
      ? "not_in_crm"
      : !l
        ? "not_counted"
        : diff === 0
          ? "match"
          : diff! < 0
            ? "shortage"
            : "surplus";
    return {
      month,
      office_id,
      office_name: o.office_name,
      city: o.city,
      sku,
      product_name: p.product_name,
      category: p.category,
      unit: p.unit,
      unit_cost_cents: p.unit_cost_cents,
      book_qty: book,
      counted_qty: l?.counted_qty ?? null,
      damaged_qty: l?.damaged_qty ?? null,
      diff_qty: diff,
      diff_value_cents: diff === null ? null : diff * p.unit_cost_cents,
      status,
    };
  };
  const seen = new Set<string>();
  for (const r of c.crm) {
    if (!want.has(r.month)) continue;
    const k = `${r.office_id}|${r.sku}|${r.month}`;
    seen.add(k);
    out.push(row(r.month, r.office_id, r.sku, r.book_qty, lines.get(k), true));
  }
  for (const [k, l] of lines)
    if (!seen.has(k)) out.push(row(l.month, l.office_id, l.sku, 0, l, false));
  return out;
}

export interface Totals {
  crm_lines: number;
  book_qty: number;
  revision_lines: number;
  counted_qty: number;
  damaged_qty: number;
  registry_lines: number;
  shortage_lines: number;
  surplus_lines: number;
  not_counted_lines: number;
  not_in_crm_lines: number;
  shortage_value_cents: number;
  surplus_value_cents: number;
  diff_value_cents: number;
}
const zero = (): Totals => ({
  crm_lines: 0,
  book_qty: 0,
  revision_lines: 0,
  counted_qty: 0,
  damaged_qty: 0,
  registry_lines: 0,
  shortage_lines: 0,
  surplus_lines: 0,
  not_counted_lines: 0,
  not_in_crm_lines: 0,
  shortage_value_cents: 0,
  surplus_value_cents: 0,
  diff_value_cents: 0,
});

/** Control totals keyed by `key(office_id, month)`: crm_stock, revision_lines and the registry, summed. */
export function totals(
  c: Company,
  reg: RegistryRow[],
  key: (office_id: string, month: string) => string,
): Map<string, Totals> {
  const m = new Map<string, Totals>();
  const at = (o: string, mo: string) => {
    const k = key(o, mo);
    let t = m.get(k);
    if (!t) m.set(k, (t = zero()));
    return t;
  };
  for (const r of c.crm) {
    const t = at(r.office_id, r.month);
    t.crm_lines++;
    t.book_qty += r.book_qty;
  }
  for (const l of c.revisionLines) {
    const t = at(l.office_id, l.month);
    t.revision_lines++;
    t.counted_qty += l.counted_qty;
    t.damaged_qty += l.damaged_qty;
  }
  for (const r of reg) {
    const t = at(r.office_id, r.month);
    t.registry_lines++;
    const v = r.diff_value_cents ?? 0;
    t.diff_value_cents += v;
    if (r.status === "shortage") {
      t.shortage_lines++;
      t.shortage_value_cents += v;
    } else if (r.status === "surplus") {
      t.surplus_lines++;
      t.surplus_value_cents += v;
    } else if (r.status === "not_counted") t.not_counted_lines++;
    else if (r.status === "not_in_crm") t.not_in_crm_lines++;
  }
  return m;
}
