"""Render the supplier documents to PDF with reportlab.

Each supplier has its own letterhead style, column names and column order so
that extraction is tested against varied layouts, not one template.
"""
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (PageBreak, Paragraph, SimpleDocTemplate, Spacer,
                                Table, TableStyle)

from .catalog import KESTREL, SUPPLIERS, DUNMORE_RANGES
from .fmt import fdate, money, qty

BOLD = {"Helvetica": "Helvetica-Bold", "Times-Roman": "Times-Bold"}

LAYOUT = {
    "alder": {"header": "split", "cols": ["sku", "description", "qty", "unit_price", "amount"],
              "names": ["Item code", "Description", "Qty", "Unit price", "Amount"]},
    "brightline": {"header": "centered", "cols": ["sku", "description", "qty", "unit_price", "amount"],
                   "names": ["Code", "Description", "Qty", "Rate", "Value"]},
    "corvane": {"header": "split", "cols": ["pos", "sku", "description", "qty", "unit_price", "amount"],
                "names": ["Pos.", "Art.-Nr.", "Bezeichnung", "Menge", "Einzelpreis", "Gesamt"]},
    "dunmore": {"header": "band", "cols": ["description", "sku", "qty", "unit_price", "amount"],
                "names": ["Description", "Part no.", "Qty", "Price each", "Line total"]},
    "fenwick": {"header": "split", "cols": ["pos", "sku", "description", "qty", "unit_price", "amount"],
                "names": ["#", "Product code", "Description", "Quantity", "Unit price", "Net amount"]},
}

T = {
    "en": {
        "title": {"invoice": "INVOICE", "quote": "QUOTATION", "credit_note": "CREDIT NOTE"},
        "number": {"invoice": "Invoice no.", "quote": "Quotation no.", "credit_note": "Credit note no."},
        "date": {"invoice": "Invoice date", "quote": "Date", "credit_note": "Date"},
        "due": "Due date", "valid": "Valid until", "po": "Your order no.",
        "quote_ref": "Our quotation", "invoice_ref": "Original invoice", "reason": "Reason",
        "bill_to": {"invoice": "Bill to", "quote": "Prepared for", "credit_note": "Credit to"},
        "subtotal": "Subtotal", "vat": "VAT {rate}%",
        "total": {"invoice": "Total due EUR", "quote": "Total EUR", "credit_note": "Total credit EUR"},
        "payment": "Payment details", "bank": "Bank", "holder": "Account name",
        "terms": "Payment terms: 30 days net from invoice date. Please quote the invoice number with your payment.",
        "quote_note": "Prices are in EUR and exclude delivery unless stated. This quotation is subject to our standard terms of sale.",
        "credit_note_note": "This credit may be deducted from your next payment.",
        "vat_no": "VAT no.", "page": "Page",
    },
    "de": {
        "title": {"invoice": "RECHNUNG", "quote": "ANGEBOT", "credit_note": "GUTSCHRIFT"},
        "number": {"invoice": "Rechnungsnummer", "quote": "Angebotsnummer", "credit_note": "Gutschriftsnummer"},
        "date": {"invoice": "Rechnungsdatum", "quote": "Datum", "credit_note": "Datum"},
        "due": "Fällig am", "valid": "Gültig bis", "po": "Ihre Bestellnummer",
        "quote_ref": "Unser Angebot", "invoice_ref": "Ursprüngliche Rechnung", "reason": "Grund",
        "bill_to": {"invoice": "Rechnungsempfänger", "quote": "Angebot für", "credit_note": "Gutschrift an"},
        "subtotal": "Zwischensumme", "vat": "USt. {rate} %",
        "total": {"invoice": "Gesamtbetrag EUR", "quote": "Gesamtbetrag EUR", "credit_note": "Gutschriftsbetrag EUR"},
        "payment": "Bankverbindung", "bank": "Bank", "holder": "Kontoinhaber",
        "terms": "Zahlungsbedingungen: 30 Tage netto ab Rechnungsdatum. Bitte geben Sie bei der Zahlung die Rechnungsnummer an.",
        "quote_note": "Alle Preise in EUR, ab Werk. Es gelten unsere Allgemeinen Verkaufsbedingungen.",
        "credit_note_note": "Der Betrag kann mit der nächsten Zahlung verrechnet werden.",
        "vat_no": "USt-IdNr.", "page": "Seite",
        "zero_vat": ("Steuerfreie innergemeinschaftliche Lieferung gemäß § 4 Nr. 1 Buchst. b UStG. "
                     "USt-IdNr. des Leistungsempfängers: {buyer_vat}."),
    },
}


def _styles(sup):
    font = sup.get("font", "Helvetica")
    bold = BOLD[font]
    accent = colors.HexColor(sup.get("accent", "#333333"))
    base = ParagraphStyle("base", fontName=font, fontSize=9.5, leading=13)
    return {
        "font": font, "bold": bold, "accent": accent, "base": base,
        "small": ParagraphStyle("small", parent=base, fontSize=8, leading=10.5,
                                textColor=colors.HexColor("#555555")),
        "name": ParagraphStyle("name", parent=base, fontName=bold, fontSize=17,
                               leading=20, textColor=accent),
        "name_c": ParagraphStyle("name_c", parent=base, fontName=bold, fontSize=18,
                                 leading=22, textColor=accent, alignment=TA_CENTER),
        "name_w": ParagraphStyle("name_w", parent=base, fontName=bold, fontSize=17,
                                 leading=20, textColor=colors.white),
        "title": ParagraphStyle("title", parent=base, fontName=bold, fontSize=15,
                                leading=18, alignment=TA_RIGHT),
        "title_l": ParagraphStyle("title_l", parent=base, fontName=bold, fontSize=15, leading=18),
        "h": ParagraphStyle("h", parent=base, fontName=bold, fontSize=10, leading=13),
        "h2": ParagraphStyle("h2", parent=base, fontName=bold, fontSize=12, leading=16,
                             textColor=accent, spaceBefore=4, spaceAfter=4),
        "right": ParagraphStyle("right", parent=base, alignment=TA_RIGHT),
        "center": ParagraphStyle("center", parent=base, alignment=TA_CENTER),
        "body": ParagraphStyle("body", parent=base, fontSize=10, leading=14.5, spaceAfter=7),
    }


def _doc(path, title, sup, lang):
    def footer(canvas, doc):
        canvas.saveState()
        canvas.setFont(sup.get("font", "Helvetica"), 7.5)
        canvas.setFillColor(colors.HexColor("#666666"))
        line = f"{sup['name']} · {', '.join(sup['address'])}"
        if sup.get("vat_no"):
            line += f" · {T[lang]['vat_no']} {sup['vat_no']}"
        canvas.drawString(18 * mm, 11 * mm, line)
        canvas.drawRightString(A4[0] - 18 * mm, 11 * mm, f"{T[lang]['page']} {doc.page}")
        canvas.restoreState()

    d = SimpleDocTemplate(str(path), pagesize=A4, invariant=1, title=title,
                          author=sup["name"], leftMargin=18 * mm, rightMargin=18 * mm,
                          topMargin=16 * mm, bottomMargin=20 * mm)
    return d, footer


def _letterhead(sup, key, st, right_block=None):
    """Three letterhead variants: split, centered, band."""
    width = A4[0] - 36 * mm
    addr = "<br/>".join(sup["address"])
    contact = f"www.{sup['domain']}"
    kind = LAYOUT.get(key, {}).get("header", "split")
    out = []
    if kind == "band":
        t = Table([[Paragraph(sup["name"], st["name_w"]),
                    Paragraph(f"<font color='white'>{sup['tagline']}</font>", st["right"])]],
                  colWidths=[width * 0.55, width * 0.45])
        t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), st["accent"]),
                               ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                               ("LEFTPADDING", (0, 0), (-1, -1), 10),
                               ("RIGHTPADDING", (0, 0), (-1, -1), 10),
                               ("TOPPADDING", (0, 0), (-1, -1), 10),
                               ("BOTTOMPADDING", (0, 0), (-1, -1), 10)]))
        out += [t, Spacer(1, 4),
                Paragraph(f"{', '.join(sup['address'])} · {contact}", st["small"]),
                Spacer(1, 10)]
        if right_block:
            out += [right_block, Spacer(1, 8)]
    elif kind == "centered":
        out += [Paragraph(sup["name"], st["name_c"]),
                Paragraph(sup["tagline"], st["center"]),
                Paragraph(f"{', '.join(sup['address'])} · {contact}",
                          ParagraphStyle("c2", parent=st["small"], alignment=TA_CENTER)),
                Spacer(1, 4)]
        rule = Table([[""]], colWidths=[width], rowHeights=[2])
        rule.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), st["accent"])]))
        out += [rule, Spacer(1, 10)]
        if right_block:
            out += [right_block, Spacer(1, 8)]
    else:
        left = [Paragraph(sup["name"], st["name"]), Paragraph(sup["tagline"], st["small"]),
                Spacer(1, 3), Paragraph(addr, st["base"]), Paragraph(contact, st["small"])]
        t = Table([[left, right_block or ""]], colWidths=[width * 0.52, width * 0.48])
        t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"),
                               ("LEFTPADDING", (0, 0), (-1, -1), 0),
                               ("RIGHTPADDING", (0, 0), (-1, -1), 0)]))
        out += [t, Spacer(1, 12)]
    return out


def _meta_block(doc, st, lang, align_right=True):
    t = T[lang]
    kind = doc["kind"]
    rows = [(t["number"][kind], doc["number"]), (t["date"][kind], fdate(doc["date"], lang))]
    if doc.get("due_date"):
        rows.append((t["due"], fdate(doc["due_date"], lang)))
    if doc.get("valid_until"):
        rows.append((t["valid"], fdate(doc["valid_until"], lang)))
    if doc.get("po_number"):
        rows.append((t["po"], doc["po_number"]))
    if doc.get("quote_ref"):
        rows.append((t["quote_ref"], doc["quote_ref"]))
    if doc.get("invoice_ref"):
        rows.append((t["invoice_ref"], doc["invoice_ref"]))
    data = [[Paragraph(t["title"][kind], st["title"] if align_right else st["title_l"]), ""]]
    data += [[Paragraph(a, st["small"]), Paragraph(f"<b>{b}</b>", st["right"])] for a, b in rows]
    tab = Table(data, colWidths=[38 * mm, 42 * mm], hAlign="RIGHT" if align_right else "LEFT")
    tab.setStyle(TableStyle([("SPAN", (0, 0), (1, 0)),
                             ("BOTTOMPADDING", (0, 0), (-1, 0), 6),
                             ("TOPPADDING", (0, 1), (-1, -1), 1.5),
                             ("BOTTOMPADDING", (0, 1), (-1, -1), 1.5),
                             ("LEFTPADDING", (0, 0), (-1, -1), 0),
                             ("RIGHTPADDING", (0, 0), (-1, -1), 0)]))
    return tab


def build_commercial(doc, path):
    """Invoice, quotation or credit note."""
    key = doc["supplier"]
    sup = SUPPLIERS[key]
    lang = sup["lang"]
    t = T[lang]
    st = _styles(sup)
    lay = LAYOUT[key]
    d, footer = _doc(path, f"{t['title'][doc['kind']]} {doc['number']}", sup, lang)
    width = A4[0] - 36 * mm
    story = []

    split = lay["header"] == "split"
    story += _letterhead(sup, key, st, _meta_block(doc, st, lang, align_right=True))

    buyer = [Paragraph(t["bill_to"][doc["kind"]], st["small"]),
             Paragraph(f"<b>{KESTREL['name']}</b>", st["base"]),
             Paragraph("<br/>".join(KESTREL["address"]), st["base"]),
             Paragraph(f"{t['vat_no']} {KESTREL['vat_no']}", st["small"])]
    story += buyer + [Spacer(1, 12)]
    if doc.get("reason"):
        story += [Paragraph(f"{t['reason']}: {doc['reason']}", st["base"]), Spacer(1, 8)]

    # line items
    widths = {"pos": 10 * mm, "sku": 30 * mm, "qty": 18 * mm, "unit_price": 25 * mm, "amount": 27 * mm}
    cols = lay["cols"]
    desc_w = width - sum(widths[c] for c in cols if c != "description")
    col_w = [desc_w if c == "description" else widths[c] for c in cols]
    num = {"qty", "unit_price", "amount"}
    head = [Paragraph(f"<b>{n}</b>", st["right"] if c in num else st["base"])
            for c, n in zip(cols, lay["names"])]
    data = [head]
    for i, l in enumerate(doc["line_items"], 1):
        cell = {"pos": str(i), "sku": l["sku"], "description": l["description"],
                "qty": qty(l["qty"], lang), "unit_price": money(l["unit_price"], lang),
                "amount": money(l["amount"], lang)}
        data.append([Paragraph(cell[c], st["right"] if c in num else st["base"]) for c in cols])
    tab = Table(data, colWidths=col_w, repeatRows=1)
    tab.setStyle(TableStyle([
        ("LINEBELOW", (0, 0), (-1, 0), 1, st["accent"]),
        ("LINEBELOW", (0, 1), (-1, -1), 0.25, colors.HexColor("#BBBBBB")),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 4), ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ("LEFTPADDING", (0, 0), (-1, -1), 3), ("RIGHTPADDING", (0, 0), (-1, -1), 3)]))
    story += [tab, Spacer(1, 8)]

    # totals
    rate = doc["vat_rate"] * 100
    rate_s = f"{rate:.0f}"
    tot = [[t["subtotal"], money(doc["subtotal"], lang)],
           [t["vat"].format(rate=rate_s), money(doc["tax"], lang)],
           [t["total"][doc["kind"]], money(doc["total"], lang)]]
    tot = [[Paragraph(a, st["right"]), Paragraph(b, st["right"])] for a, b in tot[:2]] + \
          [[Paragraph(f"<b>{tot[2][0]}</b>", st["right"]), Paragraph(f"<b>{tot[2][1]}</b>", st["right"])]]
    tt = Table(tot, colWidths=[45 * mm, 30 * mm], hAlign="RIGHT")
    tt.setStyle(TableStyle([("LINEABOVE", (0, 2), (-1, 2), 1, st["accent"]),
                            ("TOPPADDING", (0, 0), (-1, -1), 3),
                            ("BOTTOMPADDING", (0, 0), (-1, -1), 3)]))
    story += [tt, Spacer(1, 14)]

    if doc["vat_rate"] == 0 and lang == "de":
        story += [Paragraph(t["zero_vat"].format(buyer_vat=KESTREL["vat_no"]), st["small"]),
                  Spacer(1, 10)]

    if doc["kind"] == "invoice":
        pay = [[Paragraph(f"<b>{t['payment']}</b>", st["base"]), ""],
               [Paragraph(t["holder"], st["small"]), Paragraph(sup["name"], st["base"])],
               [Paragraph(t["bank"], st["small"]), Paragraph(sup["bank"], st["base"])],
               [Paragraph("IBAN", st["small"]), Paragraph(sup["iban"], st["base"])],
               [Paragraph("BIC", st["small"]), Paragraph(sup["bic"], st["base"])]]
        pt = Table(pay, colWidths=[30 * mm, 80 * mm], hAlign="LEFT")
        pt.setStyle(TableStyle([("SPAN", (0, 0), (1, 0)),
                                ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#999999")),
                                ("TOPPADDING", (0, 0), (-1, -1), 2.5),
                                ("BOTTOMPADDING", (0, 0), (-1, -1), 2.5)]))
        story += [pt, Spacer(1, 8), Paragraph(t["terms"], st["small"])]
    elif doc["kind"] == "quote":
        story += [Paragraph(t["quote_note"], st["small"])]
    else:
        story += [Paragraph(t["credit_note_note"], st["small"])]

    d.build(story, onFirstPage=footer, onLaterPages=footer)


def build_price_list(doc, path):
    key = doc["supplier"]
    sup = SUPPLIERS[key]
    lang = sup["lang"]
    st = _styles(sup)
    title = "Trade Price List 2027" if lang == "en" else "Preisliste 2027"
    d, footer = _doc(path, title, sup, lang)
    width = A4[0] - 36 * mm
    story = _letterhead(sup, key, st)
    story += [Paragraph(title, st["title_l"]), Spacer(1, 6)]

    if lang == "en":
        intro = [
            f"Reference {doc['number']} · issued {fdate(doc['date'], lang)}",
            f"These prices take effect on <b>{fdate(doc['effective'], lang)}</b> and replace all earlier lists. "
            "All prices are trade prices in EUR per unit, excluding VAT.",
            "Rising battery cell costs mean we have had to adjust the cordless range. Corded tools, "
            "accessories and hand tools are held at 2026 prices. Orders received by 31 December 2026 "
            "are invoiced at 2026 prices.",
        ]
        heads = ["Part no.", "Description", "Price 2026 (EUR)", "Price 2027 (EUR)"]
    else:
        intro = [
            f"Referenz {doc['number']} · Stand {fdate(doc['date'], lang)}",
            f"Diese Preise gelten ab dem <b>{fdate(doc['effective'], lang)}</b> und ersetzen alle früheren Listen. "
            "Alle Preise in EUR je Gebinde, netto, ab Werk.",
            "Aufgrund gestiegener Rohstoffkosten wurden die Preise der Fassadenfarben angepasst. "
            "Alle übrigen Preise bleiben unverändert.",
        ]
        heads = ["Art.-Nr.", "Bezeichnung", "Preis 2026 (EUR)", "Preis 2027 (EUR)"]
    for p in intro:
        story.append(Paragraph(p, st["body"]))

    def table(rows):
        data = [[Paragraph(f"<b>{h}</b>", st["right"] if i > 1 else st["base"])
                 for i, h in enumerate(heads)]]
        for r in rows:
            data.append([Paragraph(r["sku"], st["base"]), Paragraph(r["description"], st["base"]),
                         Paragraph(money(r["price_2026"], lang), st["right"]),
                         Paragraph(money(r["price_2027"], lang), st["right"])])
        t = Table(data, colWidths=[34 * mm, width - 34 * mm - 64 * mm, 32 * mm, 32 * mm], repeatRows=1)
        t.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#EEEEEE")),
            ("LINEBELOW", (0, 0), (-1, 0), 1, st["accent"]),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F7F7F7")]),
            ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#CCCCCC")),
            ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 5)]))
        return t

    if key == "dunmore":
        names = [n for n, _, _ in DUNMORE_RANGES]
        for i, name in enumerate(names):
            rows = [r for r in doc["rows"] if r["range"] == name]
            story += [Paragraph(name, st["h2"]), table(rows)]
            if i < len(names) - 1:
                story.append(PageBreak())
    else:
        story += [Spacer(1, 4), table(doc["rows"])]
    d.build(story, onFirstPage=footer, onLaterPages=footer)


def build_contract(doc, path):
    sup = SUPPLIERS[doc["supplier"]]
    st = _styles(sup)
    d, footer = _doc(path, doc["title"], sup, "en")
    story = _letterhead(sup, doc["supplier"], st)
    story += [Paragraph(doc["title"], st["title_l"]), Spacer(1, 4),
              Paragraph(f"Issued {fdate(doc['date'], 'en')}", st["small"]), Spacer(1, 10)]
    renewal = fdate(doc["renewal_date"], "en")
    clauses = [
        ("Parties",
         f"This document sets out the renewal terms of Supply Agreement {doc['number']} (the “Agreement”) between "
         f"<b>{sup['name']}</b> of {', '.join(sup['address'])} (the “Supplier”) and <b>{KESTREL['name']}</b> of "
         f"{', '.join(KESTREL['address'])} (the “Customer”)."),
        ("1. Background",
         "The Supplier has supplied thermal and acoustic insulation products to the Customer under the Agreement "
         "since 1 April 2024. The parties wish to record the terms on which the Agreement continues after the "
         "end of its current term."),
        ("2. Current term",
         f"The current term of the Agreement ends on <b>{renewal}</b> (the “Renewal Date”)."),
        ("3. Renewal and notice",
         "The Agreement shall renew automatically for a further period of twelve (12) months commencing on the "
         "Renewal Date (the “Renewal Term”), unless either party gives the other written notice of non-renewal "
         "<b>not less than sixty (60) days before the Renewal Date</b>. Notice must be sent by email to the other "
         "party’s nominated contact and is effective on the day it is received."),
        ("4. Prices during the Renewal Term",
         "The Supplier may adjust its prices with effect from the Renewal Date. Any increase shall not exceed "
         "<b>four per cent (4%)</b> of the prices in force immediately before the Renewal Date. The Supplier shall "
         "notify the Customer of the adjusted prices at least thirty (30) days before the Renewal Date."),
        ("5. Volume rebate",
         "Where the Customer’s net purchases in the Renewal Term exceed EUR 60,000, the Supplier shall credit a "
         "rebate of two per cent (2%) of net purchases within thirty (30) days of the end of the Renewal Term."),
        ("6. Payment",
         "Invoices are payable within thirty (30) days of the invoice date. All other terms of the Agreement, "
         "including delivery, quality and liability, continue unchanged."),
        ("7. Termination for cause",
         "Nothing in these renewal terms limits either party’s right to terminate the Agreement for material "
         "breach in accordance with clause 14 of the Agreement."),
        ("8. Governing law",
         "These renewal terms are governed by the same law as the Agreement, and the same courts have jurisdiction."),
    ]
    for i, (head, text) in enumerate(clauses):
        story += [Paragraph(head, st["h"]), Spacer(1, 2), Paragraph(text, st["body"])]
        if i == 4:
            story.append(PageBreak())
    story += [Spacer(1, 18),
              Paragraph("For and on behalf of the Supplier", st["small"]), Spacer(1, 16),
              Paragraph("Gareth Molloy, Account Manager, Fenwick Insulation Ltd", st["base"]),
              Spacer(1, 18),
              Paragraph("For and on behalf of the Customer", st["small"]), Spacer(1, 16),
              Paragraph("______________________________  Name, title, date", st["base"])]
    d.build(story, onFirstPage=footer, onLaterPages=footer)


def build_letter(doc, path):
    sup = SUPPLIERS[doc["supplier"]]
    st = _styles(sup)
    d, footer = _doc(path, f"Letter {doc['number']}", sup, "en")
    story = _letterhead(sup, doc["supplier"], st)
    m = lambda x: money(x, "en")
    story += [
        Paragraph(fdate(doc["date"], "en"), st["right"]),
        Paragraph(f"Our ref: {doc['number']}", st["right"]), Spacer(1, 10),
        Paragraph("Marta Keane<br/>Purchasing Lead<br/>" + KESTREL["name"] + "<br/>" +
                  "<br/>".join(KESTREL["address"]), st["base"]),
        Spacer(1, 14),
        Paragraph(f"<b>Short delivery against your order {doc['po_number']}, our invoice {doc['invoice_ref']}</b>",
                  st["body"]),
        Paragraph("Dear Marta,", st["body"]),
        Paragraph("Thank you for your email of 24 November about the delivery we made against the above order. "
                  "We have now checked our load sheets and the driver’s delivery note.", st["body"]),
        Paragraph(f"You are correct. The invoice bills 120 lengths of C16 sawn timber 47 x 50 mm, 3.6 m "
                  f"({doc['short_sku']}), but only 100 lengths were loaded. You were therefore short by "
                  f"<b>{doc['short_qty']} lengths</b>. The battens on the same order were delivered in full.",
                  st["body"]),
        Paragraph(f"We will issue a credit note for the missing lengths: {doc['short_qty']} x EUR 4.65 = "
                  f"EUR {m(doc['credit_net'])} net, plus VAT of EUR {m(doc['credit_tax'])}, a total credit of "
                  f"<b>EUR {m(doc['credit_total'])}</b>. The credit note will follow within five working days and "
                  f"can be set against invoice {doc['invoice_ref']}.", st["body"]),
        Paragraph("If you would rather have the 20 lengths delivered instead of a credit, let me know by the end "
                  "of next week and we will add them to your next load at no carriage charge.", st["body"]),
        Paragraph("Please accept our apologies for the error and for the time it has taken to resolve.", st["body"]),
        Spacer(1, 8),
        Paragraph("Yours sincerely,", st["body"]), Spacer(1, 18),
        Paragraph("Declan Hurley<br/>Sales Manager<br/>" + sup["name"], st["base"]),
    ]
    d.build(story, onFirstPage=footer, onLaterPages=footer)


BUILDERS = {"invoice": build_commercial, "quote": build_commercial,
            "credit_note": build_commercial, "price_list": build_price_list,
            "contract": build_contract, "letter": build_letter}


def render(doc, path):
    BUILDERS[doc["kind"]](doc, path)
