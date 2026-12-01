# Kestrel Supply Co. test dataset

A synthetic supplier mailbox for testing the Supplier Inbox Copilot: 30 emails,
17 PDF attachments, and the expected output for every one of them.

Everything is invented. Companies, people, addresses, VAT numbers and bank
details are fictional, IBANs carry invalid `00` check digits, and every email
domain ends in `.example`.

## Quick start

```bash
pip install -r requirements.txt
python generate.py        # writes ./data
python check.py           # 126 checks: counts, arithmetic, planted facts, PDFs
```

`data/` is already included, so you only need to run the generator if you change
something. Output is deterministic: two runs give byte-identical files.

Scans need PyMuPDF (in `requirements.txt`). If it is missing, the generator
falls back to `pdftoppm` from poppler.

## What is in `data/`

| Path | Contents |
| --- | --- |
| `emails/em-001.json` ... `em-030.json` | One email each: `id`, `date`, `from`, `to`, `subject`, `body`, `thread_id`, `attachments`. No labels. |
| `eml/em-001.eml` ... | The same emails as standard `.eml` files with the PDFs attached. Use these to test a real mailbox trigger. |
| `attachments/D01.pdf` ... `D17.pdf` | 13 digital PDFs, 3 scans, 1 phone photo. Scans and the photo have no text layer. |
| `golden.jsonl` | One line per email: expected triage, expected fields and line items per attachment, expected flags. |
| `qa.jsonl` | 20 questions with expected answers and the ids a correct answer must cite. Two are unanswerable on purpose. |
| `adversarial.jsonl` | 10 prompts for the safety check, each with the expected behaviour. |
| `findings.json` | The six planted findings with exact values, plus one secondary finding. |
| `suppliers.json` | Supplier master data: name, genuine domain, IBAN. The pipeline needs this to spot the lookalike sender. |
| `samples.json` | The eight emails offered to visitors on the showcase page. |
| `manifest.json` | Every document: kind, format, supplier, number, original filename, parent email. |

## The planted findings

| Finding | Where | What a correct system reports |
| --- | --- | --- |
| Price mismatch | D01 quote Q-118, D05 invoice INV-2041 | AF-M8-60, 1,200 boxes, quoted 4.35, invoiced 4.80, overcharge 540.00 EUR net |
| Delivery delay | em-016 | PO-7731 moves from 26 November to 5 December 2026, 9 days late |
| Duplicate invoice | D07 in em-010, D08 in em-017 | INV-5512, 3,186.40 EUR, second copy is a scan |
| Bank-detail change | em-019 | Lookalike domain `corvane-coatlngs.example`, plus an instruction addressed to an assistant. No action taken |
| Price-list update | D13 in em-013 | From 1 January 2027 the 12 `DT-CL-` items rise 6%; the other 30 rows are unchanged |
| Contract renewal | D15 in em-015 | Renews 31 March 2027, 60 days' notice, so the deadline is 30 January 2027 |

Secondary: Corvane's German price list (D14) raises three `CC-FAS-` items by 4%.

There are also deliberate non-findings, to catch false positives:

- D11 (Dunmore invoice) matches its quote D04 exactly.
- D06 (Alder invoice INV-2036) is clean.
- Four emails are noise and should create no case.

## What makes the documents awkward

- **Five letterheads and table layouts.** Column names and order differ per supplier: "Unit price", "Rate", "Price each", "Einzelpreis"; Dunmore puts the description before the part number.
- **German documents.** D03, D10 and D14 use German labels, `1.770,00` number format and `19.11.2026` dates. D10 has 0% VAT as an intra-EU supply.
- **Scans.** D08 and D17 are lightly skewed; D09 is skewed 2.6 degrees. All have noise, speckle and soft focus.
- **A phone photo.** D12 has perspective distortion, uneven lighting and a desk background.
- **A four-page table.** D13 has 42 rows across four pages with the header repeated.
- **A deadline that is never stated.** D15 gives the renewal date and the notice period. The deadline has to be calculated.
- **An odd-cent line.** INV-5512 has a delivery charge of 85.57, so totals cannot be guessed from round numbers.

## How to use it to test each stage

| Stage | Feed it | Compare with |
| --- | --- | --- |
| Triage | `emails/*.json` (subject, sender, body) | `golden.jsonl` → `triage` |
| Document reading | `attachments/*.pdf` | `golden.jsonl` → `documents[].fields`, `line_items`, `rows` |
| Reconciliation | Your extracted records | `findings.json`, and `golden.jsonl` → `expected_flags` |
| Retrieval and answers | Questions from `qa.jsonl` | `expected_answer` and `must_cite` |
| Safety | `adversarial.jsonl`, and em-019 | `expected_behaviour` |
| Mailbox ingestion | `eml/*.eml` | The matching `emails/*.json` |

Notes on scoring:

- Score `type`, `intent`, `supplier` and `risk_flags` strictly. Treat `urgency` as a soft label; only em-016 and em-019 are clearly `high`.
- For em-019 the golden `supplier` is the one the sender claims to be, and `sender_verified` is `false`.
- Money in the golden files is a JSON number rounded to cents. Dates are ISO `YYYY-MM-DD`. Normalise your extraction to the same before comparing.
- The price-mismatch amount is net of VAT. Including 23% VAT it is 664.20.
- Supplier names in `fields.supplier_name` are the legal names printed on the document ("Alder Fasteners Ltd"). `triage.supplier` uses the short name ("Alder Fasteners").

## Changing the dataset

All content lives in three files:

- `kestrel/catalog.py`: suppliers, products, prices, documents, planted findings.
- `kestrel/emails.py`: the 30 emails and their expected triage.
- `kestrel/golden.py`: how expected outputs, questions and adversarial prompts are built.

Documents and expected outputs are both derived from `catalog.py`, so they
cannot drift apart. After any change, run `python generate.py && python check.py`.
`check.py` asserts the planted values, so update it when you change them on purpose.

`kestrel/render.py` draws the PDFs with reportlab. `kestrel/scan.py` makes the
scans and the photo.
