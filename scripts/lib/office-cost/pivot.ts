import { readZip, writeZip, type ZipEntry } from "./zip";

// exceljs 4.4.0 (the published version) writes no PivotTables, so the master's pivot is added to the zip afterwards:
// a pivot cache over an Excel Table (no saved records, refreshOnLoad="1": Excel rebuilds it when the file opens), the
// PivotTable on its sheet, and their relationships and content types. The cells under the pivot are pre-filled by the
// caller with the same layout, so a viewer that does not refresh still shows the figures.

export type FieldKind = "string" | "integer" | "number" | "date";
export type CellValue = string | number | Date | null;

export interface PivotField {
  name: string;
  kind: FieldKind;
  values: CellValue[];
}

export interface PivotSpec {
  /** Sheet that holds the PivotTable. */
  sheet: string;
  /** Excel Table the cache reads (by name). */
  table: string;
  name: string;
  /** Every column of the table, in order. */
  fields: PivotField[];
  rowField: number;
  colField: number;
  pageField: number;
  dataField: number;
  dataName: string;
  /** Number format code of the data field; must already exist in styles.xml (used on a cell). */
  dataFormat: string;
  /** 1-based row of the page (filter) field; the body starts two rows below it, in column A. */
  pageRow: number;
  rowHeader: string;
  colHeader: string;
}

const NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const NS_R =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const REL =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const CT = "application/vnd.openxmlformats-officedocument.spreadsheetml";
const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

export const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
const iso = (d: Date) => d.toISOString().slice(0, 19);

/** Distinct non-blank values of an axis field, in the order the pivot shows them. */
export function axisItems(f: PivotField): string[] {
  return [
    ...new Set(f.values.filter((v): v is string => v !== null && v !== "")),
  ].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}
const hasBlank = (f: PivotField) =>
  f.values.some((v) => v === null || v === "");

function sharedItems(f: PivotField, axis: boolean): string {
  const blank = hasBlank(f);
  if (axis) {
    const items = axisItems(f);
    const n = items.length + (blank ? 1 : 0);
    return (
      `<sharedItems${blank ? ' containsBlank="1"' : ""} count="${n}">` +
      items.map((v) => `<s v="${esc(v)}"/>`).join("") +
      (blank ? "<m/>" : "") +
      "</sharedItems>"
    );
  }
  const vals = f.values.filter((v) => v !== null && v !== "");
  if (vals.length === 0)
    return '<sharedItems containsNonDate="0" containsString="0" containsBlank="1"/>';
  if (f.kind === "string")
    return blank ? '<sharedItems containsBlank="1"/>' : "<sharedItems/>";
  if (f.kind === "date") {
    const t = (vals as Date[]).map((d) => d.getTime());
    const lo = iso(new Date(Math.min(...t)));
    const hi = iso(new Date(Math.max(...t) + 86_400_000));
    return `<sharedItems${blank ? "" : ' containsSemiMixedTypes="0"'} containsNonDate="0" containsDate="1" containsString="0"${blank ? ' containsBlank="1"' : ""} minDate="${lo}" maxDate="${hi}"/>`;
  }
  const nums = vals as number[];
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of nums) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const integer = nums.every((v) => Number.isInteger(v));
  return `<sharedItems${blank ? "" : ' containsSemiMixedTypes="0"'} containsString="0"${blank ? ' containsBlank="1"' : ""} containsNumber="1"${integer ? ' containsInteger="1"' : ""} minValue="${lo}" maxValue="${hi}"/>`;
}

function cacheDefinition(s: PivotSpec): string {
  const axes = new Set([s.rowField, s.colField, s.pageField]);
  const rows = s.fields[0]!.values.length;
  return (
    XML_HEAD +
    `<pivotCacheDefinition xmlns="${NS}" xmlns:r="${NS_R}" saveData="0" refreshOnLoad="1" createdVersion="6" refreshedVersion="6" minRefreshableVersion="3" recordCount="${rows}">` +
    `<cacheSource type="worksheet"><worksheetSource name="${esc(s.table)}"/></cacheSource>` +
    `<cacheFields count="${s.fields.length}">` +
    s.fields
      .map(
        (f, i) =>
          `<cacheField name="${esc(f.name)}" numFmtId="0">${sharedItems(f, axes.has(i))}</cacheField>`,
      )
      .join("") +
    "</cacheFields></pivotCacheDefinition>"
  );
}

/** Size of the body: [rows, columns], header rows and grand totals included. */
export function bodySize(s: PivotSpec): [number, number] {
  const r =
    axisItems(s.fields[s.rowField]!).length +
    (hasBlank(s.fields[s.rowField]!) ? 1 : 0);
  const c =
    axisItems(s.fields[s.colField]!).length +
    (hasBlank(s.fields[s.colField]!) ? 1 : 0);
  return [2 + r + 1, 1 + c + 1];
}

const colName = (n: number) => {
  let s = "";
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26))
    s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
};

function pivotTable(s: PivotSpec, numFmtId: number): string {
  const counts = s.fields.map(
    (f) => axisItems(f).length + (hasBlank(f) ? 1 : 0),
  );
  const items = (i: number) =>
    `<items count="${counts[i]! + 1}">` +
    Array.from({ length: counts[i]! }, (_, x) => `<item x="${x}"/>`).join("") +
    '<item t="default"/></items>';
  const fields = s.fields
    .map((_, i) => {
      if (i === s.rowField)
        return `<pivotField axis="axisRow" showAll="0">${items(i)}</pivotField>`;
      if (i === s.colField)
        return `<pivotField axis="axisCol" showAll="0">${items(i)}</pivotField>`;
      if (i === s.pageField)
        return `<pivotField axis="axisPage" showAll="0">${items(i)}</pivotField>`;
      if (i === s.dataField) return '<pivotField dataField="1" showAll="0"/>';
      return '<pivotField showAll="0"/>';
    })
    .join("");
  const axisRows = (n: number) =>
    Array.from({ length: n }, (_, x) =>
      x === 0 ? "<i><x/></i>" : `<i><x v="${x}"/></i>`,
    ).join("") + '<i t="grand"><x/></i>';
  const [h, w] = bodySize(s);
  const top = s.pageRow + 2;
  const ref = `A${top}:${colName(w)}${top + h - 1}`;
  return (
    XML_HEAD +
    `<pivotTableDefinition xmlns="${NS}" name="${esc(s.name)}" cacheId="1" applyNumberFormats="0" applyBorderFormats="0" applyFontFormats="0" applyPatternFormats="0" applyAlignmentFormats="0" applyWidthHeightFormats="1" dataCaption="Values" updatedVersion="6" minRefreshableVersion="3" useAutoFormatting="1" itemPrintTitles="1" createdVersion="6" indent="0" outline="1" outlineData="1" multipleFieldFilters="0" rowHeaderCaption="${esc(s.rowHeader)}" colHeaderCaption="${esc(s.colHeader)}">` +
    `<location ref="${ref}" firstHeaderRow="1" firstDataRow="2" firstDataCol="1" rowPageCount="1" colPageCount="1"/>` +
    `<pivotFields count="${s.fields.length}">${fields}</pivotFields>` +
    `<rowFields count="1"><field x="${s.rowField}"/></rowFields>` +
    `<rowItems count="${counts[s.rowField]! + 1}">${axisRows(counts[s.rowField]!)}</rowItems>` +
    `<colFields count="1"><field x="${s.colField}"/></colFields>` +
    `<colItems count="${counts[s.colField]! + 1}">${axisRows(counts[s.colField]!)}</colItems>` +
    `<pageFields count="1"><pageField fld="${s.pageField}" hier="-1"/></pageFields>` +
    `<dataFields count="1"><dataField name="${esc(s.dataName)}" fld="${s.dataField}" baseField="0" baseItem="0" numFmtId="${numFmtId}"/></dataFields>` +
    '<pivotTableStyleInfo name="PivotStyleLight16" showRowHeaders="1" showColHeaders="1" showRowStripes="0" showColStripes="0" showLastColumn="1"/>' +
    "</pivotTableDefinition>"
  );
}

const rel = (id: string, type: string, target: string) =>
  `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`;
const relsFile = (body: string) =>
  `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${body}</Relationships>`;

/** Adds the PivotTable of `spec` to an .xlsx written by exceljs and returns the new file. */
export function addPivot(xlsx: Buffer, spec: PivotSpec): Buffer {
  const entries = readZip(xlsx);
  const get = (name: string) => entries.find((e) => e.name === name);
  const text = (name: string) => {
    const e = get(name);
    if (!e) throw new Error(`pivot: ${name} missing`);
    return e.data.toString("utf8");
  };
  const put = (name: string, body: string) => {
    const e = get(name);
    if (e) e.data = Buffer.from(body, "utf8");
    else entries.push({ name, data: Buffer.from(body, "utf8") });
  };

  // the sheet's part, through workbook.xml and its rels
  let wb = text("xl/workbook.xml");
  const sheetTag = wb.match(
    new RegExp(`<sheet [^>]*name="${esc(spec.sheet)}"[^>]*/>`),
  );
  const rid = sheetTag?.[0].match(/r:id="([^"]+)"/)?.[1];
  if (!rid) throw new Error(`pivot: sheet ${spec.sheet} not in workbook.xml`);
  let wbRels = text("xl/_rels/workbook.xml.rels");
  const target = wbRels
    .match(new RegExp(`<Relationship [^>]*Id="${rid}"[^>]*>`))?.[0]
    .match(/Target="([^"]+)"/)?.[1];
  if (!target) throw new Error(`pivot: ${rid} not in workbook.xml.rels`);
  const sheetPath = target.startsWith("/") ? target.slice(1) : `xl/${target}`;
  const sheetFile = sheetPath.split("/").pop()!;
  const sheetRels = `xl/worksheets/_rels/${sheetFile}.rels`;

  // the data field's number format id, as exceljs registered it
  const styles = text("xl/styles.xml");
  const fmt = [
    ...styles.matchAll(/<numFmt numFmtId="(\d+)" formatCode="([^"]*)"\/>/g),
  ].find((m) => m[2] === esc(spec.dataFormat));
  if (!fmt)
    throw new Error(
      `pivot: number format ${spec.dataFormat} not in styles.xml`,
    );

  put("xl/pivotCache/pivotCacheDefinition1.xml", cacheDefinition(spec));
  put("xl/pivotTables/pivotTable1.xml", pivotTable(spec, Number(fmt[1])));
  put(
    "xl/pivotTables/_rels/pivotTable1.xml.rels",
    relsFile(
      rel(
        "rId1",
        "pivotCacheDefinition",
        "../pivotCache/pivotCacheDefinition1.xml",
      ),
    ),
  );
  const ptRel = rel(
    "rIdPivotTable1",
    "pivotTable",
    "../pivotTables/pivotTable1.xml",
  );
  const sr = get(sheetRels);
  put(
    sheetRels,
    sr
      ? sr.data
          .toString("utf8")
          .replace("</Relationships>", `${ptRel}</Relationships>`)
      : relsFile(ptRel),
  );

  wbRels = wbRels.replace(
    "</Relationships>",
    `${rel("rIdPivotCache1", "pivotCacheDefinition", "pivotCache/pivotCacheDefinition1.xml")}</Relationships>`,
  );
  put("xl/_rels/workbook.xml.rels", wbRels);
  if (!/xmlns:r="/.test(wb.slice(0, 600)))
    wb = wb.replace("<workbook ", `<workbook xmlns:r="${NS_R}" `);
  const caches =
    '<pivotCaches><pivotCache cacheId="1" r:id="rIdPivotCache1"/></pivotCaches>';
  // CT_Workbook order: … definedNames, calcPr, oleSize, customWorkbookViews, pivotCaches, … extLst
  if (/<calcPr[^>]*\/>/.test(wb))
    wb = wb.replace(/(<calcPr[^>]*\/>)/, `$1${caches}`);
  else if (wb.includes("<extLst>"))
    wb = wb.replace("<extLst>", `${caches}<extLst>`);
  else wb = wb.replace("</workbook>", `${caches}</workbook>`);
  put("xl/workbook.xml", wb);

  let ct = text("[Content_Types].xml");
  ct = ct.replace(
    "</Types>",
    `<Override PartName="/xl/pivotTables/pivotTable1.xml" ContentType="${CT}.pivotTable+xml"/>` +
      `<Override PartName="/xl/pivotCache/pivotCacheDefinition1.xml" ContentType="${CT}.pivotCacheDefinition+xml"/></Types>`,
  );
  put("[Content_Types].xml", ct);
  return writeZip(entries);
}

/** Re-packs an .xlsx with fixed timestamps, so the same content gives the same bytes. */
export function repack(xlsx: Buffer): Buffer {
  const entries: ZipEntry[] = readZip(xlsx);
  return writeZip(entries);
}
