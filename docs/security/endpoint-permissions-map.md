# Endpoint permissions map

Map of API endpoints by permission level (public / authenticated / author / admin).  
`DEFAULT_PERMISSION_CLASSES = [IsAuthenticated]`; views override explicitly.

## Public (`AllowAny` or `permission_classes = []`)

| Area | Endpoint / view | Notes |
|------|-----------------|-------|
| Health | `GET /health/` | Django view (not DRF). |
| API docs | `GET /swagger/`, `/redoc/`, `/swagger.json|yaml` | Schema + UI. |
| Profiles | Login, registration, Google login, password reset, etc. | dj-rest-auth + custom `GoogleLoginView`. |
| Search | `GET /api/search/...` | Public search. |
| Gamification | List badges (read) | `permission_classes = []`. |

## Topic timeline (creator / moderator for writes)

| Method | Endpoint | Read | Write |
|--------|----------|------|-------|
| GET | `/api/content/topics/<pk>/timeline/` | Authenticated | — |
| POST | `/api/content/topics/<pk>/timeline/` | — | Creator or moderator |
| PATCH | `/api/content/topics/<pk>/timeline/<entry_id>/` | — | Creator or moderator |
| DELETE | `/api/content/topics/<pk>/timeline/<entry_id>/` | — | Creator or moderator |
| POST | `/api/content/topics/<pk>/timeline/reorder/` | — | Creator or moderator |

Write permission uses `topic.is_moderator_or_creator(request.user)` (same rule as editing topic content).

## Topic timeline suggestions (community)

| Method | Endpoint | Create | Review (accept/reject) | Delete |
|--------|----------|--------|------------------------|--------|
| POST | `/api/content/topics/<pk>/timeline-suggestions/create/` | Authenticated, not creator/moderator | — | — |
| GET | `/api/content/topics/<pk>/timeline-suggestions/` | — | Authenticated | — |
| POST | `/api/content/topics/<pk>/timeline-suggestions/<id>/accept/` | — | Creator or moderator | — |
| POST | `/api/content/topics/<pk>/timeline-suggestions/<id>/reject/` | — | Creator or moderator | — |
| DELETE | `/api/content/topics/<pk>/timeline-suggestions/<id>/` | — | — | Suggester, `PENDING` only |
| GET | `/api/content/user/timeline-entry-suggestions/` | — | Authenticated (own) | — |

## Topic timeline entry content link suggestions

Link existing content to an **existing** timeline entry. See [topic-timeline-entry-content-suggestions.md](../architecture/topic-timeline-entry-content-suggestions.md).

| Method | Endpoint | Create | Review | Delete |
|--------|----------|--------|--------|--------|
| POST | `/api/content/topics/<pk>/timeline/<entry_id>/content-suggestions/create/` | Authenticated, not creator/moderator | — | — |
| GET | `/api/content/topics/<pk>/timeline-entry-content-suggestions/` | — | Authenticated | — |
| POST | `/api/content/topics/<pk>/timeline-entry-content-suggestions/<id>/accept/` | — | Creator or moderator | — |
| POST | `/api/content/topics/<pk>/timeline-entry-content-suggestions/<id>/reject/` | — | Creator or moderator | — |
| DELETE | `/api/content/topics/<pk>/timeline-entry-content-suggestions/<id>/` | — | — | Suggester, `PENDING` only |
| GET | `/api/content/user/timeline-entry-content-suggestions/` | — | Authenticated (own) | — |

## Authenticated (`IsAuthenticated`)

- **Profiles**: User detail, update, [notifications](../backend/notifications.md) (`/api/profiles/notifications/`), JWT set, etc.
- **Events**: List, create, detail, registrations (except public list if any).
- **Content**: Libraries, content CRUD, topics, suggestions, uploads, etc.
- **Comments**: List, create, replies (except `CommentView` update/delete → author).
- **Quizzes**: All quiz endpoints.
- **Certificates**: All certificate endpoints.
- **Votes**: Vote endpoints.
- **Knowledge paths**: List, create, detail, nodes (except author-only modify).
- **Bookmarks**: All bookmark endpoints.
- **User messages**: All message endpoints.
- **Publications**: Publication detail.

## Author (`IsAuthor`)

Objects must have `author` (FK to User). Used for:

| App | View | Object |
|-----|------|--------|
| Content | `KnowledgePathDetailView`, `KnowledgePathNodesView`, `NodeDetailView` | `KnowledgePath` or `Node` (via `knowledge_path`). |
| Comments | `CommentView` (update, delete) | `Comment`. |

`IsAuthor` returns `False` if `obj.author` is missing or `None`.

## Admin (`IsAdminUser`)

- **Gamification**: Admin-only action (e.g. grant badge) via `@action(..., permission_classes=[IsAdminUser])`.

## Machine-to-machine (shared API key)

| Method | Endpoint | Auth |
|--------|----------|------|
| GET | `/api/content/transcript-ingest/` | `TRANSCRIPT_INGEST_API_KEY` via `X-Transcript-Ingest-Key` or `Authorization: Bearer` |
| GET | `/api/content/transcript-ingest/<content_id>/` | same |
| PUT | `/api/content/transcript-ingest/<content_id>/` | same |
| POST | `/api/profiles/newsletter/unsubscribe-links/` | `VINCENT_API_KEY` via `X-Vincent-Key` or `Authorization: Bearer` (legacy `TRANSCRIPT_INGEST_API_KEY` only while the Vincent key is unset) |
| POST | `/api/profiles/newsletter/subscribers/sync/` | same Vincent key; body `mode` is `replace` or `upsert` |
| GET | `/api/profiles/newsletter/subscribers/all/` | same Vincent key; `status` is `active`, `inactive`, or `all` |
| POST | `/api/content/agent/topics/<pk>/upload/presign/` | same Vincent key; actor user must be topic creator or moderator |
| POST | `/api/content/agent/topics/<pk>/upload/confirm/` | same Vincent key; creates content for `VINCENT_ACTOR_USER_ID` |
| PATCH | `/api/content/agent/content-profiles/<content_profile_id>/` | same Vincent key; any profile. Thumbnail, card text, shared `authored_on`, and shared `duration_ms` |
| PATCH | `/api/content/agent/knowledge-paths/<knowledge_path_id>/` | same Vincent key; any path. Title, description, full `node_ids` order, and node title, description, and `estimated_minutes` |

Not a user JWT. An empty or wrong key returns **403**. Transcript ingest contract: [transcript-ingest.md](../api/transcript-ingest.md). Collection lookup and the profile update: [vincent-content.md](../api/vincent-content.md). Knowledge-path curriculum edits: [vincent-knowledge-path.md](../api/vincent-knowledge-path.md). Newsletter link lookup: [email-features.md](../deployment/email-features.md).

`GET /api/content/collections/<id>/content/` is public for a public collection and does not accept the Vincent key. A private collection is **404** without the owner's session.

## Transcript certification (Bitcoin)

| Method | Endpoint | Auth |
|--------|----------|------|
| GET | `/api/content/content_details/<content_id>/transcript/anchor/` | `AllowAny` |
| GET | `/api/content/content_details/<content_id>/transcript/anchors/` | `AllowAny` |
| GET | `/api/content/content_details/<content_id>/transcript/anchors/<anchor_id>/certified-text/` | `AllowAny` |
| POST | `/api/content/content_details/<content_id>/transcript/anchors/` | JWT; uploader of the content **or** staff |

`POST` only creates a `pending` row (no broadcast). Broadcast uses the server WIF via `manage.py broadcast_transcript_anchor` or staff `POST .../transcript/anchor/` — paid users use `TranscriptAnchorRequest`. Full contract: [transcript-anchor.md](../hackathon/transcript-anchor.md).

## Payments

| Method | Endpoint | Auth |
|--------|----------|------|
| GET | `/api/payments/status/` | `AllowAny` |
| POST | `/api/payments/ipn/` | `AllowAny` (HMAC `x-nowpayments-sig`; no JWT) |
| GET | `/api/payments/<id>/` | JWT; registrant/event owner, buyer/path author, or anchor requester/staff |
| POST | `/api/payments/registration/<id>/` | JWT; **registrant only** |
| GET | `/api/payments/registration/<id>/list/` | JWT; registrant or event owner |
| POST | `/api/payments/path-purchase/<id>/` | JWT; **buyer only** |
| GET | `/api/payments/path-purchase/<id>/list/` | JWT; buyer or path author |
| POST | `/api/payments/anchor-request/<id>/` | JWT; **requester only** |
| GET | `/api/payments/anchor-request/<id>/list/` | JWT; requester or staff |
| GET | `/api/payments/anchor-request/<id>/bch/` | JWT; requester or staff |
| POST | `/api/payments/anchor-request/<id>/bch/` | JWT; **requester only** |
| POST | `/api/payments/anchor-request/<id>/bch/verify/` | JWT; requester or staff |

BCH direct is self-custody exact-amount match (no IPN). Docs: [bch-direct.md](../payments/bch-direct.md).

Staff dashboard (`IsAdminUser`):

| Method | Endpoint | Auth |
|--------|----------|------|
| GET | `/api/payments/admin/bch-catalog/` | JWT staff |
| PATCH | `/api/payments/admin/knowledge-paths/<id>/` | JWT staff (`sales_enabled`, `reference_price`) |
| PATCH | `/api/payments/admin/topics/<id>/` | JWT staff (`sales_enabled`, `reference_price`) |
| POST | `/api/content/topics/<id>/purchase/` | JWT; buyer for paid Consultas |
| GET/POST | `/api/payments/path-purchase/<id>/bch/` | JWT; buyer (POST), buyer/author/staff (GET) |
| POST | `/api/payments/path-purchase/<id>/bch/verify/` | JWT; buyer, author, or staff |
| GET/POST | `/api/payments/topic-purchase/<id>/bch/` | JWT; buyer (POST), buyer/moderator/staff (GET) |
| POST | `/api/payments/topic-purchase/<id>/bch/verify/` | JWT; buyer, moderator, or staff |

## OAuth / Google

- `GOOGLE_OAUTH_CLIENT_ID` / `GOOGLE_OAUTH_SECRET_KEY`: server-side only.  
- Secret must not be exposed to frontend; client ID is public.

## Recommendations

1. Keep all public endpoints explicitly `AllowAny` or `permission_classes = []`.
2. Use `IsAuthor` only for models with `author` FK; handle `author is None` (e.g. in permission class).
3. Document admin-only actions (e.g. gamification) in API docs.
