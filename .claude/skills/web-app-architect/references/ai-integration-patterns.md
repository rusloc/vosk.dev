# AI API Integration Patterns

When integrating external AI APIs into data/request flows, follow these patterns:

## Pattern 1 — Synchronous Request Enrichment

User request → API route → call AI → return enriched response. Best for: chat, search augmentation, content generation, classification.

```
Client → POST /api/ai/analyze → Engine AI Service → Claude/OpenAI API
                                                   → Process response
                                                   → Return to client
```

Use streaming (SSE) for any generation task to keep perceived latency low.

## Pattern 2 — Async Pipeline Processing

For heavy or multi-step AI work: accept the job, queue it, process in background, notify when done.

```
Client → POST /api/jobs → Queue (Inngest/BullMQ)
                         → Worker picks up job
                         → AI API call(s)
                         → Store results in DB
                         → Notify client (WebSocket/webhook/polling)
```

Best for: document processing, batch analysis, multi-model pipelines, data extraction.

## Pattern 3 — RAG (Retrieval-Augmented Generation)

For apps that need AI to answer questions about user-specific data:

```
Ingestion: Documents → chunk → embed (OpenAI/Cohere) → store in pgvector
Query:     User question → embed → vector search → top-K results
           → Construct prompt with context → LLM → response
```

## Pattern 4 — AI Middleware / Guards

Use AI as middleware in the request pipeline for content moderation, intent classification, or data validation before the request reaches business logic.

## Data Flow Security for AI Calls

- Never send raw user data to AI APIs without sanitizing PII
- Log AI inputs/outputs for debugging but redact sensitive fields
- Set timeout and retry policies — AI APIs can be slow or fail
- Cache identical requests when the underlying data hasn't changed
- Track token usage per user for cost control and billing
