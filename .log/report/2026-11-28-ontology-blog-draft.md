Review draft, 2026-11-28. Plain markdown; MDX and frontmatter come after review.

Working title: Your AI agent doesn't know what a shipment is

Alternates:
- Ontology in plain words, for people who build Power BI
- Do you need an ontology? Probably not yet

Meta description (143 chars): Ontology is suddenly in every Fabric and AI deck. What it is in plain words, how it differs from a semantic model, and when you can skip it.

---

Wanna ask your data agent something like "Rotterdam is two days late: which customers does that hit, and how much unpaid money sits on those shipments"?

For you that's one question. For the agent it's four tables, a few joins, a stream of sensor readings and a business rule nobody ever wrote down. It'll try anyway. It reads the column names, guesses that `dest_cd` is the port and that an invoice with `status = 'O'` is open, and hands you a number. Nicely formatted, confident, maybe right.

That's why "ontology" is suddenly in every Fabric and AI deck. Agents don't need more tables. They need to know what the tables mean.

## What an ontology is, in plain words

An ontology is your business written down as things, facts about them and links between them.

Take a freight forwarder. The things: customers, orders, shipments, containers, vessels and trucks, ports, carriers, invoices, and temperature sensors in reefer containers. The facts: a port has a current delay, an order for frozen fish has a max temperature, an invoice stays open until it's paid. The links: a customer places an order, a shipment fulfils the order, the shipment sits in a container heading to a port, a sensor in that container reads the temperature every few minutes, an invoice bills the shipment.

Write that down once, in business words, and map each piece to where the data actually lives. Now "Rotterdam is late" has a path: Port > Shipment > Order > Customer for who's hit, Shipment > Invoice for the money, Shipment > Container > Sensor for the cold stuff. The agent walks the path instead of guessing it.

Two more things go in. Rules, like "a cold shipment is at risk when its sensor reads above the order's max temperature for 30 minutes". And synonyms: ops says consignment, finance says shipment, the customer says booking. One thing, one name, three ways to ask for it.

## Isn't that just my Power BI semantic model?

Fair question. A semantic model already has relationships and measures.

A semantic model is built to compute. It's a star schema tuned for a set of reports: facts in the middle, dimensions around, DAX on top. It's great at "revenue by month by region". What it doesn't do is say what a shipment *is*, and it usually covers one area. Sales in one model, ops in another, sensor data in an eventhouse that no model touches.

The ontology sits one level up and points at the model. Revenue stays a DAX measure, owned by the model. The ontology says "this measure is the revenue of a shipment", so an agent can find it and call it instead of writing its own SUM. Same idea as my [metric functions for AI agents](/blog/metric-functions-for-ai-agents): define the logic once, force the agent to use it, don't let it improvise.

So: a star schema stores data so the math is fast, a semantic model does the math right, an ontology says what things are and how they connect across all of it.

## What Fabric IQ gives you today

Microsoft put an ontology item into Fabric IQ. It's in preview, and that matters (more below). What it does right now:

- entity types, properties and relationships, with inheritance (a vessel is a kind of conveyance) and namespaces
- data bindings to a lakehouse, warehouse, SQL database, mirrored database, eventhouse or semantic model, without copying the data; sensor readings bind as a time series from an eventhouse
- generate an ontology from existing semantic models: the structure comes over, and DAX measures arrive as metrics the model still owns
- rules in natural language, linked to the entity types they talk about
- an ontology agent that drafts the ontology from your workspace and answers questions with DAX, SQL, KQL or GQL, and shows you the query it ran
- an optional graph for multi-hop questions like the Rotterdam one
- import and export as RDF/OWL in Turtle, the W3C standard ontology people have used for twenty years
- an MCP server so agents outside Fabric can use it, and since Ignite (Nov 17-20) connectors for ChatGPT and Claude, also in preview

Now the catch. Preview means no production promises and things move: the first ontology experience is already being retired on Jan 31, 2027. Rules are text for agents to read; Fabric doesn't run them against the data, so "at risk" still needs a KQL query or an alert of its own to actually fire. The graph only takes delta tables from a lakehouse or a mirrored database, not entities bound to a semantic model. Import keeps classes, properties, relationships, labels and synonyms and quietly drops the fancier OWL. And the MCP server wants a paid F2 or bigger capacity.

## Where OSI, now Apache Ossie, fits

You'll also hear OSI, the Open Semantic Interchange. Snowflake, Salesforce, dbt Labs and a long list of BI vendors started it in 2025: one open YAML format for semantic models, with datasets, relationships, metrics and context for AI. In 2026 it moved to the Apache Incubator under a new name, Apache Ossie. Microsoft and Google joined in October. Microsoft is building a two-way converter for Power BI models and pushing for DAX as a recognized language in the spec.

Ossie has an ontology layer too: concepts, relationships written as plain sentences ("Shipment heads to destination Port"), constraints as expressions. It's still a development spec, so I treat it as a file format to watch, not something to build a client project on. Also worth knowing: Fabric's ontology imports RDF/OWL today, not Ossie.

Why care at all? Once your definitions live in an open file in git, you don't rebuild your business model every time you add a tool or an agent.

## When you don't need one

Most small and mid teams don't, yet. Skip it if:

- you have one Power BI model, one team and reports people read; the semantic model already does the job
- no agent is asking questions that cross domains; an ontology pays off when one question touches sales, ops and telemetry at once
- the data underneath is a mess; an ontology on top of tables nobody trusts just gives the mess nicer names, so fix the model first
- you need it in production next month; it's preview

## How I'd start

1. Pick one question that crosses at least two data sources and that someone actually asks. For freight: port is late > which customers > how much open money > which cold shipments breach first.
2. List the things in that question and how they link. Paper is fine. Ten entity types max.
3. Write it down as a file: names, one-line descriptions, synonyms, the rule. Turtle or YAML, in git.
4. Point it at the measures you already have. Don't rewrite them.
5. Then try Fabric IQ on a small capacity: import the file, bind the data, ask the agent the question and read the query it ran.
6. Grow it one question at a time.

I put the freight one together as a showcase: the definition files, a plain-words description and a diagram, readable without a Fabric login. [Have a look](/work/slug-tbd).

---

Notes for review (not part of the post):
- The last paragraph assumes the showcase page exists when this goes live; the link is a placeholder.
- "Rotterdam is two days late" is a made-up example question, not a client story. No numbers in the post are claims.
- Facts used, with sources in 2026-11-28-ontology-research.md: Fabric IQ ontology preview and its parts (Learn, Oct-Nov 2026), old experience retires Jan 31, 2027, rules not executed, graph source limits, RDF import scope, MCP needs paid F2+, Ignite 2026 ChatGPT/Claude connectors in preview (Book of News), OSI > Apache Ossie, Microsoft and Google joined Oct 2026 (InfoWorld/CIO, Oct 1).
- "Twenty years": OWL became a W3C recommendation in 2004 (from memory, not re-checked today). Drop the phrase if unsure.
