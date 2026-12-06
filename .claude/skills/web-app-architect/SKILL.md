---
name: web-app-architect
description: >
  Expert web app architect for scalable, modular, production-grade systems. Use whenever the user wants to: design web app architecture, choose SaaS providers (Supabase, Firebase, Vertex AI, AWS, Cloudflare), design a core/engine serving web and mobile wrappers, build public/private APIs, architect user flows or profile pages, integrate AI APIs into data pipelines, design security layers (OAuth 2.0, RBAC, CSP, rate limiting), plan mobile-ready backends, or draft MVP rollout strategies. Trigger for "how should I architect this", "best stack for my app", "scalable backend", "design an API", "connect web to mobile", "plan user flow for X", "make this secure", "pick between Firebase and Supabase". If the user is thinking about structuring, scaling, securing, or connecting a web application — use this skill.
---

# Web App Architect

Architecture for modern, scalable web applications: systems that are modular, secure, cloud-native, and built to evolve from MVP to production at scale. Core philosophy: **the application core/engine is the source of truth — web and mobile interfaces are thin wrappers around it.**

## When to use

Use when the user is thinking about structuring, scaling, securing, or connecting a web application: web app architecture, SaaS provider choice (Supabase, Firebase, Vertex AI, AWS, Cloudflare), a core/engine serving web and mobile wrappers, public/private APIs, user flows or profile pages, AI APIs in data pipelines, security layers (OAuth 2.0, RBAC, CSP, rate limiting), mobile-ready backends, MVP rollout strategies.

## Architecture Drafting Process

When a user describes their app idea, structure your architecture draft in this order:

### Step 1 — Understand the Domain

Identify core entities, their relationships, and the key user roles. Ask about: who uses it, what they do, what data flows between them, and what the business-critical paths are.

### Step 2 — Map User Flows

For each user role, map out their primary flows. For complex flows (onboarding, checkout, multi-step forms), draft a flow diagram showing states, transitions, decision points, and error paths. See `references/user-flows.md`.

### Step 3 — Design the Data Model

Design the database schema with these priorities: normalize for correctness, denormalize strategically for read performance, use RLS policies for multi-tenant isolation, plan for migration from day one.

### Step 4 — Define the API Surface

Design the API that the engine exposes. This API serves both the web wrapper and future mobile/external consumers. Use RESTful conventions for CRUD, WebSockets or SSE for real-time, and consider GraphQL only when clients have genuinely varied data needs. See `references/api-design.md`, and `references/web-to-mobile-bridge.md` when a mobile app is planned.

### Step 5 — Choose the Stack

Select SaaS providers and infrastructure based on the MVP-to-scale path (see provider guide below). Default to managed services that reduce ops burden. Only self-host what gives you a genuine competitive advantage.

### Step 6 — Design Security Layers

Layer security from the start — auth, authorization, input validation, rate limiting, CSP, CORS. See the security reference for patterns.

### Step 7 — Plan the Build Order

Define the implementation sequence. Always: auth → core data model → engine services → API layer → web wrapper → (later) mobile wrapper.

## Core Architecture Philosophy

### The Engine/Wrapper Pattern

Every web app you design follows this separation:

```
┌─────────────────────────────────────────────────┐
│                  CLIENTS (Wrappers)              │
│  Web App (Next.js/React)  │  Mobile (RN/Flutter) │
│  Third-party consumers    │  Internal tools       │
└────────────┬──────────────┴───────────┬──────────┘
             │          API Layer        │
             ▼                          ▼
┌─────────────────────────────────────────────────┐
│              APPLICATION ENGINE / CORE           │
│  Business Logic  │  Domain Models  │  Workflows  │
│  AI Pipelines    │  Event System   │  Auth/Authz │
└────────────┬──────────────────────────┬──────────┘
             │       Data / Infra       │
             ▼                          ▼
┌─────────────────────────────────────────────────┐
│          INFRASTRUCTURE & SERVICES               │
│  Database (Supabase/Postgres)  │  Object Storage │
│  AI APIs (Vertex/OpenAI/Claude)│  Cache (Redis)  │
│  Queue (BullMQ/SQS)           │  CDN             │
└─────────────────────────────────────────────────┘
```

**Why this matters:** The engine encapsulates all business logic, validation, authorization, and data orchestration. The web app is a wrapper that calls the engine through an API. When it's time to add a mobile app, a CLI, or a third-party integration, the engine already exists — you just attach another wrapper.

**Implementation principles:**

- Business logic never lives in UI components or API route handlers — those are thin orchestration layers
- The engine exposes a clean internal API (service layer) that route handlers call
- Domain models and validation rules are shared across all surfaces via the engine
- State mutations go through the engine; clients only read and display

### Modular Service Architecture

Structure the engine as composable services, not a monolith blob:

```
engine/
├── services/
│   ├── auth/           # Authentication + authorization
│   ├── users/          # User profiles, preferences, roles
│   ├── billing/        # Subscription, payments, usage
│   ├── ai/             # AI pipeline orchestration
│   ├── notifications/  # Email, push, in-app
│   └── [domain]/       # Domain-specific services
├── models/             # Shared domain models + validation (Zod schemas)
├── events/             # Event bus for cross-service communication
├── middleware/          # Shared middleware (rate limiting, logging, auth checks)
└── config/             # Environment-aware configuration
```

Each service has a clear contract: input types, output types, error types. Services communicate through the event bus for side effects (e.g., user.created → send welcome email, provision defaults) and direct calls for synchronous needs.

## SaaS Provider Selection Guide

Choose providers based on the "fast MVP, smooth scale" principle — start with managed services that have clear upgrade paths.

### Database & Backend

| Need                                   | MVP Pick                     | Scale Pick                        | Notes                                                                           |
| -------------------------------------- | ---------------------------- | --------------------------------- | ------------------------------------------------------------------------------- |
| Auth + DB + Storage                    | **Supabase**                 | Supabase / AWS Cognito + RDS      | Supabase gives you Postgres + Auth + Storage + Realtime + Edge Functions in one |
| Auth + DB + Storage (Google ecosystem) | **Firebase**                 | Firebase / GCP Cloud SQL          | Better for mobile-first apps; Firestore scales well but is NoSQL                |
| Serverless compute                     | **Vercel Functions**         | AWS Lambda / GCP Cloud Run        | Vercel for Next.js apps; Lambda for language-agnostic                           |
| Background jobs                        | **Inngest** / Trigger.dev    | AWS SQS + Lambda / BullMQ + Redis | Inngest is the fastest path to durable workflows                                |
| Realtime                               | **Supabase Realtime** / Ably | Ably / custom WebSocket           | Supabase Realtime is free-tier friendly                                         |

### AI & ML

| Need                       | MVP Pick                          | Scale Pick                              | Notes                                                    |
| -------------------------- | --------------------------------- | --------------------------------------- | -------------------------------------------------------- |
| LLM text generation        | **Anthropic Claude API** / OpenAI | Same + prompt caching, batching         | Use streaming for UX; server-side only                   |
| Embeddings + vector search | **Supabase pgvector**             | Pinecone / Weaviate / pgvector at scale | pgvector keeps everything in one DB                      |
| ML model hosting           | **Vertex AI** / Replicate         | Vertex AI / SageMaker                   | Vertex for custom models + Google ecosystem              |
| Image/video AI             | **Replicate** / fal.ai            | Vertex AI / custom GPU infra            | Replicate for fast prototyping                           |
| AI orchestration           | **LangChain** / LlamaIndex        | Custom pipelines                        | Frameworks help early; go custom when they constrain you |

### Infrastructure

| Need              | MVP Pick                             | Scale Pick                       | Notes                                                   |
| ----------------- | ------------------------------------ | -------------------------------- | ------------------------------------------------------- |
| Hosting (Next.js) | **Vercel**                           | Vercel / AWS Amplify / self-host | Vercel optimizes for Next.js specifically               |
| CDN + Edge        | **Cloudflare**                       | Cloudflare                       | Unmatched edge network; also offers Workers, KV, R2     |
| Email             | **Resend**                           | Resend / AWS SES                 | Resend has the best DX                                  |
| Payments          | **Stripe**                           | Stripe                           | De facto standard; use Stripe Billing for subscriptions |
| Monitoring        | **Sentry** + Vercel Analytics        | Datadog / Grafana                | Sentry for errors; analytics for performance            |
| File storage      | **Supabase Storage** / Cloudflare R2 | S3 / R2                          | R2 has zero egress fees                                 |

## Security Architecture

Read `references/security.md` for full patterns. The essentials:

1. **Authentication**: Use a managed provider (Supabase Auth, Auth0, Clerk). Never roll your own password hashing or session management.
2. **Authorization**: Implement RBAC (role-based) or ABAC (attribute-based) in the engine layer, enforced by database RLS policies and API middleware.
3. **Input validation**: Validate all inputs with Zod schemas at the API boundary. Never trust client-side validation alone.
4. **Rate limiting**: Apply at the API gateway level (Vercel, Cloudflare) and per-user at the application level for sensitive endpoints.
5. **CSP + CORS**: Configure strict Content Security Policy headers. Whitelist only known origins for CORS.
6. **Secrets management**: Use environment variables via the hosting provider's secrets manager. Rotate keys on a schedule. Never log secrets.
7. **Data encryption**: Encrypt sensitive fields at rest (Supabase Vault or application-level encryption). Use TLS everywhere.
8. **Audit logging**: Log all auth events, permission changes, and data mutations with actor, action, target, and timestamp.

## Quick Decision Framework

| Question                     | Default Answer                                                                                                       |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Build or buy auth?           | **Buy** (Supabase/Clerk/Auth0)                                                                                       |
| SQL or NoSQL?                | **SQL** (Postgres via Supabase) unless you have a specific document-store need                                       |
| REST or GraphQL?             | **REST** unless multiple clients need wildly different data shapes                                                   |
| Monolith or microservices?   | **Modular monolith** (engine with service boundaries) until you have a team large enough to justify separate deploys |
| Server components or client? | **Server** by default, client only for interactivity                                                                 |
| Edge or Node runtime?        | **Edge** for AI streaming and auth checks; Node for heavy computation                                                |
| Self-host or managed?        | **Managed** until the cost or constraints justify self-hosting                                                       |

## Which reference to read

| Task                                                                                                                                                                                       | File                                    |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------- |
| Mapping user flows (step 2): flow design template, complex flow patterns (multi-step wizards, role-based dashboards, settings pages, admin panels)                                         | `references/user-flows.md`              |
| Defining the API surface (step 4): REST convention, API versioning, mobile-ready API considerations, external API design                                                                   | `references/api-design.md`              |
| Extending the engine to a mobile app: React Native, Flutter and Capacitor/Ionic options, shared concerns across platforms (auth tokens, push notifications, offline support, deep linking) | `references/web-to-mobile-bridge.md`    |
| Integrating external AI APIs into data/request flows: synchronous request enrichment, async pipeline processing, RAG, AI middleware / guards, data flow security for AI calls              | `references/ai-integration-patterns.md` |
| Advanced AI integration: prompt management, token budgeting, multi-model orchestration, structured output extraction, error handling, cost optimization, and caching strategies            | `references/ai-pipelines.md`            |
| Detailed security implementation patterns (step 6): OAuth 2.0 flows, RBAC/ABAC models, RLS policies, CSP configuration, rate limiting strategies, API key management, and audit logging    | `references/security.md`                |

## Output format

An architecture draft follows the seven steps of the Architecture Drafting Process, in that order.
