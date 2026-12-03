import {
  LOADED_MONTHS,
  MONTHS,
  OPEN_MONTH,
  REJECTIONS,
  type Company,
} from "./generate";

// The invariants of the generated company, shared by the build (any problem: exit 1, nothing written) and the tests.

export function checkCompany(c: Company): string[] {
  const bad: string[] = [];
  if (c.offices.length !== 12)
    bad.push(`offices: ${c.offices.length}, expected 12`);
  if (c.products.length !== 1000)
    bad.push(`products: ${c.products.length}, expected 1000`);
  if (new Set(c.products.map((p) => p.sku)).size !== c.products.length)
    bad.push("products: duplicate sku");

  // crm_stock: the identity, no negatives, and a book that rolls (closing = next month's opening)
  const prev = new Map<string, { month: string; book: number }>();
  const perMonth = new Map<string, number>();
  for (const r of c.crm) {
    const q = [
      r.opening_qty,
      r.received_qty,
      r.sold_qty,
      r.transfer_in_qty,
      r.transfer_out_qty,
      r.written_off_qty,
      r.book_qty,
    ];
    if (q.some((v) => !Number.isInteger(v) || v < 0))
      bad.push(`crm ${r.office_id} ${r.sku} ${r.month}: negative or not whole`);
    const book =
      r.opening_qty +
      r.received_qty -
      r.sold_qty +
      r.transfer_in_qty -
      r.transfer_out_qty -
      r.written_off_qty;
    if (book !== r.book_qty)
      bad.push(
        `crm ${r.office_id} ${r.sku} ${r.month}: book ${r.book_qty} ≠ ${book}`,
      );
    const k = `${r.office_id}|${r.sku}`;
    const p = prev.get(k);
    const mi = MONTHS.indexOf(r.month);
    if (mi < 0) bad.push(`crm ${k}: month ${r.month} outside the range`);
    if (p) {
      if (MONTHS.indexOf(p.month) !== mi - 1)
        bad.push(`crm ${k}: ${r.month} does not follow ${p.month}`);
      else if (p.book !== r.opening_qty)
        bad.push(
          `crm ${k} ${r.month}: opening ${r.opening_qty} ≠ last closing ${p.book}`,
        );
    } else if (mi !== 0) bad.push(`crm ${k}: starts in ${r.month}`);
    prev.set(k, { month: r.month, book: r.book_qty });
    perMonth.set(r.month, (perMonth.get(r.month) ?? 0) + 1);
    if (bad.length > 20) return bad;
  }
  for (const [k, p] of prev)
    if (p.month !== OPEN_MONTH) bad.push(`crm ${k}: ends in ${p.month}`);
  for (const m of MONTHS)
    if (!perMonth.get(m)) bad.push(`crm: no rows in ${m}`);
  // transfers are between offices: in = out, per SKU and month
  const net = new Map<string, number>();
  for (const r of c.crm)
    net.set(
      `${r.sku}|${r.month}`,
      (net.get(`${r.sku}|${r.month}`) ?? 0) +
        r.transfer_in_qty -
        r.transfer_out_qty,
    );
  for (const [k, v] of net)
    if (v !== 0) bad.push(`transfers ${k}: in − out = ${v}`);
  const share = new Map<string, number>();
  for (const r of c.crm)
    if (r.month === MONTHS[0])
      share.set(r.office_id, (share.get(r.office_id) ?? 0) + 1);
  for (const [o, n] of share)
    if (n < 650 || n > 920)
      bad.push(`office ${o} stocks ${n} SKUs, expected ~70–90 %`);

  // submissions: one accepted file per office x loaded month, none for the open month
  const accepted = new Map<string, number>();
  for (const s of c.submissions) {
    if (s.month === OPEN_MONTH)
      bad.push(`submission ${s.submission_id}: in the open month`);
    // the SQL's try-it reset wipes files received on or after the day after the open month
    if (s.received_at.getTime() >= Date.UTC(2026, 11, 1))
      bad.push(`submission ${s.submission_id}: received after 2026-11-30`);
    if (s.status === "accepted")
      accepted.set(
        `${s.office_id}|${s.month}`,
        (accepted.get(`${s.office_id}|${s.month}`) ?? 0) + 1,
      );
    if (s.status === "rejected" && s.errors.length === 0)
      bad.push(`submission ${s.submission_id}: rejected without errors`);
    if (s.status !== "rejected" && s.errors.length > 0)
      bad.push(`submission ${s.submission_id}: ${s.status} with errors`);
  }
  for (const o of c.offices)
    for (const m of LOADED_MONTHS)
      if (accepted.get(`${o.office_id}|${m}`) !== 1)
        bad.push(
          `${o.office_id} ${m}: ${accepted.get(`${o.office_id}|${m}`) ?? 0} accepted files`,
        );
  if (
    c.submissions.filter((s) => s.status === "rejected").length !==
    REJECTIONS.length
  )
    bad.push("rejected files: count differs from the stories");
  const ids = c.submissions.map((s) => s.submission_id);
  if (new Set(ids).size !== ids.length) bad.push("submissions: duplicate id");

  // revision_lines: the accepted file's, one per office x SKU x month, only loaded months
  const byId = new Map(c.submissions.map((s) => [s.submission_id, s]));
  const keys = new Set<string>();
  for (const l of c.revisionLines) {
    const s = byId.get(l.submission_id);
    if (
      !s ||
      s.status !== "accepted" ||
      s.office_id !== l.office_id ||
      s.month !== l.month
    )
      bad.push(
        `revision line ${l.office_id} ${l.sku} ${l.month}: not on its accepted file`,
      );
    const k = `${l.office_id}|${l.sku}|${l.month}`;
    if (keys.has(k)) bad.push(`revision line ${k}: duplicate`);
    keys.add(k);
    if (l.counted_qty < 0 || l.damaged_qty < 0 || l.damaged_qty > l.counted_qty)
      bad.push(`revision line ${k}: bad quantities`);
    if (bad.length > 20) return bad;
  }
  return bad;
}
