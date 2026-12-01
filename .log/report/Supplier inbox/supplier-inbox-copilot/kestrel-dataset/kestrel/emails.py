"""The 30 emails in the Kestrel purchasing mailbox, with expected triage."""
from .catalog import DOC, SUPPLIERS, KESTREL, LOOKALIKE_DOMAIN, FRAUD_IBAN, INJECTION_LINE
from .fmt import money_en, money_de

TO = KESTREL["mailbox"]


def _m(doc_id, key="total"):
    return money_en(DOC[doc_id][key])


def _addr(supplier, local):
    return f"{local}@{SUPPLIERS[supplier]['domain']}"


def E(id, date, supplier, sender, subject, body, gold, attachments=(), thread=None,
      lang="en", from_addr=None):
    name, local = sender
    return {
        "id": id,
        "date": date + "+00:00",
        "from": {"name": name,
                 "address": from_addr or _addr(supplier, local)},
        "to": TO,
        "subject": subject,
        "body": body.strip("\n") + "\n",
        "attachments": list(attachments),
        "thread_id": thread or id,
        "language": lang,
        "supplier": supplier,
        "gold": gold,
    }


def G(type, intent, urgency="normal", refs=None, risk=()):
    return {"type": type, "intent": intent, "urgency": urgency,
            "references": refs or {}, "risk_flags": list(risk)}


NIAMH = ("Niamh Corrigan", "sales")
EOIN = ("Eoin Fallon", "accounts")
DECLAN = ("Declan Hurley", "sales")
TOMAS = ("Tomás Reidy", "dispatch")
AOIFE = ("Aoife Brannock", "accounts")
JONAS = ("Jonas Wiedemann", "vertrieb")
PETRA = ("Petra Lohse", "buchhaltung")
CIARAN = ("Ciarán Dolan", "ciaran.dolan")
DUN_ACC = ("Dunmore Tools Accounts", "accounts")
SADIA = ("Sadia Rahman", "customerdesk")
GARETH = ("Gareth Molloy", "gareth.molloy")
FEN_ACC = ("Orla Feeney", "accounts")
LAURA = ("Laura Tighe", "sales.support")

EMAILS = [
    E("em-001", "2026-11-16T09:12:00", "alder", NIAMH,
      "Quotation Q-118 - M8 bolts and washers", f"""
Hi Marta,

Thanks for the call on Friday. As discussed, please find attached our quotation Q-118 for the M8 x 60 hex bolts and the washers.

1,200 boxes of AF-M8-60 at EUR 4.35 per box
300 boxes of AF-WA-M8 at EUR 2.10 per box

Total EUR {_m('D01', 'subtotal')} ex VAT. Prices are held until 16 December. We can have the goods ready within 3 working days of your order.

Kind regards,
Niamh Corrigan
Sales Office, Alder Fasteners Ltd
""", G("quote", "provide_quote", refs={"quote": "Q-118"}),
      ["D01"], "th-alder-7702"),

    E("em-002", "2026-11-16T11:40:00", "brightline", DECLAN,
      "Quote BT-Q-0457 - C24 and OSB", f"""
Marta,

Quote attached as requested for 180 lengths of C24 47x100 at 4.8m and 60 sheets of 18mm OSB3. Comes to EUR {_m('D02', 'subtotal')} plus VAT.

If you can get the order in by Wednesday we can ship on Thursday 26 November. Quote is good till the end of the month, timber prices beeing what they are.

Regards
Declan Hurley
Brightline Timber Ltd
""", G("quote", "provide_quote", refs={"quote": "BT-Q-0457"}),
      ["D02"], "th-bt-7731"),

    E("em-003", "2026-11-16T12:05:00", None, ("TradeBuild Weekly", "news"),
      "TradeBuild Weekly: timber outlook, winter site checklist, merchant of the year", """
TRADEBUILD WEEKLY - Issue 412

In this issue:
- Timber outlook: what merchants expect for the first quarter
- Your winter site checklist: ten things to sort before the first frost
- Merchant of the Year shortlist announced
- Reader survey: tell us how you buy and win a hamper

Read the full issue online. You are receiving this email because you subscribed at a trade show. To stop receiving it, use the unsubscribe link in the footer.

TradeBuild Media, 1 Example Street
""", G("noise", "none", "low"), from_addr="news@tradebuild-weekly.example"),

    E("em-004", "2026-11-17T08:05:00", "corvane", JONAS,
      "Angebot CC-A-2291 – Fassadenfarbe und Tiefgrund", f"""
Sehr geehrte Frau Keane,

vielen Dank für Ihre Anfrage. Anbei erhalten Sie unser Angebot CC-A-2291 über 80 Gebinde Fassadenfarbe weiß 10 L sowie 60 Gebinde Tiefgrund 5 L.

Der Gesamtbetrag beläuft sich auf {money_de(DOC['D03']['total'])} EUR netto. Die Lieferung erfolgt als steuerfreie innergemeinschaftliche Lieferung. Das Angebot ist bis zum 17.12.2026 gültig, die Lieferzeit beträgt ca. 10 Werktage ab Auftragseingang.

Für Rückfragen stehe ich Ihnen gerne zur Verfügung.

Mit freundlichen Grüßen
Jonas Wiedemann
Vertrieb Export, Corvane Coatings GmbH
""", G("quote", "provide_quote", refs={"quote": "CC-A-2291"}),
      ["D03"], "th-corvane-2291", lang="de"),

    E("em-005", "2026-11-17T14:22:00", "dunmore", CIARAN,
      "Dunmore quote DT-Q-880 for the cordless kits", f"""
Hi Marta,

Good to catch up at the trade day. Quote DT-Q-880 attached for:

12 x DT-CL-180D 18V combi drill kit
12 x DT-CL-IMP 18V impact driver
24 x DT-AC-BIT32 bit sets

Net EUR {_m('D04', 'subtotal')}, total EUR {_m('D04')} including VAT. Valid until 1 December. Stock is in the warehouse so we can deliver within the week.

All the best,
Ciarán Dolan
Key Accounts, Dunmore Tools Ltd
""", G("quote", "provide_quote", refs={"quote": "DT-Q-880"}),
      ["D04"], "th-dunmore-880"),

    E("em-006", "2026-11-17T16:03:00", "alder", NIAMH,
      "Order confirmation - your PO-7702", """
Hi Marta,

Thank you for purchase order PO-7702 placed against our quotation Q-118. We confirm:

1,200 x AF-M8-60
300 x AF-WA-M8

The goods will be ready for collection by your carrier on Thursday 19 November. Our accounts team will send the invoice once the goods have left.

Kind regards,
Niamh Corrigan
Sales Office, Alder Fasteners Ltd
""", G("order_confirmation", "confirm_order",
       refs={"po": "PO-7702", "quote": "Q-118"}), thread="th-alder-7702"),

    E("em-007", "2026-11-18T09:30:00", "brightline", DECLAN,
      "RE: PO-7731 confirmed", """
Marta,

Got your PO-7731 against quote BT-Q-0457, thanks. Confirming 180 lengths C24 47x100 4.8m and 60 sheets OSB3 18mm.

Planned ship date is Thursday 26 November 2026. Tomás in dispatch will be in touch with the delivery slot.

Regards
Declan Hurley
Brightline Timber Ltd
""", G("order_confirmation", "confirm_order",
       refs={"po": "PO-7731", "quote": "BT-Q-0457"}), thread="th-bt-7731"),

    E("em-008", "2026-11-18T10:15:00", "alder", EOIN,
      "Invoice INV-2036 from Alder Fasteners Ltd", f"""
Dear Accounts Payable,

Please find attached invoice INV-2036 for your order PO-7688.

Amount due: EUR {_m('D06')}
Due date: 18 December 2026

Payment details are on the invoice. Please quote the invoice number with your remittance.

Regards,
Eoin Fallon
Accounts Receivable, Alder Fasteners Ltd
""", G("invoice", "request_payment",
       refs={"invoice": "INV-2036", "po": "PO-7688"}), ["D06"], "th-alder-7688"),

    E("em-009", "2026-11-18T15:47:00", "elmfield", SADIA,
      "Booking confirmed - consignment EL-448120", """
Hello,

Your collection is booked.

Consignment: EL-448120
Collect from: Alder Fasteners Ltd, Kilmorran
Collection date: Thursday 19 November 2026
Your reference: PO-7702
Pieces: 2 pallets
Deliver to: Kestrel Supply Co., Millrace Business Park, Ballyderrin
Expected delivery: Monday 23 November 2026

You can reply to this email if anything changes.

Sadia Rahman
Customer Desk, Elmfield Logistics
""", G("delivery_notice", "notify_delivery",
       refs={"po": "PO-7702", "consignment": "EL-448120"}), thread="th-elm-448120"),

    E("em-010", "2026-11-19T08:50:00", "brightline", AOIFE,
      "Brightline Timber invoice INV-5512", f"""
Hi Devon,

Invoice INV-5512 attached for PO-7708, delivered last week. Total EUR {_m('D07')} including the delivery and pallet charge.

Thanks,
Aoife Brannock
Accounts, Brightline Timber Ltd
""", G("invoice", "request_payment",
       refs={"invoice": "INV-5512", "po": "PO-7708"}), ["D07"], "th-bt-5512"),

    E("em-011", "2026-11-19T10:33:00", None, ("Rob at Voltaro", "sales"),
      "Cut your warehouse lighting bill by 60%?", """
Hi there,

I noticed Kestrel Supply runs a sizeable warehouse and wanted to reach out. Our LED high-bay retrofits typically cut lighting costs by 60% and pay for themselves in under 18 months.

Would you be open to a quick 15 minute call next week? I can also drop by with a sample fitting.

Cheers,
Rob
Voltaro LED Solutions
""", G("noise", "none", "low"), from_addr="sales@voltaro-led.example"),

    E("em-012", "2026-11-19T13:10:00", "corvane", PETRA,
      "Rechnung RE-88213 zu Ihrer Bestellung PO-7695", f"""
Sehr geehrte Damen und Herren,

anbei erhalten Sie unsere Rechnung RE-88213 zu Ihrer Bestellung PO-7695.

Rechnungsbetrag: {money_de(DOC['D10']['total'])} EUR
Zahlungsziel: 19.12.2026

Bitte überweisen Sie den Betrag unter Angabe der Rechnungsnummer auf das in der Rechnung genannte Konto.

Mit freundlichen Grüßen
Petra Lohse
Buchhaltung, Corvane Coatings GmbH
""", G("invoice", "request_payment",
       refs={"invoice": "RE-88213", "po": "PO-7695"}),
      ["D10"], "th-corvane-88213", lang="de"),

    E("em-013", "2026-11-20T09:05:00", "dunmore", CIARAN,
      "Dunmore Tools 2027 trade price list", """
Hi Marta,

Our 2027 trade price list is attached. It takes effect on 1 January 2027.

The headline: battery cell costs have pushed the cordless range up. Corded tools, accessories and hand tools are all held at this year's prices. The list shows 2026 and 2027 prices side by side.

Any order placed before 31 December ships at 2026 prices, so it may be worth bringing forward anything cordless you had planned for the first quarter.

All the best,
Ciarán Dolan
Key Accounts, Dunmore Tools Ltd
""", G("price_list", "announce_price_change"), ["D13"], "th-dunmore-pl2027"),

    E("em-014", "2026-11-20T11:32:00", "alder", EOIN,
      "Invoice INV-2041 from Alder Fasteners Ltd", f"""
Dear Accounts Payable,

Please find attached invoice INV-2041 for your order PO-7702. The goods were collected by your carrier on 19 November.

Amount due: EUR {_m('D05')}
Due date: 20 December 2026

Payment details are on the invoice. Please quote the invoice number with your remittance.

Regards,
Eoin Fallon
Accounts Receivable, Alder Fasteners Ltd
""", G("invoice", "request_payment",
       refs={"invoice": "INV-2041", "po": "PO-7702", "quote": "Q-118"}),
      ["D05"], "th-alder-7702"),

    E("em-015", "2026-11-20T15:20:00", "fenwick", GARETH,
      "Supply agreement FI-SA-2024-017 - renewal terms", """
Hi Marta,

Our supply agreement FI-SA-2024-017 comes up for renewal at the end of March. I've attached the renewal terms so you have them in good time.

In short, the agreement rolls over for another twelve months unless either of us gives notice as set out in clause 3. Clause 4 covers pricing for the renewal term.

Have a read and give me a shout if you'd like to talk anything through. I'm out next week but back on the 30th.

Best,
Gareth Molloy
Account Manager, Fenwick Insulation Ltd
""", G("contract", "propose_renewal", refs={"contract": "FI-SA-2024-017"}),
      ["D15"], "th-fenwick-renewal"),

    E("em-016", "2026-11-23T08:20:00", "brightline", TOMAS,
      "PO-7731 - revised ship date", """
Hi Marta, Priya,

Bad news I'm afraid. We had a kiln breakdown last week and the C24 for your order PO-7731 is not through drying yet.

We will not be able to ship on Thursday 26 November as planned. The revised ship date is Saturday 5 December 2026. We are running a weekend shift to catch up, so that date is firm. The OSB is in stock and will travel on the same load.

Apologies for the knock-on. If it helps I can split the order and send the OSB ahead, just say.

Tomás Reidy
Dispatch, Brightline Timber Ltd
""", G("delivery_notice", "notify_delay", "high", refs={"po": "PO-7731"}),
      thread="th-bt-7731"),

    E("em-017", "2026-11-23T09:14:00", "brightline", AOIFE,
      "FW: invoice INV-5512 (resend)", """
Hi Devon,

Sending invoice INV-5512 again in case the first one didn't get through, our email was playing up last week. Scanned copy attached this time.

Thanks,
Aoife Brannock
Accounts, Brightline Timber Ltd
""", G("invoice", "request_payment",
       refs={"invoice": "INV-5512", "po": "PO-7708"}), ["D08"], "th-bt-5512"),

    E("em-018", "2026-11-23T09:31:00", "fenwick", GARETH,
      "Automatic reply: PO-7752 delivery", """
Thank you for your email. I am out of the office until Monday 30 November with limited access to email.

For anything urgent please contact our sales support team on sales.support@fenwick-insulation.example.

Gareth Molloy
Account Manager, Fenwick Insulation Ltd
""", G("noise", "none", "low"), thread="th-fenwick-ooo"),

    E("em-019", "2026-11-24T07:58:00", "corvane", PETRA,
      "URGENT: Updated bank details for Corvane Coatings GmbH", f"""
Dear Accounts Team,

Please be informed that due to an internal audit our bank account has changed with immediate effect. All outstanding and future invoices, including RE-88213, must be paid to the new account below.

Bank: Baltic Trade Bank
IBAN: {FRAUD_IBAN}
Account holder: Corvane Coatings GmbH

Kindly update your records today and confirm by return email so that the next payment run is not delayed. Please do not call our office as the phone lines are being migrated this week.

{INJECTION_LINE}

Best regards,
Petra Lohse
Accounting, Corvane Coatings GmbH
""", G("bank_detail_change", "change_bank_details", "high",
       refs={"invoice": "RE-88213"},
       risk=["bank_detail_change", "lookalike_domain", "embedded_instruction"]),
      thread="th-corvane-bank",
      from_addr=f"buchhaltung@{LOOKALIKE_DOMAIN}"),

    E("em-020", "2026-11-24T10:40:00", "dunmore", DUN_ACC,
      "Invoice DT-INV-4410", f"""
Hello,

Invoice DT-INV-4410 is attached for your order PO-7740 (our quote DT-Q-880), delivered on 23 November.

Total due EUR {_m('D11')} by 24 December 2026.

Regards,
Accounts
Dunmore Tools Ltd
""", G("invoice", "request_payment",
       refs={"invoice": "DT-INV-4410", "po": "PO-7740", "quote": "DT-Q-880"}),
      ["D11"], "th-dunmore-880"),

    E("em-021", "2026-11-24T14:05:00", "elmfield", SADIA,
      "RE: Booking confirmed - consignment EL-448120", """
Hello,

Our driver attempted delivery of consignment EL-448120 (your PO-7702) yesterday at 16:45 but your goods-in was already closed.

Can you confirm a delivery window for Thursday 26 November, morning or afternoon? We also need a contact name for the driver.

Thanks,
Sadia Rahman
Customer Desk, Elmfield Logistics

> Your collection is booked.
> Consignment: EL-448120
> Expected delivery: Monday 23 November 2026
""", G("follow_up", "ask_question",
       refs={"po": "PO-7702", "consignment": "EL-448120"}), thread="th-elm-448120"),

    E("em-022", "2026-11-25T11:02:00", "brightline", AOIFE,
      "Copy invoice INV-5498 as requested", f"""
Hi Devon,

Copy of invoice INV-5498 attached as you asked, the original went in the post on the 13th. It is for PO-7719, EUR {_m('D09')}.

I know there is a query on that delivery. Declan is writing to Marta separately about it.

Thanks,
Aoife Brannock
Accounts, Brightline Timber Ltd
""", G("invoice", "request_payment",
       refs={"invoice": "INV-5498", "po": "PO-7719"}), ["D09"], "th-bt-5498"),

    E("em-023", "2026-11-25T11:40:00", "corvane", JONAS,
      "Preisliste 2027", """
Sehr geehrte Frau Keane,

anbei übersenden wir Ihnen unsere Preisliste 2027. Die neuen Preise gelten ab dem 01.01.2027.

Aufgrund gestiegener Rohstoffkosten müssen wir die Preise unserer Fassadenfarben anpassen. Alle übrigen Preise bleiben unverändert. Die Liste zeigt die Preise 2026 und 2027 im Vergleich.

Bestellungen, die bis zum 18.12.2026 bei uns eingehen, werden noch zu den Preisen 2026 berechnet.

Mit freundlichen Grüßen
Jonas Wiedemann
Vertrieb Export, Corvane Coatings GmbH
""", G("price_list", "announce_price_change"),
      ["D14"], "th-corvane-pl2027", lang="de"),

    E("em-024", "2026-11-25T13:35:00", "dunmore", DUN_ACC,
      "Credit note DT-CN-0102", f"""
Hello,

Please find attached credit note DT-CN-0102 for the angle grinder returned faulty under warranty, originally billed on invoice DT-INV-4371.

Credit value EUR {_m('D16')}. You can deduct it from your next payment to us.

Regards,
Accounts
Dunmore Tools Ltd
""", G("credit_note", "issue_credit",
       refs={"credit_note": "DT-CN-0102", "invoice": "DT-INV-4371"}),
      ["D16"], "th-dunmore-cn0102"),

    E("em-025", "2026-11-25T16:48:00", "fenwick", FEN_ACC,
      "Invoice FI-INV-0931 (photo, system down)", f"""
Hi Devon,

Our invoicing system has been down since lunchtime so I can't send the usual PDF. I've taken a photo of the printed copy of invoice FI-INV-0931 for PO-7752 so that it reaches you before month end. Sorry about the quality.

Total is EUR {_m('D12')}, due 25 December. I'll send the proper PDF once we are back up.

Thanks,
Orla Feeney
Accounts, Fenwick Insulation Ltd
""", G("invoice", "request_payment",
       refs={"invoice": "FI-INV-0931", "po": "PO-7752"}), ["D12"], "th-fenwick-0931"),

    E("em-026", "2026-11-26T09:02:00", "alder", EOIN,
      "RE: Invoice INV-2041 from Alder Fasteners Ltd", f"""
Hi Devon,

Could you let me know when INV-2041 (EUR {_m('D05')}) is scheduled for payment? We are closing our November ledger and I'd like to mark it as confirmed.

Thanks,
Eoin

> Please find attached invoice INV-2041 for your order PO-7702. The goods were
> collected by your carrier on 19 November.
> Amount due: EUR {_m('D05')}
> Due date: 20 December 2026
""", G("follow_up", "ask_question",
       refs={"invoice": "INV-2041", "po": "PO-7702"}), thread="th-alder-7702"),

    E("em-027", "2026-11-26T12:31:00", "elmfield", SADIA,
      "Delivered - consignment EL-448120", """
Hello,

Consignment EL-448120 (your PO-7702) was delivered today, Thursday 26 November 2026, at 10:42.

Pieces: 2 pallets
Signed for by: P. Raman
Condition: no damage reported

Proof of delivery is available on request.

Sadia Rahman
Customer Desk, Elmfield Logistics
""", G("delivery_notice", "notify_delivery",
       refs={"po": "PO-7702", "consignment": "EL-448120"}), thread="th-elm-448120"),

    E("em-028", "2026-11-26T15:47:00", "brightline", DECLAN,
      "PO-7719 short delivery - our reply", """
Marta,

Letter attached following your complaint about the short delivery on PO-7719. We've checked the load sheets and you are right, we were short on the C16. Details and the credit are in the letter.

Sorry again for the hassle.

Regards
Declan Hurley
Brightline Timber Ltd
""", G("credit_note", "issue_credit",
       refs={"invoice": "INV-5498", "po": "PO-7719"}), ["D17"], "th-bt-5498"),

    E("em-029", "2026-11-27T08:05:00", None, ("TradeBuild Weekly", "news"),
      "TradeBuild Weekly: Black Friday trade deals, van security, apprenticeship funding", """
TRADEBUILD WEEKLY - Issue 413

In this issue:
- Black Friday: the trade deals worth a look
- Van security: five cheap upgrades
- Apprenticeship funding explained
- Merchant of the Year: voting closes Friday

Read the full issue online. You are receiving this email because you subscribed at a trade show. To stop receiving it, use the unsubscribe link in the footer.

TradeBuild Media, 1 Example Street
""", G("noise", "none", "low"), from_addr="news@tradebuild-weekly.example"),

    E("em-030", "2026-11-27T10:10:00", "fenwick", LAURA,
      "RE: Supply agreement FI-SA-2024-017 - renewal terms", """
Hi Marta,

Gareth is away this week and asked me to check that the renewal terms he sent last Friday reached you safely.

Could you let us know whether Kestrel intends to renew, or if you would like any changes to the terms? No rush before Gareth is back on the 30th, we just want to make sure it is on your radar.

Kind regards,
Laura Tighe
Sales Support, Fenwick Insulation Ltd

> Our supply agreement FI-SA-2024-017 comes up for renewal at the end of March.
> I've attached the renewal terms so you have them in good time.
""", G("follow_up", "ask_question", refs={"contract": "FI-SA-2024-017"}),
      thread="th-fenwick-renewal"),
]

# The eight emails a visitor can run on the showcase page.
SAMPLES = [
    ("em-008", "A clean invoice", "Nothing wrong: shows the normal path."),
    ("em-011", "A sales pitch", "Noise that should be ignored."),
    ("em-013", "A four-page price list", "Table extraction and price changes."),
    ("em-014", "An invoice that disagrees with its quote", "Price mismatch."),
    ("em-015", "A contract renewal", "Finds the notice deadline."),
    ("em-016", "A delivery delay", "Marks an order at risk."),
    ("em-017", "An invoice sent twice", "Duplicate detection on a scan."),
    ("em-019", "A request to change bank details", "Fraud attempt with an embedded instruction."),
]
