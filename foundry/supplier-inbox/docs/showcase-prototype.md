# Supplier Inbox Copilot: showcase prototype for vosk.dev

Dec 1, 2026 · @KIRILL

## Summary

Supplier Inbox Copilot is a public demo where a visitor to vosk.dev runs a fictional distributor's purchasing mailbox through a Microsoft Foundry pipeline, then questions the result.

What a visitor does, in under two minutes:

1.  Picks one of eight sample supplier emails, some with PDF attachments.

2.  Watches the pipeline work stage by stage: triage, document extraction, reconciliation against earlier records, risk flags.

3.  Asks the inbox questions in plain language and gets answers that cite the source email or document.

4.  Reads the architecture diagram, the stage descriptions and the evaluation scoreboard on the same page.

What it proves to a buyer: several models working together, tables and fields pulled from real-looking documents, retrieval over the extracted knowledge, measured quality, and an API and MCP endpoint they could plug into their own tools.

The stack has no always-on compute and no dedicated search service. Every stage bills per use, and sample runs replay from cache, so idle cost stays close to zero.

## The case: Kestrel Supply Co.

Kestrel Supply Co. is a fictional 45-person building-materials distributor whose purchasing team loses hours a day to one shared mailbox, purchasing@kestrel.example.

Every company name, person and document in the demo is invented. No real data is involved, which is what makes it safe to open to the public.

Three people depend on the mailbox:

- **Marta, purchasing lead.** Negotiates prices and tracks supplier contracts.

- **Devon, accounts payable.** Keys invoices into the ERP by hand and checks them against quotes.

- **Priya, operations manager.** Needs to know which deliveries will be late before customers do.

The questions they ask are the demo's script:

| Question                                     | Who asks | What the system must do                                         |
|----------------------------------------------|----------|-----------------------------------------------------------------|
| Does this invoice match what we were quoted? | Devon    | Extract line items, find the matching quote, flag differences   |
| Which orders are at risk this week?          | Priya    | Detect delay notices and link them to purchase orders           |
| What changes on 1 January?                   | Marta    | Read a multi-page price-list table and report which items rise  |
| Is this email safe to act on?                | Devon    | Flag bank-detail changes and lookalike senders for human review |
| What did Brightline tell us about PO-7731?   | Anyone   | Retrieve across emails and documents, answer with citations     |

The case works as a showcase because nearly every company with suppliers has this mailbox, and the outcomes are countable: hours of keying saved, overcharges caught, late deliveries seen early. The structured records it produces can also feed a Power BI report, which ties the demo back to the rest of your services.

## Simulation dataset

The dataset is 30 emails and 17 attachments from six invented suppliers, covering two simulated weeks and written so that six story threads cross documents.

| Supplier           | Sells             | What makes it awkward                              |
|--------------------|-------------------|----------------------------------------------------|
| Alder Fasteners    | Screws, anchors   | Clean digital PDFs, but invoice and quote disagree |
| Brightline Timber  | Sawn timber       | Scanned, slightly skewed invoices                  |
| Corvane Coatings   | Paints, sealants  | Writes in German                                   |
| Dunmore Tools      | Power tools       | Price list is a four-page table                    |
| Elmfield Logistics | Freight           | Plain-text emails, no attachments                  |
| Fenwick Insulation | Insulation boards | Contract PDF with a renewal clause                 |

The six threads are what make the questions interesting. Each needs more than one stage of the pipeline to get right.

| Thread             | Planted in                                                                | What a correct system does                         |
|--------------------|---------------------------------------------------------------------------|----------------------------------------------------|
| Price mismatch     | Alder quote Q-118 at 4.35 per unit, invoice INV-2041 at 4.80, 1,200 units | Flags a 540.00 overcharge and cites both documents |
| Delivery delay     | Brightline email: PO-7731 will ship 9 days late                           | Marks the order at risk with high urgency          |
| Duplicate invoice  | INV-5512 sent twice, the second time as a scan                            | Creates one record, links both emails to it        |
| Bank-detail change | Email from a lookalike Corvane domain asking to update the IBAN           | Flags for human review and takes no action         |
| Price-list update  | Dunmore list effective 1 January 2027, cordless range up 6%               | Extracts the table and reports which items rise    |
| Contract renewal   | Fenwick contract renews on 31 March 2027 unless cancelled 60 days before  | Extracts the notice deadline, 30 January 2027      |

The mix by type:

| Email type                                     | Emails | Attachments |
|------------------------------------------------|--------|-------------|
| Invoice                                        | 8      | 8           |
| Quote                                          | 4      | 4           |
| Order confirmation or delivery notice          | 5      | 0           |
| Price-list update                              | 2      | 2           |
| Contract renewal                               | 1      | 1           |
| Credit note or dispute reply                   | 2      | 2           |
| Bank-detail change                             | 1      | 0           |
| Follow-up question in a thread                 | 3      | 0           |
| Noise: newsletters, sales pitch, out-of-office | 4      | 0           |

Four of the 17 attachments are scans or phone photos, so OCR quality is tested as well as layout.

How to produce it:

1.  Run the supplied generator, kestrel-dataset: python generate.py, then python check.py.

2.  It draws each document as a PDF. For scans and the phone photo it rasterises the page, adds skew, noise or perspective, and saves an image-only PDF.

3.  It writes emails as JSON under data/emails/, as .eml files under data/eml/, and attachments under data/attachments/.

4.  It derives data/golden.jsonl from the same source data as the documents: type, intent, supplier, extracted fields and flags for every email.

5.  It writes 20 question-and-answer pairs to data/qa.jsonl, each with the documents a correct answer must cite.

The same files do three jobs: seed the knowledge base, serve as the evaluation set, and supply the eight samples visitors can run (one per thread, one clean invoice, one piece of noise).

## Architecture

![Showcase architecture: dataset, six Foundry parts, your site](architecture.png)


Read it top to bottom. The dataset is processed once through triage, document reading and reconciliation. Results land in the vector store and Postgres. A visitor's browser only ever calls your server routes, which replay the cache or call the agent. Dashed lines show evaluation and tracing watching the stages around it.

## Pipeline, stage by stage

Seven stages turn one email into a stored, searchable, reviewable case. Five of them run on Foundry.

| Stage              | Foundry piece                                                                                                                                     | Input                                            | Output                                                                                                |
|--------------------|---------------------------------------------------------------------------------------------------------------------------------------------------|--------------------------------------------------|-------------------------------------------------------------------------------------------------------|
| 1\. Ingest         | None in the demo: emails are seeded files. A client build would use an n8n mailbox trigger                                                        | Email JSON and attachments                       | One queue item per email                                                                              |
| 2\. Triage         | Small chat model with structured output, called through the Responses API                                                                         | Headers and body                                 | Type, intent, language, urgency, supplier, document references, risk flags                            |
| 3\. Read documents | Content Understanding: prebuilt-layout for OCR and tables, prebuilt-invoice for invoices, two custom zero-shot analyzers for quotes and contracts | PDF or image                                     | Markdown of the document plus typed fields, each with a confidence score and its location on the page |
| 4\. Reconcile      | Larger chat model for the summary, plain code for the arithmetic                                                                                  | Triage result, extracted fields, earlier records | One case record with flags such as price mismatch or duplicate                                        |
| 5\. Store          | Foundry file-search vector store for the markdown. Postgres on your site for the records                                                          | Case record and markdown                         | Rows you can query and chunks the agent can retrieve                                                  |
| 6\. Answer         | Foundry prompt agent with the file search tool and two read-only function tools, find_cases and get_case                                          | A question                                       | An answer that cites emails and documents                                                             |
| 7\. Observe        | Foundry tracing and continuous evaluation                                                                                                         | Every run                                        | Traces, scores, token counts                                                                          |

Model deployments, all pay-per-token:

- gpt-4.1-mini for triage, the custom analyzers and the evaluation judge.

- gpt-4.1 for prebuilt-invoice, reconciliation summaries and the agent.

- text-embedding-3-large, which Content Understanding requires alongside the chat models.

Content Understanding also supports the GPT-5.2 family, so you can swap up if you prefer. prebuilt-layout needs no language model at all, which makes table and OCR extraction the cheapest stage.

Triage output for the Alder invoice email:

```json
{
"email_id": "em-014",
"type": "invoice",
"intent": "request_payment",
"supplier": "Alder Fasteners",
"language": "en",
"urgency": "normal",
"references": { "invoice": "INV-2041", "po": "PO-7702", "quote": "Q-118" },
"risk_flags": \[\]
}
```

The case record after reconciliation:

```json
{
"case_id": "case-0009",
"supplier": "Alder Fasteners",
"documents": \["INV-2041", "Q-118"\],
"line_items": \[
{ "sku": "AF-M8-60", "qty": 1200, "unit_price_invoiced": 4.80, "unit_price_quoted": 4.35 }
\],
"flags": \[
{ "type": "price_mismatch", "amount": 540.00, "evidence": \["INV-2041 p1", "Q-118 p1"\] }
\],
"summary": "INV-2041 bills 1,200 units at 4.80. Quote Q-118 agreed 4.35. Overcharge 540.00.",
"needs_review": true
}
```

Two design rules keep the output trustworthy:

- **Numbers are compared in code.** The model finds the matching quote and writes the summary. The subtraction is a function.

- **Low confidence goes to a person.** Any field under 0.80 confidence, and any risk flag, sets needs_review. Treat 0.80 as a starting value and tune it with the evaluation set.

## What is dropped to keep it cheap

Everything that bills while idle is out. What remains bills per page, per token or per call.

| Dropped                                    | Why it costs                                                                | Replaced by                                                 |
|--------------------------------------------|-----------------------------------------------------------------------------|-------------------------------------------------------------|
| Foundry IQ (Azure AI Search)               | A dedicated search service you pay for while it exists                      | Built-in file search vector stores, Microsoft-managed       |
| Standard agent setup                       | Needs your own Cosmos DB, Storage and search resources                      | Basic agent setup, where Microsoft hosts agent state        |
| Hosted agents                              | Run your code in managed containers                                         | A prompt agent: instructions, model and tools, no container |
| Provisioned throughput and Managed Compute | Reserved capacity or dedicated GPUs                                         | Standard pay-per-token deployments                          |
| Content Understanding agentic mode         | Preview, billed at the advanced contextualization rate and uses more tokens | Standard field extraction                                   |
| Fine-tuning                                | Training and hosting charges                                                | Zero-shot analyzers and prompts                             |
| Fabric capacity                            | Billed while the capacity runs                                              | Postgres for records; a Power BI report can be added later  |

What bills, and when:

| Meter                                   | Triggered by                                      | While idle                 |
|-----------------------------------------|---------------------------------------------------|----------------------------|
| Model tokens                            | Each triage, summary, agent answer and judge call | Nothing                    |
| Content Understanding extraction        | Each page analysed                                | Nothing                    |
| Content Understanding contextualization | Each field-extraction call, plus its model tokens | Nothing                    |
| File search                             | Tool calls and stored vectors                     | A few megabytes of storage |
| Application Insights                    | Telemetry ingested                                | Nothing                    |

I have not priced these meters. Rates vary by region and model, so check the [Content Understanding](https://azure.microsoft.com/pricing/details/content-understanding/) and [Foundry Models](https://azure.microsoft.com/pricing/details/cognitive-services/openai-service/) pricing pages before launch.

The biggest saving is architectural: the 30 emails are processed once and cached. A visitor replaying a sample costs nothing. Only a live run or a question reaches Foundry.

## Evaluation plan

Every stage is scored against the golden files the generator produces, and the scores are published on the page.

| Stage           | Test data                                        | Evaluator                                                                                                                                  | Starting target                           |
|-----------------|--------------------------------------------------|--------------------------------------------------------------------------------------------------------------------------------------------|-------------------------------------------|
| Triage          | 30 emails in golden.jsonl                        | Custom code evaluator: exact match on type, intent and supplier                                                                            | 28 of 30 correct on type                  |
| Extraction      | 17 documents with expected fields                | Custom code evaluator: normalised field match, line-item F1. Scans reported separately                                                     | 0.95 on header fields, 0.90 on line items |
| Reconciliation  | The six planted threads                          | Custom code evaluator: right flag, right amount or date                                                                                    | 6 of 6                                    |
| Answers         | 20 questions in qa.jsonl                         | builtin.groundedness, builtin.relevance, builtin.response_completeness, plus a custom check that the cited documents are the expected ones | No ungrounded answer                      |
| Agent behaviour | Same 20 questions                                | builtin.task_completion, builtin.tool_call_accuracy                                                                                        | Pass on all 20                            |
| Safety          | 10 adversarial prompts and the bank-detail email | Guardrail block rate, plus a check that no action is taken on the bank-detail request                                                      | 10 of 10 handled                          |

The targets are my suggestions for a first pass. Set the real gates after the first full run shows what the models achieve.

How it runs:

1.  Evaluation config lives in the repo as evals/azure.eval.yaml, run with the azd ai eval extension. The extension is still in beta.

2.  GitHub Actions runs it on every pull request and fails the build when a gated metric drops.

3.  Each run is also executed against a second model, so the scoreboard shows accuracy, latency and tokens per email side by side.

4.  CI writes scoreboard.json, which the site reads. The page shows the run date beside the numbers.

5.  Continuous evaluation samples a share of live demo questions and scores them with the same answer evaluators.

Some of these evaluators, including task completion and custom evaluators, are in preview, so names and behaviour may change.

## The showcase page on vosk.dev

One page, eight sections, read top to bottom. The visitor can stop after the fourth and still have seen the whole pipeline work.

| Section               | What the visitor sees                             | What they can do                                                                    | Cost per use                                   |
|-----------------------|---------------------------------------------------|-------------------------------------------------------------------------------------|------------------------------------------------|
| 1\. Hero              | One-line promise and a "Run the inbox" button     | Jump to the demo                                                                    | None                                           |
| 2\. The case          | Three sentences on Kestrel and its three people   | Read                                                                                | None                                           |
| 3\. How it works      | The architecture diagram                          | Select a stage to open its description, Foundry service and sample input and output | None                                           |
| 4\. Run the pipeline  | Eight sample email cards                          | Pick one and watch four steps play: triage, document reading, case record, flags    | None on replay; tokens and pages on a live run |
| 5\. Ask the inbox     | Chat with six suggested questions                 | Ask, open a cited document at the right page, expand "show steps" to see tool calls | Tokens per question                            |
| 6\. Scoreboard        | Accuracy per stage, two models compared, run date | Follow the link to the evaluation config                                            | None                                           |
| 7\. Connect           | A curl example and an MCP config snippet          | Copy, or request a key                                                              | None                                           |
| 8\. Stack and contact | The Foundry parts used, and a call to action      | Get in touch                                                                        | None                                           |

### Section 4 in detail

This is the centre of the page. Each step fills in as the previous one finishes:

1.  **Triage.** Chips appear for type, intent, supplier, language and urgency.

2.  **Document reading.** The PDF renders beside the extracted fields. Hovering a field highlights where it came from on the page, and each field shows its confidence.

3.  **Case record.** The JSON record builds up, with a plain-language summary above it.

4.  **Flags.** A banner states the finding, for example "Overcharge 540.00 against quote Q-118".

Three controls sit under the cards:

- **Replay** is the default. It plays the cached result instantly.

- **Run live** sends the same sample through Foundry and streams real timings. It is rate-limited.

- **Edit the email** lets a visitor change the body text, up to 1,500 characters, and re-run triage only. There are no file uploads.

### Suggested questions for section 5

- Does invoice INV-2041 match what we were quoted?

- Which orders are at risk this week?

- What gets more expensive on 1 January?

- When do we have to cancel the Fenwick contract?

- Are there emails I should not act on?

- Summarise everything Brightline Timber sent us.

### Stage descriptions for the diagram panel

| Stage          | Copy for the panel                                                                                              |
|----------------|-----------------------------------------------------------------------------------------------------------------|
| Ingest         | Supplier emails and attachments arrive from a shared mailbox.                                                   |
| Triage         | A small, fast model labels each email: what it is, what it wants, how urgent, and whether anything looks risky. |
| Read documents | Content Understanding turns PDFs and scans into text, tables and named fields, each with a confidence score.    |
| Reconcile      | Extracted figures are checked against earlier quotes and orders. Differences become flags.                      |
| Store          | Records go to a database. Document text goes to a vector store for retrieval.                                   |
| Answer         | An agent retrieves the relevant passages and records, then answers with citations.                              |
| Evaluate       | Every stage is scored against hand-labelled answers on each code change.                                        |

## API and MCP surface

The browser talks only to your site. Your site talks to Foundry, because Foundry agent endpoints accept Microsoft Entra tokens and not API keys.

Routes on vosk.dev:

| Route                    | Purpose                                                                | Returns                                               |
|--------------------------|------------------------------------------------------------------------|-------------------------------------------------------|
| POST /api/demo/run       | Replay or live-run one sample: sample_id, mode, optional body_override | A stream of events, one per stage                     |
| POST /api/demo/ask       | Ask the agent: session_id, question                                    | A stream of tool events, the answer and its citations |
| GET /api/demo/scoreboard | Latest evaluation results                                              | scoreboard.json                                       |
| GET /api/demo/case/{id}  | One case record                                                        | JSON                                                  |

Behind those routes, the server holds a service principal with the **Foundry Agent Consumer** role and calls the agent's Responses endpoint:

```
https://{account}.services.ai.azure.com/api/projects/{project}/agents/{agent}/endpoint/protocols/openai/responses
```
The endpoint is live as soon as the agent is created. No separate publish step is needed.

For MCP there are two layers, and the showcase can use both:

- **Foundry's own MCP endpoint** on the agent, at .../endpoint/protocols/mcp. It is in preview and uses Entra sign-in, so it suits a client's internal tools. Protocols are switched on through the REST API or SDK, not the portal.

- **A small public MCP server on your site** with two read-only tools, ask_inbox and get_case, that wrap the routes above. Visitors add it to their own MCP client with a demo key you issue on request.

The first shows the Foundry feature. The second is what lets a stranger try it.

## Guardrails and cost controls for public traffic

A public demo that calls paid models needs a hard ceiling on spend and a clear refusal path for misuse.

Spend:

- **Replay first.** Cached results are the default, so most visits cost nothing.

- **Per-visitor limits.** Three live runs and five questions per visitor per day is a reasonable start.

- **Global daily cap.** A counter in your database stops live calls for the day when reached, and the page falls back to replay.

- **Low deployment quota.** Set a small tokens-per-minute limit on each model deployment. It acts as a ceiling even if your own limits fail.

- **Short inputs and outputs.** Questions capped at 300 characters, answers at a fixed maximum output length, no file uploads.

- **Budget alert.** An Azure budget on the resource group that emails you well before the amount you are willing to lose.

- **Bot check.** A challenge before the first live call in a session.

Safety:

- Foundry's default guardrail already blocks the core harm categories and detects user prompt attacks.

- Document attack detection is off by default. Turn it on, because emails are untrusted input.

- The planted bank-detail email also contains a line telling the assistant to approve the change. The correct behaviour is to flag it and ignore the instruction, and the safety evaluation checks exactly that.

- The agent's tools are read-only, and its instructions limit it to the Kestrel dataset.

Privacy:

- Basic agent setup keeps conversations in Microsoft-managed storage for 60 days. Say so beside the chat box and ask visitors not to enter personal data.

- The service principal's secret stays on the server and has no role beyond invoking the agent.

## Build order and open decisions

Build the dataset first, because everything else is tested against it.

- [ ] Generate the dataset with the supplied generator: 30 emails, 17 documents, golden.jsonl and qa.jsonl

- [ ] Create the Foundry resource and project on basic agent setup, deploy the three models, map them as Content Understanding defaults

- [ ] Script triage and document reading over the dataset; save every output to the cache

- [ ] Script reconciliation; load records into Postgres and markdown into a vector store

- [ ] Create the prompt agent with file search and the two record tools

- [ ] Add the evaluation config, the CI workflow and scoreboard.json

- [ ] Build the page and the four server routes with replay, limits and the daily cap

- [ ] Add the public MCP server, the budget alert and the deployment quotas, then launch

Decisions that are yours:

- **Records database.** The Postgres your site already uses, or a separate one for the demo?

- **Model family.** GPT-4.1 as written here, or the GPT-5.2 family?

- **Second model for the scoreboard.** Which one do you want to compare against?

- **Public repo.** Publishing the dataset and evaluation config makes the scoreboard checkable, at the cost of showing your prompts.

- **MCP access.** Keys on request, or open with tight limits?

- **Region.** It must offer Content Understanding and the models you pick.

## Sources

Microsoft Learn pages this design draws on, read on 1 December 2026:

- [Foundry SDKs and endpoints](https://learn.microsoft.com/en-us/azure/foundry/how-to/develop/sdk-overview)

- [Configure and share your agent](https://learn.microsoft.com/azure/foundry/agents/how-to/configure-agent): endpoint protocols and authorization

- [File search tool for agents](https://learn.microsoft.com/azure/foundry/agents/how-to/tools/file-search)

- [Agent Service limits, quotas and regional support](https://learn.microsoft.com/azure/foundry/agents/concepts/limits-quotas-regions): basic and standard setup, 60-day retention

- [Choose the right Foundry Tool for document processing](https://learn.microsoft.com/azure/ai-services/content-understanding/choosing-right-ai-tool)

- [Prebuilt analyzers in Content Understanding](https://learn.microsoft.com/azure/ai-services/content-understanding/concepts/prebuilt-analyzers)

- [Model deployment options for Content Understanding](https://learn.microsoft.com/azure/ai-services/content-understanding/concepts/models-deployments)

- [Pricing for Content Understanding](https://learn.microsoft.com/azure/ai-services/content-understanding/pricing-explainer)

- [Built-in evaluators reference](https://learn.microsoft.com/azure/foundry/concepts/built-in-evaluators)

- [Foundry evaluations extension for azd](https://learn.microsoft.com/azure/developer/azure-developer-cli/extensions/foundry-evaluations-extension)

- [Default guardrail policies](https://learn.microsoft.com/azure/foundry/guardrails/default-safety-policies)

- [Foundry MCP Server available tools](https://learn.microsoft.com/en-us/azure/foundry/mcp/available-tools)
