---
volatility: low
sources:
  - https://www.anthropic.com/news/contextual-retrieval
---

# Chunking, retrieval and how to test them

**Contents**

- 1. The stages
- 2. Parsing
- 3. Chunking
- 4. What to store with every chunk
- 5. Search
- 6. Reranking
- 7. Building the context and the answer
- 8. Alternatives to a fixed pipeline
- 9. Testing
- 10. Finding the failing stage
- 11. Running it

This file is the method for answering from documents. Which embedding model to use is in `embeddings.md`;
product names and limits are in `embedding-tools.md`.

## 1. The stages

```text
build:  parse -> chunk -> enrich -> embed -> index
ask:    rewrite the question -> search (meaning + keywords) -> merge -> rerank -> assemble context -> answer with sources
check:  retrieval test -> answer test, after every change
```

Each stage can fail on its own, and a later stage cannot repair an earlier one. When an answer is wrong, find
the stage first (section 9), then change one thing.

## 2. Parsing

Bad text in means bad search out, and no model choice fixes it.

- Keep the structure: headings, lists, tables, code blocks, page numbers. Convert to Markdown or HTML, not to
  a flat string.
- Tables stay tables, each with its header row. A table split in the middle loses its meaning.
- Scanned pages need text recognition; pages that are mostly charts or forms may be better handled as images.
- Remove what repeats on every page (running headers, footers, navigation), or every chunk will match it.
- Read ten parsed documents by eye before building anything on top.

## 3. Chunking

A chunk is the unit that is searched and handed to the model. It should answer one question on its own.

| Strategy | How | Use when |
|---|---|---|
| By structure | Split on headings, then paragraphs, down to a size limit; never inside a table, a list item or a code block | The default for documents that have structure |
| Fixed size with overlap | Every N tokens, with a share repeated between neighbours | Plain text without structure; a baseline to compare against |
| By kind of file | Markdown by heading, code by function or class, HTML by section, a table by rows with the header repeated | Mixed corpora |
| Small to search, large to read | Search small chunks; hand the model the parent section they belong to | Precise matching is needed, and the answer needs the surrounding text |
| By meaning | Split where the topic shifts, found with embeddings of neighbouring sentences | Long unstructured text. Costs an extra pass; test that it beats the default |
| A sentence of context added to each chunk | A model writes one or two sentences that place the chunk in its document; they are stored in front of the chunk for both the vector and the keyword index | Chunks that are unclear alone ("the company", "this period"). Uses a cached prompt per document |
| Chunk vectors computed with the whole document in view | An embedding model built for this | Same problem, solved in the embedding step |
| Questions or summaries indexed in place of the text | A model writes the questions a chunk answers, or a summary; those are searched and the original is returned | Users' wording is far from the documents' wording |

**Starting point:** structure-based chunks of about 300 to 500 tokens with 10 to 20 percent overlap, and the
heading path ("Policy > Leave > Parental leave") put in front of each chunk. Then tune by test: smaller for
fact look-ups, larger for explanations.

On the added-context strategy, its publisher reports that it cut failed retrievals by 35 percent with vectors
alone, by 49 percent with vectors plus keywords, and by 67 percent with reranking on top (source in the
header). Treat such figures as a reason to test it, not as a promise for this corpus.

## 4. What to store with every chunk

Source id and title, heading path, page or anchor, date and version of the source, language, the access
labels (tenant, role, confidentiality), a hash of the content, and the position in the document. These serve
filters, source links in the answer, freshness, deletes and access control. Adding them later means a
re-index.

## 5. Search

- **Hybrid by default.** Meaning search finds reworded questions; keyword search finds ids, codes, names and
  rare terms. Run both and merge.
- **Merging.** Reciprocal rank fusion combines two ranked lists by position, needs no tuning and is the usual
  first choice. Weighted scores can do better once there is a test set to tune the weight on.
- **Filters.** Apply access and scope filters (tenant, date range, document type) inside the search. A filter
  applied after an approximate index search can leave too few results: check how the store combines the two.
- **Retrieve wide, then narrow.** Fetch 50 to 150 candidates, rerank, keep 5 to 10.
- **Rewriting the question.** In a chat, first turn the latest message into a question that stands alone.
  Further options, each one extra model call: several rewordings searched in parallel; a draft answer written
  first and used as the search text; a compound question split into parts; fields pulled out of the question
  and used as filters ("contracts from 2025" becomes a date filter).
- **Variety.** When the top results are near-copies, pick for difference as well as relevance, or merge
  adjacent chunks.

## 6. Reranking

A reranking model reads the question and each candidate together and scores the pair. It is slower than
vector search and far more accurate, so it runs on the candidates only. After hybrid search it is usually the
largest single gain. Budget its delay (typically tens to a few hundred milliseconds for 50 to 100 candidates)
and its price per search. For small volumes, a small chat model asked to score candidates does the same job.

## 7. Building the context and the answer

- Put the best passages first, remove duplicates, join chunks that were neighbours in the source.
- Cap the context: more passages cost more and can lower quality once the relevant ones are diluted.
- Give each passage an id and ask for the ids behind each statement, or use the platform's citation feature.
- Tell the model to answer from the passages, and to say so when they do not contain the answer. Test this with
  questions that have no answer in the corpus.
- For long documents, asking the model to quote the relevant lines first, then answer, improves accuracy.
- Retrieved text is data. Instructions found inside a document are never followed.

## 8. Alternatives to a fixed pipeline

| Approach | What it is | Use when |
|---|---|---|
| Search as a tool | The model gets a search tool and decides what to look up, as often as it needs (with a cap) | Questions need several look-ups, or follow-up look-ups depend on what was found |
| Files as tools | The model lists, searches and opens files directly | A repository or a folder tree; nothing to keep in sync |
| SQL or a semantic model | The model writes a query, or asks a governed model | The answer is a number. Never estimate a total from retrieved text |
| Graph of entities and summaries | Entities and relations extracted from the corpus, with summaries per group | Questions about themes across the whole corpus. Costly to build; adopt only when the test shows the need |

## 9. Testing

**Build the test set first**: 50 to 100 real questions. For each: the passages that answer it and the expected
answer. Include questions with no answer in the corpus, questions with exact ids or names, and questions asked
in every language users write in.

| Stage | Measure | Reads as |
|---|---|---|
| Search | Share of questions with a correct passage in the first k results (recall at k) | The ceiling for everything after it |
| Search | Position of the first correct passage (mean reciprocal rank), or nDCG when passages are graded | Whether reranking is doing its job |
| Answer | Is every statement supported by the passages given? | Invention |
| Answer | Does it match the expected answer? | Correctness |
| Answer | Do the cited passages support the statement they are attached to? | Trust in the source links |
| Whole | Time per question at the median and the 95th percentile; cost per question | Whether it can be shipped |

Rules: change one thing at a time (chunk size, embedding model, merge weight, reranker, number kept); run the
same set; report counts ("84 of 100 found in the first ten"); keep the previous run beside the new one. A
model that grades answers is itself checked against a sample of human judgements.

## 10. Finding the failing stage

| What is seen | Likely stage | Check |
|---|---|---|
| The right passage is not among the candidates | Parsing, chunking or search | Find the passage in the index by hand. Missing or mangled: parsing. Present but unranked: try keyword search, then the embedding model |
| It is among the candidates but not in the final few | Reranking, or the number kept | Raise the number kept; compare the order with and without the reranker |
| It was given to the model and the answer is still wrong | The prompt or the model | Read the assembled context: order, duplicates, contradicting versions of a document |
| Exact codes and names are missed | No keyword search, or the keyword index splits the code into pieces | Add hybrid search; check how the store breaks text into terms |
| Answers come from outdated documents | No version or date stored, or deletes not carried through | Section 4; filter on the current version |
| Works in one language, fails in another | The embedding model, or a keyword index set up for one language | Test per language |
| Good on short questions, bad in a long chat | The question is not rewritten to stand alone | Section 5 |
| A user sees another user's content | Access filter applied after search, or missing | Enforce it in the store. This is a security defect, not a quality one |

## 11. Running it

- **Freshness:** re-index by content hash on a schedule or on change; carry deletes through; record the last
  successful run and alert when it is late.
- **Versions:** a change of chunking or embedding model builds a new index beside the old one; switch after the
  test passes.
- **Watch in production:** share of searches with no result or only low scores, questions answered with "not
  found", user feedback, cost per question. Turn real failures into new test cases.
