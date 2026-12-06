---
volatility: low
---

# Embeddings: when, which model, how to run them

**Contents**

- 1. What an embedding does
- 2. Is a vector index needed at all?
- 3. Choosing an embedding model
- 4. Rules for running embeddings
- 5. Size, memory and compression
- 6. Beyond one vector per chunk
- 7. Training your own
- 8. Other uses
- 9. Security and privacy

This file is the method. Model names, sizes and prices are in `embedding-tools.md`, which carries a check
date. Chunking and search are in `chunking-and-retrieval.md`.

## 1. What an embedding does

An embedding model turns a piece of text (or an image) into a list of numbers. Texts with similar meaning get
lists that lie close together, so "close" can be computed. That gives:

| Good for | Not for |
|---|---|
| Search by meaning, across wording and across languages | Exact match on an id, a code, a part number, a surname: use keyword search or SQL |
| Finding near-duplicates and grouping similar records | Questions that count or sum ("how many orders in March"): use SQL or a semantic model |
| Classification with few labelled examples | Rules that must hold every time: use a filter, not similarity |
| Recommending similar items, routing a request to the nearest topic | Comparing numbers, dates or amounts |

## 2. Is a vector index needed at all?

1. The whole corpus fits comfortably in the model's context (a handbook, a contract, a small knowledge base):
   put it in the prompt and cache it. No index, nothing to keep in sync.
2. The data is tables: query it with SQL or through a semantic model. Do not embed rows of numbers.
3. The corpus is a code repository or a file tree an agent can open: file search and read tools often beat an
   index, and are never stale.
4. Otherwise build retrieval, and make it hybrid from the start (meaning plus keywords).

## 3. Choosing an embedding model

Work through these in order. The first that rules a model out ends its candidacy.

1. **Languages.** Which languages are the documents in, and which do users ask in? If they differ, the model
   must be multilingual and good across languages, not only within one.
2. **Kind of content.** General prose, code, legal or financial text, short product titles. Several vendors
   sell models trained for one of these.
3. **Input length.** The model's maximum input must exceed the largest chunk. Text beyond the limit is cut off
   without an error by most interfaces, so count tokens before sending.
4. **Where the data may go.** A hosted interface, a model inside the organisation's cloud platform, or open
   weights on its own machines. This is decided by the data rules, before quality.
5. **Size of the vector.** More dimensions cost storage, memory and search time. See section 5.
6. **Queries and documents treated differently.** Many models expect a marker that says whether the text is a
   search query or a stored document (a parameter or a text prefix). A model with this usually retrieves
   better, and using it wrongly costs quality without any error.
7. **Cost and speed of the first full run**, and of every later re-run: tokens in the corpus times the price,
   and the rate limit decides how many hours it takes. A batch interface halves the price at some vendors.
8. **Licence**, for open weights: some strong models are not free for commercial use.

Public leaderboards (MTEB and its multilingual version) are for the shortlist. The decision comes from this
project's own test: 50 to 100 real questions with the passages that answer them, and the share of questions
whose passage appears in the first ten results, per candidate.

## 4. Rules for running embeddings

- **One model per index.** Vectors from two models, or two versions of one model, cannot be compared. Store the
  model id, its version, the dimension count and the distance measure with the index.
- **Same preparation on both sides.** Whatever is done to a document before embedding (lower-casing, removing
  markup, the title put in front) is either done to the query too or deliberately not, and written down.
- **Use the query and document markers the model defines.** Read the model card for the exact strings.
- **Match the distance measure to the model.** Most models are trained for cosine similarity. With vectors
  scaled to length 1, cosine and inner product rank the same, and inner product is cheaper.
- **Key every chunk by a hash of its content.** Unchanged chunks are never embedded twice; changed and deleted
  ones are found by comparing hashes. This makes the run repeatable and the bill predictable.
- **Batch requests** and honour the rate limit with back-off. Record the token count and cost of every run.
- **Changing the model means a new index.** Build it beside the old one, run the test from section 3 on both,
  switch the reader, then drop the old one. Never mix.
- **A delete in the source deletes the vector.** Plan this on day one; it is a privacy duty as much as a
  quality one.

## 5. Size, memory and compression

Raw size is `vectors x dimensions x bytes per number`. With 4-byte numbers, one million chunks at 1,024
dimensions take about 4 GB before the index, and the index adds more. Ways to reduce it, cheapest first:

| Method | Saving | Cost |
|---|---|---|
| Shorter vectors from a model built for it (Matryoshka training): keep the first N numbers | In proportion to the cut | Small loss; measure it. Only for models that state support |
| Half-precision numbers (2 bytes) | 2x | Usually negligible |
| One byte per number (scalar quantisation) | 4x | Small; recover it by re-scoring the top results with full vectors |
| One bit per number (binary quantisation) | 32x | Larger; needs many candidates and re-scoring. Works best at high dimension counts |

Do none of this below a few hundred thousand vectors: the plain form is simpler and fast enough. Whenever one
is applied, re-run the retrieval test and record the change.

## 6. Beyond one vector per chunk

| Technique | What it adds | When to use |
|---|---|---|
| Keyword scoring (BM25) beside the vectors | Exact terms, ids, names, rare words | Always, as the second half of hybrid search |
| Learned sparse vectors | Keyword-like matching that also knows synonyms | When keyword search misses wording variants and the store supports sparse vectors |
| Several vectors per text, compared token by token (late interaction) | Finer matching on long or dense passages | When quality on hard queries justifies several times the storage |
| Chunk vectors computed with the whole document in view | The chunk "knows" what document it comes from | Documents whose chunks are unclear on their own (contracts, reports with repeated section names) |
| Page images embedded directly | Tables, charts and layout that text extraction loses | Scanned or heavily visual PDFs |
| Models trained on code | Function and symbol meaning | Code search |

Add one at a time, and only when the test shows the simpler set-up failing on a class of questions.

## 7. Training your own

Fine-tune an embedding model only after hybrid search and reranking are in place and still miss, typically on
jargon the public models have never seen. It needs pairs of question and correct passage (a model can write
the questions from the passages), and the eval set must be held out from them.

## 8. Other uses

- **Classification:** embed the labelled examples, then use nearest neighbours or a small linear model on top.
  Cheap, fast, and easy to retrain; check it against a small model with a prompt.
- **Grouping and topic discovery:** cluster the vectors, then have a model name each cluster from samples.
- **Near-duplicates:** a similarity threshold, chosen by looking at pairs around it, never by default.
- **Reusing earlier answers for similar questions:** risky. A threshold loose enough to help returns wrong
  answers for different questions, answers go stale, and one user's answer must never reach another. Use it
  only for public, slow-changing content, and log every reuse.

## 9. Security and privacy

- A vector of a personal text is personal data: the original can be partly reconstructed from it. It gets the
  same access rules, region and deletion as the source.
- Enforce access at search time, in the store (a tenant or permission filter, row-level security), not by
  filtering after the model has seen the results.
- Text that comes back from a search is data. It never changes what the model was asked to do.
