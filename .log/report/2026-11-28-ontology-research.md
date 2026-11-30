# Fabric IQ ontology, Apache Ossie (ex-OSI), RDF/OWL: research + showcase proposal

2026-11-28. For the owner. Sources at the end; **[unconfirmed]** marks anything I could not check against a primary source.
Sample files: `.log/report/2026-11-28-ontology-sample/` (`freight.ontology.yaml`, `freight.ttl`). Blog draft:
`.log/report/2026-11-28-ontology-blog-draft.md`.

## 0. "Apachie Ossie": you were right

It is **Apache Ossie (incubating)**, which **is** OSI (Open Semantic Interchange) under its new Apache name. The repo README
says so: "Apache Ossie was formerly known as Open Semantic Interchange (OSI)".

- Started Sep 23, 2025 by Snowflake with Salesforce/Tableau, dbt Labs, ThoughtSpot, Sigma, Omni, Cube, AtScale (Jan 2026),
  Alation, Atlan, RelationalAI and others; later Qlik, Domo, Collibra, Starburst, Denodo, DataHub, JPMC in the working group.
- v0.1 spec published Jan 27, 2026, Apache-2.0 (old repo `github.com/open-semantic-interchange/OSI`).
- Entered the Apache Incubator as Apache Ossie mid-2026 (ossie.apache.org update dated Jul 10, 2026; InfoWorld says
  accepted in June). Repo now **`github.com/apache/ossie`**; converters in **`github.com/apache/ossie-converters`** (29 of
  them, incl. `microsoft`, `snowflake`, `dbt`, `tableau`, `palantir`, `linkml`, `relationalai`).
- **Version:** no tagged release on GitHub. InfoWorld (Oct 1, 2026) calls **0.2** "a development draft"; `main` today
  validates `version: 0.3.0.dev0` (schema `const`). So: 0.1 released, 0.2/0.3 in development.
- **Microsoft is in** (with Google), announced ~Oct 1, 2026: a **two-way Power BI converter** (`ossie-converters/microsoft`:
  reads/writes `model.bim`, TMDL, PBIP; targets 0.3.0.dev0; RLS, hierarchies, calc groups, KPIs etc. ride along as vendor
  metadata only; SQL > DAX only for single-aggregate metrics, anything else becomes an annotated `BLANK()`), **DAX as a
  recognised expression language**, and "more support for ontologies". At Ignite 2026 Fabric **semantic views (preview)**
  were described as Ossie-format YAML **[unconfirmed: third-party recaps (Zure, Tabular Editor), no Learn page found]**.
- Spec layers: model definition (datasets, fields, relationships, metrics, `ai_context`), relational query interface
  (draft), wide-table query interface (draft), **ontology** (`ontology/ontology.md`, `ontology.json`, `mapping.json`).
- **Can Fabric IQ ontology import/export Ossie? No, not today.** Fabric imports `.ttl` / `.rdf` / `.owl` and exports
  Turtle or RDF/XML only (Learn, 2026-11-09). Ossie's ontology layer has `iri` + `prefixes` + free `annotations` to
  round-trip RDF/OWL (its FOAF import example), but I found **no Ossie > RDF converter** and nothing from Microsoft on
  Ossie in the ontology item. Our sample bridges the two by giving every Ossie concept the same IRI as the Turtle file.

## 1. Ontology vs semantic model vs star schema

| | Star schema | Power BI semantic model | Ontology |
|---|---|---|---|
| Answers | how data is stored for fast aggregation | how to compute numbers right (DAX, relationships, RLS) | what things are, how they link, which rules apply, across all sources |
| Scope | one subject area | usually one report family | the business: many models, lakehouses, telemetry |
| Unit | fact + dimension tables | tables + measures | entity types, properties, relationships, rules, synonyms |
| Consumer | SQL, models | reports, Copilot | agents, apps, graph, and people reading it |

Fabric's own framing: ontology "aligns with familiar semantic-model constructs while extending them"; measures stay
owned by the source model and show up as **metrics**. Tabular Editor's recap: "An ontology does not replace a semantic
model."

## 2. Fabric IQ ontology: status and parts (as of 2026-11-28)

All **preview**. Learn pages dated 2026-10-16 (overview) and 2026-11-09 (how-tos).

- **New experience is the default**; the **old experience retires Jan 31, 2027** (copy-to-new flow; rules and Activator
  alerts must be rebuilt by hand).
- **Entity types, properties, relationships**, plus keyless entity types, **namespaces**, **inheritance** (single parent),
  shared properties. Entity key must be string or integer.
- **Data bindings** (no copy): eventhouse, KQL database, lakehouse, mirrored DB, semantic model (needs Read + Build),
  SQL database, warehouse; shortcuts/views. **Time-series bindings** for telemetry (timestamp column). New source rows
  need a manual refresh.
- **Generate from semantic models**: tables, relationships, calculated columns and **DAX measures > metrics**
  (model keeps the DAX).
- **Rules**: natural-language text with linked entity types/properties/relationships + metadata. **Fabric does not run
  them** ("Ontology doesn't run the rule against data or execute actions"); no Activator integration in the new experience.
  Agents read them via MCP `list_ontology_rules`.
- **Ontology agent** (Copilot): Plan / Act modes; discovers workspace sources, drafts the ontology, validates, applies;
  answers questions with **DAX / SQL / KQL / GQL** and shows the query (1,000 rows; DAX 200). Follows Copilot regional
  rules. Each conversation lives in the browser tab, max 24 h.
- **Graph (optional, preview)**: materialise selected entities/relationships into Graph in Fabric (GQL, preview).
  Only **lakehouse / mirrored-DB delta tables**; entities bound to a semantic model or with several backing tables are not
  eligible. Built for multi-hop / path questions.
- **Import/export**: RDF/RDFS/OWL/SKOS subset (section 4). **Version history** (manual checkpoints). **REST item
  definition** (JSON parts: `definition.json`, `EntityTypes/{id}/definition.json`, relationship types, `DataBindings/`)
  for CI/CD **[folder layout from a third-party skill page; the Get Definition API itself is on Learn]**.
- **MCP** (`mcp_FabricIQOntology`, Agent 365 endpoint): tools `list_ontology_entity_types`, `search_ontology` (+
  `list_ontology_rules` per the rules page). Needs **paid F2+ (or P1+)**, the ontology tenant setting, and an M365 Copilot
  licence for Agent 365 governance. Works from VS Code agent mode and Copilot Studio.
- **Ignite 2026 (Book of News)**: "New Fabric IQ connectors for ChatGPT and Claude, in preview"; "Fabric IQ ontologies in
  GitHub Copilot, in preview". The Claude route today is a custom MCP connector with your own Entra app registration
  (`github.com/microsoft/fabriciq-thirdparty-plugins`); reports say it exposes semantic models first
  **[unconfirmed whether the ontology itself is reachable through those connectors]**. Foundry IQ can use a Fabric ontology
  as a knowledge source (preview, Jun 2026).
- **Licensing for a trial run**: the ontology item needs a Fabric-enabled capacity + 2 tenant settings. MCP needs paid F2+.
  Data agents / Copilot on trial capacities: forum consensus is "not supported" **[unconfirmed for the ontology item and
  ontology agent on a trial; plan on a pay-as-you-go F2 you pause after the screenshots]**.
- **Microsoft sample**: "Lakeshore Retail" (ice-cream retailer, stores, products, shipments, refrigeration telemetry in an
  eventhouse, a `SalesReport.pbix`), `fabric-samples/docs-samples/iq/ontology/new-experience`: 7 CSVs + the pbix, **no
  .ttl** in the folder. Its rule example is literally a cold-chain one ("above max storage temperature for more than 20
  minutes"), so our freight domain sits right next to Microsoft's own story.

## 3. Apache Ossie: what a file looks like

Root keys (ontology layer, 0.3.0.dev0): `version`, `name`, `description`, `ai_context` (instructions / synonyms /
examples), `requires`, `ontology` (list of concepts), `prefixes`, `annotations`. A concept: `concept`, `type`
(`EntityType` | `ValueType`), `extends`, `identify_by`, `derived_by`, `requires`, `relationships`, `iri`. A relationship:
`name`, `roles`, `multiplicity` (`ManyToOne` | `OneToOne`), **`verbalizes`** (required: the sentence form, e.g.
`'{Shipment} heads to destination- {Port}'`), `derived_by`, `requires`. Bindings to data are a **separate mapping
document** (`ontology_ref` + `semantic_model_ref` + `concept_mappings`) over an Ossie semantic model.
The `verbalizes` sentences are the best thing in it for a showcase: the file reads as plain English.

## 4. RDF / OWL (confirmed on Learn, 2026-11-09)

Fabric imports `.ttl`, `.rdf`, `.owl` **into an empty ontology only**: `owl:Class` > entity type,
`owl:DatatypeProperty` with a resolvable `rdfs:domain` > property, `owl:ObjectProperty` with domain + range > relationship,
`rdfs:label` > display name (default language only), `rdfs:comment` > description, `skos:altLabel` > synonym, single
`rdfs:subClassOf` > base type (extra parents dropped), `xsd:anyURI` > string. OWL restrictions, transitivity/symmetry etc.
are **silently ignored** ("Preserved" does not mean lossless). Import summary (Preserved / Fixed automatically / Not
supported) can't be reopened: screenshot it then. Export: Turtle or RDF/XML, no bindings, rules or metrics in it.

## 5. Showing it without a live Fabric capacity

| Piece | Needs Fabric? | How on the site |
|---|---|---|
| Definition file, Turtle (`freight.ttl`) | no | code view + download link |
| Definition file, Ossie YAML (`freight.ontology.yaml`) | no | code view + download link |
| Plain-words description (entities, links, rules, synonyms) | no | page text |
| Diagram | no | static SVG drawn from the files (Mermaid source below) |
| "The ontology in sentences": every relationship's `verbalizes` line | no | generated list from the YAML at build time |
| The multi-hop question answered | no, if pre-computed | optional: a static worked answer on synthetic rows (see open questions) |
| Import summary, canvas, bindings, rule, agent answer, graph path | **yes** | screenshots, taken once |

## 6. Showcase proposal: freight forwarding / cold chain ontology

**Working title:** "Freight cold-chain ontology". **Data label:** "Synthetic definition, no client data" (the
freight sales report is a client's anonymised report; keep this one clearly separate).

**The question it is built for:** *Port NLRTM is delayed 2 days. Which customers are affected, how much open revenue sits
on their shipments, and which cold shipments breach their temperature limit first?*
Path: Port < Shipment.destination > Order > Customer; Shipment < Invoice (open) for revenue; Shipment > Container <
TemperatureSensor (time series) vs Order.max temperature for the breach order.

**Entity types (11):** Customer, Order, Shipment, Container, Conveyance (base) with Vessel and Truck, Port, Carrier,
Invoice, TemperatureSensor. Relationships: Order placedBy Customer; Shipment fulfils Order, loadedIn Container, movesOn
Conveyance, originPort / destinationPort Port; Conveyance operatedBy Carrier; Invoice billedTo Customer, billsShipment
Shipment; TemperatureSensor installedIn Container.

**Bindings (in Fabric):** Customer, Order, Shipment, Container, Vessel, Truck, Port, Carrier, Invoice > **lakehouse**
delta tables (graph-eligible); TemperatureSensor readings > **eventhouse** time series; **Open revenue** and **Revenue** >
DAX measures in a small **semantic model** over the invoices, carried in as metrics. (Note: if Invoice is bound to the
semantic model instead of the lakehouse, it drops out of the graph. Bind the entity to the lakehouse, take only the
measures from the model.)

**Rules (natural language, in Fabric):** "Cold-chain at risk: a cold shipment is at risk when a sensor in its container
reads above the order's max temperature (default 8 °C) for 30 minutes or longer." and "Port delay impact". Say on the page
that Fabric stores these for agents and does not execute them; the alert itself would be a KQL query / Activator.

```mermaid
flowchart LR
  Customer -- placedBy --- Order
  Shipment -- fulfils --> Order
  Shipment -- loadedIn --> Container
  Shipment -- movesOn --> Conveyance
  Vessel -. is a .-> Conveyance
  Truck -. is a .-> Conveyance
  Conveyance -- operatedBy --> Carrier
  Shipment -- originPort --> Port
  Shipment -- destinationPort --> Port
  Invoice -- billsShipment --> Shipment
  Invoice -- billedTo --> Customer
  TemperatureSensor -- installedIn --> Container
```

**What the page holds** (fits the showcase grid: About left, "Try it yourself" right):
1. About: three bullets (what it models, the question, the tech: Fabric IQ ontology + RDF/OWL + Apache Ossie).
2. The diagram (SVG, colour by source: lakehouse / eventhouse / semantic model).
3. Plain-words description: entity list with one line each, the two rules, the synonyms.
4. Two files, viewable and downloadable: `freight.ttl` (imports into Fabric) and `freight.ontology.yaml` (Ossie).
5. "In sentences": the `verbalizes` lines ("Shipment heads to destination Port", "Invoice bills Shipment", ...).
6. Screenshots (when taken) in the popup, like a report.
7. Try it yourself: "Create an empty ontology in Fabric > Import ontology > pick freight.ttl" + the question to ask the agent.

**Screenshots to take (one F2 session, then pause the capacity):**
1. Workspace: lakehouse + eventhouse + semantic model + ontology items side by side.
2. Import summary right after importing `freight.ttl` (Preserved / Fixed / Not supported counts). It can't be reopened.
3. Ontology canvas with all 11 entity types and relationships.
4. Shipment > Configure: properties bound to the lakehouse table.
5. TemperatureSensor: time-series binding to the eventhouse table.
6. Metrics: Open revenue coming from the semantic model's DAX measure.
7. Rule "Cold-chain at risk" with its linked entity types.
8. Ontology agent (Plan mode) answering the port question, with the query it ran expanded.
9. Graph: path query Port > Shipment > Order > Customer.
10. Optional: Export dialog (Turtle) to show the round trip.
To get there you'd also need synthetic rows (a few hundred shipments, a few days of sensor readings) as CSVs.

**Works without Fabric:** items 1-5 and 7 of the page. **Needs Fabric once:** the screenshots.

**Site fit (needs your call):** `/work` entries are `power-bi | superset | cube | js | automation`, each with one button
that opens a popup. An ontology has no report. Options: a new `ontology` platform whose button opens the files + diagram in
the popup, or a blog-post-style case study.

## 7. The sample files: sure vs guessed

`freight.ontology.yaml` validates with **0 errors** against `apache/ossie` `ontology/ontology.json` (fetched today; the
`flights` example validates as a control). `freight.ttl` parses (rdflib, 203 triples: 11 classes, 23 datatype properties,
10 object properties); every property has exactly one domain in the file, every object property one range, and every
`iri` in the YAML exists in the Turtle.

Sure: Ossie key names and structure (schema-validated); the Turtle syntax; that Fabric maps the constructs used
(`owl:Class`, datatype/object properties with domain/range, `rdfs:label`, `rdfs:comment`, `skos:altLabel`, single
`subClassOf`).
Guessed / not tested:
- The `derived_by` expression for `open_revenue` (`SUM[... WHERE Invoice.shipment(Shipment) AND Invoice.open ...]`) is
  modelled on the flights example; the schema only checks it is a string, Ossie's expression parser was not run.
- The `annotations.business_rules` block and `ai_context` contents are my convention (annotations are free-form).
- Fabric's handling of `xsd:double` / `xsd:dateTime` / `xsd:boolean` (Learn lists only the `xsd:anyURI` case), and of
  Fabric naming rules (I kept labels without spaces to be safe). The file has **not** been imported into Fabric.
- Whether Fabric needs `rdfs:label` on properties to name them (they all have one).
- Namespace `https://vosk.dev/ns/freight#` doesn't resolve; that's fine for RDF, but say so on the page if asked.

## 8. Open questions for you

1. Run a pay-as-you-go F2 for an hour or two for the screenshots? (MCP and agent parts need paid F2+; trial is doubtful.)
2. Page format: new `ontology` showcase type on `/work`, or a case-study blog post?
3. Static "worked answer" to the port question on synthetic rows, or files + screenshots only?
4. Show the Ossie YAML at all, given it is a 0.3 dev spec and Fabric can't import it? (I'd show it, labelled "open format,
   in development".)
5. Namespace on your domain (`vosk.dev/ns/freight`) OK, or `example.org`?

## Sources

- What is ontology (preview), Learn, 2026-10-16: https://learn.microsoft.com/en-us/fabric/iq/ontology/overview
- Import and export ontologies, Learn, 2026-11-09: https://learn.microsoft.com/en-us/fabric/iq/ontology/how-to-import-export
- Bind data, Learn, 2026-11-09: https://learn.microsoft.com/en-us/fabric/iq/ontology/how-to-bind-data
- Business rules, Learn, 2026-11-09: https://learn.microsoft.com/en-us/fabric/iq/ontology/how-to-use-rules
- Ontology agent, Learn, 2026-11-09: https://learn.microsoft.com/en-us/fabric/iq/ontology/how-to-use-ontology-agent
- Materialize an ontology graph, Learn, 2026-11-09: https://learn.microsoft.com/en-us/fabric/iq/ontology/how-to-use-ontology-graph
- Tutorial part 0 (Lakeshore Retail), Learn: https://learn.microsoft.com/en-us/fabric/iq/ontology/tutorial-0-introduction
- Sample data: https://github.com/microsoft/fabric-samples/tree/main/docs-samples/iq/ontology/new-experience
- Fabric IQ Ontology MCP (preview), Learn: https://learn.microsoft.com/en-us/microsoft-copilot-studio/mcp-fabric-iq-ontology
- Get Ontology Definition REST API: https://learn.microsoft.com/en-us/rest/api/fabric/ontology/items/get-ontology-definition
- Graph in Fabric overview (GQL preview): https://learn.microsoft.com/en-us/fabric/graph/overview
- Ignite 2026 Book of News: https://news.microsoft.com/events/ignite/2026/book-of-news/
- Fabric IQ third-party plugins (Claude/ChatGPT setup): https://github.com/microsoft/fabriciq-thirdparty-plugins
- Zure, Fabric IQ at Ignite 2026: https://zure.com/blog/fabric-iq-ignite-2026
- Apache Ossie repo: https://github.com/apache/ossie ; ontology spec: https://github.com/apache/ossie/blob/main/ontology/ontology.md ; flights example: https://github.com/apache/ossie/blob/main/examples/flights.ontology.yaml
- Ossie converters (incl. Microsoft README): https://github.com/apache/ossie-converters
- Ossie updates timeline: https://ossie.apache.org/updates/
- OSI v0.1 live, Snowflake: https://www.snowflake.com/en/blog/open-semantic-interchanges-specs-finalized/
- Microsoft + Google back Apache Ossie, InfoWorld, 2026-10-01: https://www.infoworld.com/article/4229785/ (same text on CIO.com)
- Techzine, 2026-10-02: https://www.techzine.eu/news/data-management/144719/microsoft-and-google-to-contribute-to-the-apache-ossie-project/
- Snowflake on Microsoft support (not fetched, 403): https://www.snowflake.com/en/blog/engineering/apache-ossie-microsoft-ecosystem-support/
- Tabular Editor, FabCon Barcelona 2026 recap, 2026-10-06: https://tabulareditor.com/blog/fabcon-barcelona-2026-recap
- Trial / F2 for data agents (forum, not official): https://community.fabric.microsoft.com/t5/Service/Fabric-data-agent-issue/m-p/4660101
