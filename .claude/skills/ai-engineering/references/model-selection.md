---
volatility: low
---

# Choosing a model for a task

**Contents**

- 1. Before choosing: describe the task
- 2. First ask whether a model is needed
- 3. Task to model class
- 4. Hard limits to check for every candidate
- 5. Count cost per completed task
- 6. Levers to pull before changing the model
- 7. More than one model
- 8. Hosted model or open weights
- 9. Fine-tuning comes last
- 10. The selection procedure
- 11. Keep model names behind roles
- 12. When to choose again

This file is the method. It names no model: model ids, prices and limits change every few months and live in
`model-catalog.md`, which carries a check date. Use this file to decide **which class of model** a task needs
and how to prove the choice; use the catalog to turn the class into a model id on the day.

## 1. Before choosing: describe the task

Write these down first. Most wrong choices come from skipping one of them.

| Question | Why it decides the model |
|---|---|
| What is one unit of work, and what does a correct result look like? | Without a check there is no way to compare two models |
| Who waits for the answer, and for how long? | Sets the latency budget; "nobody" opens the batch route at about half price |
| How many units per day, now and at peak? | Decides whether price per unit or quality per unit dominates |
| How long is the input, and how long the output? | Context window, output cap, and where the cost sits (input or output) |
| What does it read: text, PDFs, images, tables, audio? | Rules out models without that input type |
| Does code read the answer? | Needs structured output with a schema, and a model that supports it |
| Does it call tools, and for how many steps? | Long tool loops need a stronger model than a single call does |
| Which data rules apply (region, retention, client contract)? | Cuts the list of platforms before any quality question is asked |
| What does a wrong answer cost, and can it be caught? | Checkable work tolerates a smaller model; uncheckable work does not |

## 2. First ask whether a model is needed

In order, stop at the first that does the job:

1. A rule, a regular expression, a SQL query or a lookup table.
2. A classical classifier, or nearest-neighbour search over embeddings, when there are labelled examples.
3. One model call with a clear prompt and a schema for the output.
4. A fixed workflow of several calls, where code decides the order.
5. An agent that chooses its own tool calls. Use it only when the steps cannot be listed in advance, the
   result is worth the extra cost and delay, and a mistake can be caught (tests, review, rollback).

## 3. Task to model class

"Small", "middle" and "top" are the three price and capability tiers every major vendor sells. The catalog maps
them to ids.

| Task | Start with | Notes |
|---|---|---|
| Classification, routing, tagging, language detection, short field extraction, at volume | Small | Structured output; batch when nobody waits; check a sample against labels |
| Summaries, rewriting, translation, tone changes, answers from supplied context | Middle | Step down to small when the eval holds |
| Answering from retrieved documents | Middle | Quality is capped by retrieval. Fix retrieval before paying for a bigger model |
| Extraction from long or messy documents (contracts, invoices, reports) | Middle, top for the hard tail | Run cheap, re-run only the failures on the stronger model |
| Analysis across many documents, planning, ambiguous or underspecified requests | Top | The place where reasoning depth pays |
| Coding agents and other long tool loops | Top, or middle at higher reasoning effort | Reasoning effort matters more here than anywhere else |
| Worker or sub-agent that reads and reports back | Small or middle | The coordinator keeps the stronger model |
| Model that grades another model's output | As strong as the model it grades, or stronger | Calibrate against human labels on a sample before trusting it |
| Documents with charts, scans, screenshots | A model with image input | Check page and image limits; downscale to what the task needs |
| Chat where a person watches the text appear | Small or middle, streamed, low reasoning effort | Time to first word matters more than total time |
| Bulk enrichment or backfill | The cheapest model that passes the eval, through the batch interface | Add prompt caching for the shared instructions |
| Semantic search, clustering, deduplication | An embedding model, not a chat model | See `embeddings.md` |
| Putting search results in order | A reranking model | See `chunking-and-retrieval.md` |

## 4. Hard limits to check for every candidate

Read these from the vendor's page or the model list interface, not from memory:

- context window and maximum output;
- input types (image, PDF, audio) and their size limits;
- support for tools, structured output with a schema, prompt caching and batch;
- request settings the model rejects. Newer models of several vendors refuse sampling settings such as
  temperature, a forced tool choice or a prefilled answer. A workflow node or a framework that always sends
  one of them fails with a 400 error, so check what the node sends before choosing the model for it;
- price for input, output, cached input and batch;
- rate limits for the account tier, and whether a faster or priority mode exists;
- where it is hosted and which retention terms apply on that platform;
- the announced retirement date of the model version.

## 5. Count cost per completed task

The price per million tokens does not rank models. The bill does.

`cost per task = (input tokens x input price + output tokens x output price) x calls per task x (1 + retry rate)`

- Include reasoning tokens: they are billed as output.
- A cheaper model that needs more steps, more retries or a human correction can cost more per finished task.
- Compare on the hardest tenth of the cases. On the easy ones every model passes and the cheapest looks best;
  the difficult ones decide both quality and spend.
- Measure on real requests from this project. Published benchmarks give a shortlist, never the answer.

## 6. Levers to pull before changing the model

In this order. The first four do not lower quality.

1. **Prompt caching** for instructions, tool lists and documents that repeat between calls.
2. **Less input**: send the section, not the document; load reference text on demand through a tool.
3. **Less output**: say what shape and length the answer has; set an output cap as a safety net.
4. **Batch** for work nobody waits for.
5. **Reasoning effort** (where the model has such a setting): lower it one step at a time against the eval.
   A stronger model at low effort often beats a weaker model at high effort for similar money.
6. **The model itself**: first check whether a newer model exists in the same tier, then step down one tier
   and repeat step 5 from that model's default.

## 7. More than one model

Use two models only in shapes that have a measured reason. Each adds a hand-over, and prompt caches are per
model.

| Pattern | Works when | Fails when |
|---|---|---|
| **Router**: a small model or a rule sends each request to a model by difficulty | Difficulty is visible from the request (type, length, customer tier) | The router has to guess difficulty: its mistakes land on the hard cases |
| **Cheap first, strong on failure** | A checker exists (tests, schema validation, a rule) | There is no failure signal, or doubled waiting time on failures is not acceptable |
| **Coordinator and workers**: a strong model plans, cheaper ones read and extract in parallel | Many independent pieces, too much for one context | The work is one dependent chain, or fits one context |
| **Adviser**: a cheaper model runs the loop and consults a stronger one on hard decisions | The gap between the two is wide and the cheaper one really does consult | Nothing cheap tells it when to ask |
| **Fallback** to another model or platform on an outage or a refusal | Availability matters more than identical answers | The second model was never run through the eval |

Switch models between conversations, not in the middle of one.

## 8. Hosted model or open weights

Hosted is the default. Choose open weights only for a named reason:

- data may not leave the organisation's own machines or region, and no hosted platform satisfies that;
- a narrow, stable task at very high and steady volume, where a small fine-tuned model is enough;
- the work must run offline or at the edge.

Count the full cost: hardware or rented GPUs, someone to run and patch the serving stack, and the same eval
work as for a hosted model. A small open model for embeddings or reranking is a much easier case than a chat
model, and often the right first step.

## 9. Fine-tuning comes last

Try, in order: a clearer prompt, a few worked examples in the prompt, retrieval of the right context, a
stronger model. Fine-tune only when the task is narrow and stable, there are hundreds to thousands of checked
examples, and the aim is lower cost or delay at the same quality. A fine-tuned model has to be re-made when its
base model is retired.

## 10. The selection procedure

1. **Freeze an eval set**: 20 to 30 real cases for a first decision, about 50 for a production switch. Include
   the hard ones and at least one that failed before. Each case has an input and a way to judge the output:
   an expected answer, a rule, or a short rubric.
2. **Start high.** Run the strongest sensible candidate first. If it fails, the problem is the prompt, the
   context or the task, and no model choice fixes that.
3. **Step down** through the levers in section 6, one change at a time, the same cases every time.
4. **Record per candidate**: pass count, cost per task, time per task, and which cases flipped.
5. **Choose** the cheapest candidate that passes the bar the user set. When two are close, repeat the runs:
   a difference of one or two cases is noise.
6. **Write the decision down**: the role, the model id, the settings, the eval numbers and the date.

Every paid run needs the spend to be approved first. State the expected number of runs and their cost once,
get the budget, then work inside it.

## 11. Keep model names behind roles

Code and workflows refer to a role (`triage`, `reader`, `writer`, `judge`); a config file maps each role to a
model id and its settings. Then a model can be replaced without a code change, and the eval can be run per
role. Pin the exact id the vendor documents. An alias such as "latest" changes under you without a deploy.

## 12. When to choose again

A new model generation in the tier; a price change; a retirement notice; a prompt or tool change large enough
to shift the eval; a change in volume or in who waits; a new data rule. Run the same eval set, and keep the
previous numbers beside the new ones.
