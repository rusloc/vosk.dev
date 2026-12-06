---
verified: 2026-12-04
volatility: high
sources:
  - https://developers.openai.com/api/docs/guides/embeddings
  - https://www.mongodb.com/docs/voyageai/models/
  - https://platform.claude.com/docs/en/build-with-claude/embeddings
  - https://docs.cohere.com/docs/cohere-embed
  - https://docs.cohere.com/docs/rerank
  - https://aistudio.google.com/docs/embeddings
  - https://huggingface.co/BAAI/bge-m3
  - https://huggingface.co/Qwen/Qwen3-Embedding-8B
  - https://github.com/pgvector/pgvector
  - https://supabase.com/docs/guides/ai/hybrid-search
  - https://learn.microsoft.com/en-us/azure/search/search-limits-quotas-capacity
  - https://learn.microsoft.com/en-us/sql/t-sql/data-types/vector-data-type
  - https://learn.microsoft.com/en-us/fabric/real-time-intelligence/vector-database
  - https://duckdb.org/docs/stable/core_extensions/vss.html
  - https://qdrant.tech/documentation/
  - https://docs.n8n.io/llms.txt
---

# Embedding models, rerankers and vector stores

**Contents**

- 1. Hosted embedding models
- 2. Open-weights embedding models
- 3. Rerankers
- 4. What Microsoft Foundry offers
- 5. A first shortlist by situation
- 6. Vector stores
- 7. n8n nodes
- 8. Check on the day

Look-up tables for the method in `embeddings.md` and `chunking-and-retrieval.md`. Everything here goes out of
date within months.

**How this was checked.** On the date above a research pass read the vendor pages listed in the header,
mostly through a page summariser; the Voyage, Cohere and OpenAI model lists were then read again directly and
agreed. Rows marked *not confirmed* could not be read. Before a decision depends on a number, open the vendor
page, and write the correction back here with the new date.

Prices are list prices in US dollars per million input tokens.

## 1. Hosted embedding models

| Vendor | Model id | Dimensions (default; shorter sizes) | Max input tokens | Query and document handling | Price |
|---|---|---|---|---|---|
| Voyage AI | `voyage-4-large` | 1024; 256, 512, 2048 | 32,000 | `input_type`: `query` or `document` | $0.12 |
| Voyage AI | `voyage-4` | 1024; 256, 512, 2048 | 32,000 | same | $0.06 |
| Voyage AI | `voyage-4-lite` | 1024; 256, 512, 2048 | 32,000 | same | $0.02 |
| Voyage AI | `voyage-code-4` (code) | 1024; 256, 512, 2048 | 32,000 | same | $0.12 |
| Voyage AI | `voyage-context-4` (chunk vectors that see the whole document) | 1024; 256, 512, 2048 | 32,000 | same; its own call | $0.12 |
| Voyage AI | `voyage-multimodal-3.5` (text, images, video) | 1024; 256, 512, 2048 | 32,000 | its own call | $0.12 plus a charge per pixel |
| OpenAI | `text-embedding-3-large` | 3072; any shorter through `dimensions` | 8,192 | none | $0.13 |
| OpenAI | `text-embedding-3-small` | 1536; any shorter through `dimensions` | 8,192 | none | $0.02 |
| Cohere | `embed-v5.0-pro`, `embed-v5.0-fast` (text, images, PDFs; 100+ languages) | 2048; 256, 512, 768, 1024, 1536 | 128,000 | `input_type` is required: `search_document`, `search_query`, `classification`, `clustering`, `image` | *not confirmed* |
| Cohere | `embed-v4.0` (previous) | 1536; 256, 512, 1024 | 128,000 | same | *not confirmed* |
| Google | `gemini-embedding-2` (text, image, audio, video, PDF; 100+ languages) | 3072; 128 to 3072, 768 and 1536 recommended | 8,192 | text prefixes in place of a parameter: read the page for the exact strings | $0.20, batch $0.10 |
| Google | `gemini-embedding-001` (previous, text only) | 3072; 128 to 3072 | 2,048 | `task_type` parameter | $0.15, batch $0.075 |

Notes:

- **Voyage** is the provider Anthropic's documentation names, since Anthropic has no embedding model of its
  own. Voyage is now served by MongoDB. The vendor states that all 4-series models share one vector space.
  The 3-series (`voyage-3-large`, `voyage-3.5`, `voyage-code-3`, `voyage-context-3`) is still served and
  marked previous generation. Domain models `voyage-law-2` and `voyage-finance-2` are still listed.
- **OpenAI** has no newer embedding model than the two above.
- **Google**: the two Gemini models produce vectors that cannot be mixed. Moving from one to the other means a
  new index.
- **Cohere**: the two v5 models share a vector space. Prices could not be read.

## 2. Open-weights embedding models

| Model | Dimensions | Max input tokens | Languages | Query and document handling | Licence |
|---|---|---|---|---|---|
| `BAAI/bge-m3` | 1024 | 8,192 | 100+ | none; returns dense, sparse and multi-vector output from one model | MIT |
| `Qwen/Qwen3-Embedding-0.6B` / `-4B` / `-8B` | 1024 / 2560 / 4096, can be shortened | 32,000 | 100+ | an instruction line on the query only | Apache 2.0 |
| `intfloat/multilingual-e5-large-instruct` | 1024 | 512 | about 100 | an instruction line on the query only | MIT |
| `google/embeddinggemma-300m` | 768; 512, 256, 128 | 2,048 | 100+ | text prefixes | Gemma terms |
| `nomic-ai/nomic-embed-text-v1.5` | 768; down to 64 | 8,192 | English | required prefixes `search_query:` and `search_document:` | Apache 2.0 |
| `nomic-ai/nomic-embed-text-v2-moe` | 768; down to 256 | 512 | about 100 | same prefixes | Apache 2.0 |
| `voyageai/voyage-4-nano` | *not confirmed* (sources disagree) | 32,000 | yes | same as the hosted 4-series, and the same vector space | Apache 2.0 |
| `microsoft/harrier-oss-v1` (270m, 0.6b, 27b) | 640 / 1024 / 5376 | 32,768 | 94 | an instruction line on the query only | MIT |
| `jinaai/jina-embeddings-v4`, `-v5-text-small` | 2048 / 1024, can be shortened | 32,768 | 30+ / 119+ | `task` and prompt name | **Not free for commercial use** |

The 512-token models cut longer chunks off: keep chunks below the limit. Read the model card for the exact
instruction or prefix text; a wrong one lowers quality without an error.

## 3. Rerankers

| Model | Max tokens | Where | Notes |
|---|---|---|---|
| Voyage `rerank-3`, `rerank-3-lite` | 32,000 | Voyage API | $0.05 / $0.02. `rerank-2.5` is the previous one |
| Cohere `rerank-v5.0-pro`, `rerank-v5.0-fast` | 32,000 | Cohere API; Foundry (preview) | 100+ languages. `rerank-v4.0` and `rerank-v3.5` are previous. Prices *not confirmed* |
| `BAAI/bge-reranker-v2-m3` | read the card | own machines | Multilingual, Apache 2.0 |
| `Qwen/Qwen3-Reranker-0.6B` / `-4B` / `-8B` | 32,000 | own machines | 100+ languages, Apache 2.0 |

## 4. What Microsoft Foundry offers

| Group | Models |
|---|---|
| Sold by Azure | `text-embedding-3-large`, `text-embedding-3-small`, `text-embedding-ada-002`; Cohere `embed-v-4-0`, `Cohere-rerank-v4.0-pro` and `-fast`; in preview `Cohere-Embed-V5-Pro` and `-Fast`, `Cohere-rerank-v5-pro` and `-fast` |
| From partners | `Cohere-embed-v3-english`, `Cohere-embed-v3-multilingual` |

No Voyage, Google, Jina or Qwen embedding model was listed. The Foundry page gives a much lower token limit
for `embed-v-4-0` than Cohere's own page: check it in the deployment before sizing chunks.

## 5. A first shortlist by situation

Each line is where to start the test from `embeddings.md` section 3, never the final answer.

| Situation | Start with |
|---|---|
| A Claude application with no platform rule | `voyage-4` (or `-large`, `-lite` by budget); `rerank-3` |
| Everything must stay inside Azure and Foundry | `text-embedding-3-large`, shortened where the store needs it; Cohere rerank from the catalogue |
| Documents with tables, charts or scans | A model that takes page images (`embed-v5.0`, `voyage-multimodal-3.5`, `gemini-embedding-2`) beside text extraction |
| Code search | `voyage-code-4` |
| Data may not leave own machines; several languages | `BAAI/bge-m3` or a Qwen3 embedding model, with `bge-reranker-v2-m3` |
| A small local tool or a laptop | `nomic-embed-text-v1.5` (English) or `embeddinggemma-300m` |

## 6. Vector stores

| Store | Vector limits | Index and search | Keyword and hybrid | Watch for |
|---|---|---|---|---|
| **pgvector** 0.8.7 (Postgres) | Stores up to 16,000 dimensions. **Index limit: 2,000 for `vector`, 4,000 for `halfvec`** | HNSW (`m` 16, `ef_construction` 64, `hnsw.ef_search` 40) and IVFFlat; distance operators `<->` (L2), `<#>` (negative inner product), `<=>` (cosine), `<+>` (L1) | Postgres full-text search beside it; merge in SQL | A `WHERE` filter is applied after the index scan and can return too few rows: use a partial index, partitioning, or iterative scans (`hnsw.iterative_scan`, from 0.8.0) |
| **Supabase** | As pgvector (shipped version *not confirmed*) | Advises HNSW by default; build IVFFlat only on a table that already has data | A documented `hybrid_search()` function: full-text index plus HNSW, merged by reciprocal rank | Row-level security applies to the vector table like any other. Vector buckets are alpha |
| **Azure AI Search** (now also named Foundry IQ) | 4,096 dimensions per field | HNSW and exhaustive search; cosine, dot product, euclidean; scalar and binary compression with re-scoring | Hybrid with reciprocal rank fusion built in; a semantic ranker on the top 50; agentic retrieval generally available in API version 2026-10-01 | Vector quota is per partition and tier; filter mode (before or after search) is a setting |
| **SQL database in Fabric, Azure SQL** | `vector` type: 1,998 dimensions (4-byte numbers) | DiskANN index, `VECTOR_SEARCH`, generally available there; cosine, dot, euclidean | Full-text search beside it | In SQL Server 2025 the index and `VECTOR_SEARCH` are still preview. `TOP_N` is deprecated in favour of `SELECT TOP (N) WITH APPROXIMATE` |
| **Fabric Eventhouse** | Vectors in a `dynamic` column | `series_cosine_similarity()`: a full scan, no approximate index | KQL text operators | Fine for thousands to low millions of rows with filters; cost grows with every row scanned |
| **Cosmos DB in Fabric** | 4,096 with DiskANN or quantised flat; 505 flat | Vector, full-text and hybrid search listed | Hybrid marked preview | General-availability status *not confirmed* |
| **DuckDB `vss`** | Fixed-size `FLOAT[n]` arrays only | HNSW; `l2sq` (default), `cosine`, `ip` | DuckDB full-text extension beside it | The index must fit in memory. Saving it to disk needs an experimental setting with a risk of corruption after a crash. Deletes need `PRAGMA hnsw_compact_index` |
| **Qdrant** 1.20 | Up to 65,536 dimensions; several named vectors per record | HNSW; dense, sparse and multi-vector; scalar, product and binary compression | One query can pre-fetch from several vectors and merge them by reciprocal rank or score | Apache 2.0; self-hosted, managed cloud, or in-process |
| **sqlite-vec** 0.1.9 | Float, 1-byte and bit vectors | Full scan in the stable release | SQLite full-text beside it | Before version 1: expect breaking changes. For small local tools |
| **LanceDB** 0.42 | Columnar files on disk or object storage | Vector, full-text and SQL search | Built in | Embedded library; Apache 2.0 |

**Dimension limits decide the pairing.** A 3,072-number vector (`text-embedding-3-large`, `gemini-embedding-2`
at full size) cannot be indexed in a pgvector `vector` column or stored in an Azure SQL `vector` column at full
size. Either shorten it through the model's own parameter (1,024 or 1,536 are the usual choices) or, in
pgvector, use `halfvec`. Decide this before the first full embedding run.

**Which store, in one line each**

- Postgres or Supabase is already the application database: pgvector. One system, one set of access rules.
- The solution lives in Azure and needs hybrid search, a ranker and document cracking as a service: Azure AI
  Search.
- The data is already in a Fabric SQL database: its own vector index, before adding another store.
- Local analysis, a prototype, or a pipeline step: DuckDB `vss` or LanceDB.
- Tens of millions of vectors, sparse and multi-vector search, heavy filtering: a dedicated store such as
  Qdrant.
- Which store the solution should have at all is a `data-architect` decision.

## 7. n8n nodes

| Kind | Nodes listed in the documentation |
|---|---|
| Embeddings | OpenAI, Microsoft Foundry, AWS Bedrock, Cohere, Google Gemini, Google Vertex, Mistral, Hugging Face Inference, Ollama, Databricks, Oracle Database and others |
| Vector stores | PGVector, Supabase, Azure AI Search, Qdrant, Pinecone, Weaviate, Milvus, MongoDB Atlas, Chroma, Redis, Databricks, Oracle Database, Zep, and a simple in-memory store |
| Text splitters | Character, Recursive Character, Token |
| Rerankers | Cohere |
| Retrievers | Vector Store, MultiQuery, Contextual Compression, Workflow |

- To give an AI Agent node search, set the vector store node to "Retrieve Documents (As Tool for AI Agent)"
  and connect it to the agent's tool input. Reranking of the results is an option on that path.
- No Voyage embedding node was listed: call its interface with an HTTP Request node, or embed outside n8n.
- The in-memory store loses its content on restart. Use it for trying things out only.
- The same embedding model, with the same settings, must be set on the node that writes and the node that
  reads.

## 8. Check on the day

1. The vendor's model page: current generation, dimensions, input limit, and the exact query and document
   markers.
2. The price, and whether a batch rate exists.
3. The store's limits against the chosen dimensions (section 6).
4. For a platform (Foundry, n8n): that the model is offered there, in the needed region, and not as preview.
5. The licence of any open-weights model.
