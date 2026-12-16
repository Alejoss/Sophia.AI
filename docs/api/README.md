# API Documentation

This section provides comprehensive documentation for the Sophia.AI Academia Blockchain REST API.

## API Overview

The API is built with Django REST Framework and follows RESTful principles. All endpoints return JSON responses.

**Base URL**: `http://localhost:8000/api` (development)  
**Production URL**: `https://sophia-ai-api.algobeat.com/api`

## Interactive Documentation

- **Swagger UI**: http://localhost:8000/swagger/
- **ReDoc**: http://localhost:8000/redoc/
- **OpenAPI Schema**: http://localhost:8000/swagger.json

## Authentication

The API uses JWT (JSON Web Tokens) for authentication. See [Authentication Guide](authentication.md) for details.

## API Endpoints

### Core Endpoints

- **[Authentication](authentication.md)** - Login, registration, token management
- **[Profiles](endpoints.md#profiles)** - User profiles and settings
- **[Content](endpoints.md#content)** - Content management
- **[Events](endpoints.md#events)** - Event management
- **[Knowledge Paths](endpoints.md#knowledge-paths)** - Learning paths
- **[Quizzes](endpoints.md#quizzes)** - Quiz system
- **[Comments](endpoints.md#comments)** - Comment system
- **[Votes](endpoints.md#votes)** - Voting system
- **[Bookmarks](endpoints.md#bookmarks)** - Bookmarking
- **[Messages](endpoints.md#messages)** - User messaging
- **[Certificates](endpoints.md#certificates)** - Certificate management
- **[Search](endpoints.md#search)** - Search functionality
- **[Notifications](endpoints.md#notifications)** - In-app notifications (`/api/profiles/notifications/`). See also [backend notifications](../backend/notifications.md).
- [Transcript ingest (workers)](transcript-ingest.md) - Machine-to-machine queue + upsert for external Whisper/captions workers
- **[Vincent content catalog](vincent-content.md)** - Collection ids, then thumbnail, card text, `authored_on`, and `duration_ms` for the local worker
- **[Knowledge-path ingest detail (Vincent)](knowledge-path-ingest.md)** - Per-path nodes with transcript/embedding state for workers
- **[Vincent knowledge-path edit](vincent-knowledge-path.md)** - Reorder a curriculum and edit node text and timings with the Vincent key
- **[Knowledge-path snapshot readiness](knowledge-path-snapshot-readiness.md)** - Author/staff readiness for certified snapshots (JWT)
- **[Transcript certification (Bitcoin)](../hackathon/transcript-anchor.md)** - Prepare/list OP_RETURN anchors; ops broadcast via management command
- **[Payments](endpoints.md#payments)** - NOWPayments + self-custody BCH. See [payments/](../payments/README.md)
- **[Topic RAG & embeddings](../architecture/topic-rag-embeddings.md)** - Pipeline overview (Qdrant + OpenAI)
- **[Qdrant embeddings](../operations/qdrant-embeddings.md)** - Embedding ack API + Qdrant Cloud config for topic RAG
- **[Topic RAG chat](../operations/topic-rag-chat.md)** - Authenticated chat over topic transcript chunks

## Request/Response Format

### Request Headers

```
Content-Type: application/json
Authorization: Bearer <access_token>
```

### Response Format

**Success Response**:
```json
{
  "id": 1,
  "field": "value"
}
```

**Error Response**:
```json
{
  "error": "Error message",
  "detail": "Detailed error information"
}
```

## Pagination

List endpoints support pagination:

```
GET /api/content/?page=1&page_size=10
```

Response includes pagination metadata:
```json
{
  "count": 100,
  "next": "http://localhost:8000/api/content/?page=2",
  "previous": null,
  "results": [...]
}
```

## Rate Limiting

Currently, rate limiting is not enforced. This may change in production.

## Error Handling

See [Error Codes](errors.md) for complete error handling documentation.

## Examples

See [API Examples](examples.md) for code examples and common use cases.

## Related Documentation

- [Authentication](authentication.md) - Authentication flows and endpoints
- [Endpoints](endpoints.md) - Complete endpoint reference
- [Transcript ingest](transcript-ingest.md) - External worker contract (S3 + YouTube)
- [Vincent content catalog](vincent-content.md) - Collection ids, thumbnail, `authored_on`, and `duration_ms`
- [Transcript certification](../hackathon/transcript-anchor.md) - Bitcoin OP_RETURN anchors
- [Payments](../payments/README.md) - NOWPayments and BCH direct
- [Examples](examples.md) - Usage examples
- [Errors](errors.md) - Error codes and handling
- [Blockchain integration](../architecture/blockchain-integration.md) - Product path vs legacy EVM

