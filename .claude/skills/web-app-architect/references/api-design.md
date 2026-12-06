# API Design for Web + Mobile + External

Design your API to serve all consumers from day one, even if you only build the web app first:

## REST API Convention

```
# Resource-based URLs
GET    /api/v1/projects              # List
POST   /api/v1/projects              # Create
GET    /api/v1/projects/:id          # Read
PATCH  /api/v1/projects/:id          # Update
DELETE /api/v1/projects/:id          # Delete
POST   /api/v1/projects/:id/actions  # Custom action

# Pagination, filtering, sorting
GET /api/v1/projects?page=1&limit=20&sort=-created_at&status=active

# Nested resources
GET /api/v1/projects/:id/members
```

## API Versioning

Use URL-based versioning (`/api/v1/`) for public APIs. For internal-only APIs, version through headers or iterative changes with backward compatibility.

## Mobile-Ready API Considerations

- Return paginated responses with cursor-based pagination (not offset) for infinite scroll
- Support partial responses (`?fields=id,name,avatar`) to reduce payload on mobile
- Use ETags and `304 Not Modified` for cache-efficient polling
- Design push notification hooks alongside API endpoints
- Provide WebSocket/SSE channels for real-time features
- Always return consistent error shapes: `{ error: { code, message, details } }`

## External API Design

When building APIs for third-party developers:

- Issue API keys per organization, not per user
- Implement rate limiting with clear headers (`X-RateLimit-Remaining`)
- Provide webhook subscriptions for event-driven integrations
- Document with OpenAPI spec and auto-generate SDKs
- Version carefully — breaking changes require a major version bump
