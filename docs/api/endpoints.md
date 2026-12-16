# API Endpoints Reference

Complete reference for all API endpoints in the Sophia.AI Academia Blockchain API.

**Base URL**: `http://localhost:8000/api` (development)

## Authentication Endpoints

See [Authentication Documentation](authentication.md) for detailed authentication endpoints.

## Profiles

### Get Current User Profile
- **GET** `/api/profiles/user_profile/`
- **Auth**: Required
- **Response**: User profile object

### Update Profile
- **PUT/PATCH** `/api/profiles/user_profile/`
- **Auth**: Required
- **Body**: Profile fields to update

### Get User Profile
- **GET** `/api/profiles/{id}/`
- **Auth**: Required
- **Response**: Public profile information

## Authentication (Primary SPA Flow)

### Register
- **POST** `/api/profiles/register/`
- **Auth**: Public
- **Body**: `username`, `email`, `password`
- **Response**: User payload + `access_token` and refresh cookie

### Login
- **POST** `/api/profiles/login/`
- **Auth**: Public
- **Body**: `username` (username or email), `password`
- **Response**: User payload + `access_token` and refresh cookie

### Refresh Token
- **POST** `/api/profiles/refresh_token/`
- **Auth**: Public (cookie-based)
- **Body**: None
- **Response**: New `access_token` (refresh cookie rotated when enabled)

### Check Auth
- **GET** `/api/profiles/check_auth/`
- **Auth**: Public
- **Response**: `is_authenticated`, optional `user`, and `reason`

### Logout
- **POST** `/api/profiles/logout/`
- **Auth**: Public
- **Response**: Confirmation + refresh cookie deletion

### Google OAuth Login
- **POST** `/api/rest-auth/google/login/`
- **Auth**: Public
- **Body**: `access_token` (Google ID token credential from frontend)
- **Response**: User payload + `access_token` and refresh cookie

## Content

### List Content
- **GET** `/api/content/`
- **Auth**: Optional
- **Query Params**: `page`, `page_size`, `media_type`, `topic`
- **Response**: Paginated list of content

### Create Content
- **POST** `/api/content/`
- **Auth**: Required
- **Body**: Content data (title, media_type, file, etc.)

### Get Content Detail
- **GET** `/api/content/{id}/`
- **Auth**: Optional
- **Response**: Content detail with related data

### Update Content
- **PATCH** `/api/content/{id}/`
- **Auth**: Required (must be owner)
- **Body**: Content fields to update

### Delete Content
- **DELETE** `/api/content/{id}/`
- **Auth**: Required (must be owner)

## Content — Transcript ingest (external workers)

Machine-to-machine API for an external transcript worker (Whisper/captions for A/V, PDF/text extract for TEXT, S3 `file_key`). Not JWT-authenticated. VIDEO, AUDIO, and TEXT share `ContentTranscript`.

Full contract: [transcript-ingest.md](transcript-ingest.md).

### List transcript queue / topic manifest
- **GET** `/api/content/transcript-ingest/`
- **Auth**: `X-Transcript-Ingest-Key` or `Authorization: Bearer` (`TRANSCRIPT_INGEST_API_KEY`)
- **Query**: `topic_id`, `include_completed`, `media_type`, `content_id`, `limit`, `offset`
- **Response**: `{ count, limit, offset, include_completed, topic_id, items[] }` with YouTube/S3 hints per item

### Get transcript job detail
- **GET** `/api/content/transcript-ingest/{content_id}/`
- **Auth**: Ingest API key
- **Response**: `{ content, has_transcript, transcript }` (summary metadata only)

### Get content transcript (user-facing)
- **GET** `/api/content/content_details/{content_id}/transcript/`
- **Auth**: Optional (AllowAny)
- **Query**: `summary=1` — metadata only (`has_transcript`, `language`, `text_length`, `segment_count`, `updated_at`) for detail-page teasers
- **Response (full)**: `{ language, format, text_length, text, segments[], segment_count, updated_at }`
- **404** when the content has no transcript yet

### Upsert transcript
- **PUT** `/api/content/transcript-ingest/{content_id}/`
- **Auth**: Ingest API key
- **Body**: at least one of `parsed_plain`, `processed_plain`, `obsidian_markdown`; optional `source_subtitles`, `format` (`SRT`/`VTT`/`PLAIN`), `language`
- **Response**: `{ content_id, created, transcript }` (201 create / 200 update)

## Content — Transcript certification (Bitcoin OP_RETURN)

Anchor `ContentTranscript.text_hash` in a Bitcoin `OP_RETURN`. API prepares/lists
rows; broadcast is ops-only (`manage.py broadcast_transcript_anchor`).

Full contract: [transcript-anchor.md](../hackathon/transcript-anchor.md). Architecture:
[blockchain-integration.md](../architecture/blockchain-integration.md).

### Current anchor for transcript hash
- **GET** `/api/content/content_details/{content_id}/transcript/anchor/`
- **Auth**: Optional (`AllowAny`)
- **Response**: `{ content_id, has_transcript, current_text_hash, current_text_length, can_certify, anchor }`

### List anchors
- **GET** `/api/content/content_details/{content_id}/transcript/anchors/`
- **Auth**: Optional (`AllowAny`)
- **Response**: array of `TranscriptAnchorSerializer`

### Download certified text
- **GET** `/api/content/content_details/{content_id}/transcript/anchors/{anchor_id}/certified-text/`
- **Auth**: Optional (`AllowAny`)
- **Response**: `text/plain; charset=utf-8` attachment of the exact normalized snapshot; headers `X-Text-Hash`, `X-Expected-Text-Hash`, `X-Hash-Match`. **404** `certified_text_missing` when no snapshot was saved.

### Prepare pending anchor
- **POST** `/api/content/content_details/{content_id}/transcript/anchors/`
- **Auth**: Required (uploader or staff)
- **Body** (optional): `btc_network` (default `signet`), `op_return_prefix`, `ipfs_cid`
- **Response**: created anchor (**201**); **409** if current hash already anchored

## Content — Embedding ingest (external workers)

Machine-to-machine API for an external embed worker that upserts vectors to **Qdrant Cloud**. Sophia only stores `ContentTranscript.embedding_*` bookkeeping (no vectors in Postgres).

Full contract: [qdrant-embeddings.md](../operations/qdrant-embeddings.md).

Same auth as transcript ingest (`TRANSCRIPT_INGEST_API_KEY`).

### List embedding queue
- **GET** `/api/content/embedding-ingest/`
- **Auth**: Ingest API key
- **Query**: `topic_id`, `media_type`, `content_id`, `status` (comma-separated), `include_completed`, `limit`, `offset`
- **Default statuses**: `pending`, `stale`, `failed`
- **Response**: `{ count, limit, offset, include_completed, status_filter, topic_id, items[] }`
- **Item fields** include `topic_ids` and `topics: [{ id, title }, ...]` (empty if the content is not linked to a topic)

### List topics needing embeddings
- **GET** `/api/content/embedding-ingest/topics/`
- **Auth**: Ingest API key
- **Query**: `topic_id`, `media_type`, `status` (comma-separated), `include_completed`, `limit`, `offset`
- **Default statuses**: `pending`, `stale`, `failed`
- **Response**: `{ count, limit, offset, include_completed, status_filter, topic_id, items[] }`
- **Item**: `{ id, title, is_public, chat_enabled, matching_count, status_counts }`
- Topics with no matching VIDEO/AUDIO/TEXT transcripts are omitted. Ordered by `matching_count` desc, then `id`.
- Then fetch content with `GET /api/content/embedding-ingest/?topic_id={id}`

### Get embedding job detail
- **GET** `/api/content/embedding-ingest/{content_id}/`
- **Auth**: Ingest API key
- **Response**: `{ content, has_transcript, transcript }` — `transcript` includes `index_text` and `topic_ids` for workers
- **409** if the content has no transcript yet

### Ack embedding result
- **PUT** `/api/content/embedding-ingest/{content_id}/`
- **Auth**: Ingest API key
- **Body**: `status` = `indexed` | `failed` | `skipped`; for `indexed` require `embedding_model`, `embedding_dims`, `chunk_count` (optional `embedded_text_hash`, `embedded_at`); for `failed` require `embedding_error`
- **409** if `embedded_text_hash` ≠ current `text_hash`

### Topic RAG chat (consultations)
- **POST** `/api/content/topics/{topic_id}/chat/`
- **Auth**: Required (JWT). Guests cannot create consultations (**401**).
- **Body**: `{ "message": "…" }` (one independent consultation; no chat history)
- **Response** `201`: `{ id, topic_id, question, answer, sources[], created_at, daily_limit, daily_used, daily_remaining, tokens_url }`
- **429**: free-tier daily cap (`code=daily_consultation_limit`; default **3/day/user** across topics). Body includes `tokens_url` → `/profiles/my_profile?section=tokens` (buy ACBC tokens CTA; tokens do not raise the cap yet). Users on the staff unlimited allowlist get `daily_limit` / `daily_remaining` = `null` and are never blocked by this cap.
- **GET** `/api/content/topics/{topic_id}/chat/queries/` — current user's history (+ `daily_*` + `tokens_url`)
- **GET** `/api/content/topics/{topic_id}/chat/queries/{query_id}/` — one saved consultation
- **Note**: requires `Topic.chat_enabled=true` (else **403**). Toggle in topic edit, staff Consultas tab (`/dashboard/consultas`), or PATCH as creator/moderator/staff.
- Full contract: [topic-rag-chat.md](../operations/topic-rag-chat.md)

### Staff — topic consultations
- **GET** `/api/content/admin/topics/`
- **Auth**: Staff (`IsAdminUser`)
- **Query**: `consultation` = `visible` | `ready` | `on` | `no_embeddings` (legacy alias: `conversation`)
- **Response**: `{ count, consultation, results[] }` with `chat_enabled`, `chat_can_enable`, `indexed_transcript_count`
- UI: `/dashboard/consultas` — **Consultas con los archivos**

### Staff — unlimited consultation users
- **GET** `/api/content/admin/unlimited-consultation-users/`
- **POST** `/api/content/admin/unlimited-consultation-users/` — body `{ "user_id": <int>, "note"?: "…" }` → **201** (or **409** if already listed)
- **DELETE** `/api/content/admin/unlimited-consultation-users/{user_id}/` → **204**
- **Auth**: Staff (`IsAdminUser`)
- UI: `/dashboard/consultas` — **Usuarios sin límite diario**

## Topics — Timeline

Editorial timeline attached to a topic. One timeline per topic; entries are ordered and can link topic content.

### Get Topic Timeline
- **GET** `/api/content/topics/{topic_id}/timeline/`
- **Auth**: Required
- **Response**: Timeline object with `entries[]` (each entry has `title`, `description`, `start_date`, `end_date`, `order`, `contents[]`). Returns empty shell (`entries: []`) if no timeline exists yet.

### Create Timeline Entry
- **POST** `/api/content/topics/{topic_id}/timeline/`
- **Auth**: Required (topic creator or moderator)
- **Body**:
  ```json
  {
    "title": "Entry title",
    "description": "Optional narrative text",
    "start_date": "2008-10-31",
    "end_date": null,
    "contents": [
      { "content_id": 1, "order": 1 },
      { "content_id": 2, "order": 2 }
    ]
  }
  ```
- **Response**: Created entry (201)

### Update Timeline Entry
- **PATCH** `/api/content/topics/{topic_id}/timeline/{entry_id}/`
- **Auth**: Required (topic creator or moderator)
- **Body**: Partial entry fields (same shape as create)

### Delete Timeline Entry
- **DELETE** `/api/content/topics/{topic_id}/timeline/{entry_id}/`
- **Auth**: Required (topic creator or moderator)
- **Response**: 204 No Content

### Reorder Timeline Entries
- **POST** `/api/content/topics/{topic_id}/timeline/reorder/`
- **Auth**: Required (topic creator or moderator)
- **Body**: `{ "entry_ids": [3, 1, 2] }` — must include every entry ID in the desired order
- **Response**: `{ "message": "Timeline reordered successfully" }`

## Topics — Timeline entry content suggestions

Community proposals to link existing content to a **specific timeline entry** (reviewed by topic creator/moderators). Same content may appear on multiple entries.

Full spec: [topic-timeline-entry-content-suggestions.md](../architecture/topic-timeline-entry-content-suggestions.md).

### Create entry content suggestion
- **POST** `/api/content/topics/{topic_id}/timeline/{entry_id}/content-suggestions/create/`
- **Auth**: Required (not topic creator/moderator)
- **Body**: `{ "content_id": 101, "message": "optional note for moderators" }`
- **Response**: Created suggestion (201). Content must be in the topic or in the suggester's library.

### List entry content suggestions (topic)
- **GET** `/api/content/topics/{topic_id}/timeline-entry-content-suggestions/`
- **Auth**: Required
- **Query**: `status`, `entry_id`

### Accept / reject entry content suggestion
- **POST** `/api/content/topics/{topic_id}/timeline-entry-content-suggestions/{suggestion_id}/accept/`
- **POST** `/api/content/topics/{topic_id}/timeline-entry-content-suggestions/{suggestion_id}/reject/` — body `{ "rejection_reason": "..." }` (required)
- **Auth**: Topic creator or moderator

### Delete entry content suggestion
- **DELETE** `/api/content/topics/{topic_id}/timeline-entry-content-suggestions/{suggestion_id}/`
- **Auth**: Suggester only, `PENDING` only

### My entry content suggestions
- **GET** `/api/content/user/timeline-entry-content-suggestions/`
- **Auth**: Required
- **Query**: `status`, `topic_id`

## Events

### List Events
- **GET** `/api/events/`
- **Auth**: Optional
- **Query Params**: `page`, `page_size`, `upcoming`
- **Response**: Paginated list of events

### Create Event
- **POST** `/api/events/`
- **Auth**: Required
- **Body**: Event data (title, description, start_date, etc.)

### Get Event Detail
- **GET** `/api/events/{id}/`
- **Auth**: Optional
- **Response**: Event detail

### Update Event
- **PATCH** `/api/events/{id}/`
- **Auth**: Required (must be creator)

### Delete Event
- **DELETE** `/api/events/{id}/`
- **Auth**: Required (must be creator)

## Knowledge Paths

### List Knowledge Paths
- **GET** `/api/knowledge_paths/`
- **Auth**: Optional
- **Response**: List of knowledge paths

### Create Knowledge Path
- **POST** `/api/knowledge_paths/`
- **Auth**: Required
- **Body**: Knowledge path data

### Get Knowledge Path Detail
- **GET** `/api/knowledge_paths/{id}/`
- **Auth**: Optional
- **Response**: Knowledge path with nodes

### Update Knowledge Path
- **PATCH** `/api/knowledge_paths/{id}/`
- **Auth**: Required (must be creator)

### Vincent: read a knowledge path
- **GET** `/api/content/knowledge-path-ingest/{id}/`
- **Auth**: Vincent key (`X-Vincent-Key` or `Authorization: Bearer`). Not a user JWT.
- **Response**: Ordered nodes with transcript and embedding state. Each node includes `order`, `position`, and `estimated_minutes`.
- Full contract: [knowledge-path-ingest.md](knowledge-path-ingest.md)

### Vincent: edit a knowledge path
- **PATCH** `/api/content/agent/knowledge-paths/{id}/`
- **Auth**: `X-Vincent-Key` or `Authorization: Bearer` (`VINCENT_API_KEY`). A logged-in author without that key gets **403**.
- **Body** (partial; omitted fields stay as they are):
  - `title`, `description` — path text. Blank `description` clears it.
  - `node_ids` — every node id on this path, exactly once, first chapter first. Stored orders become `1..n` in that sequence. A partial list, a repeated id, or an id from another path returns **400** and writes nothing.
  - `nodes` — `[{ "id", "title"?, "description"?, "estimated_minutes"? }]`. `estimated_minutes` is a whole number from 1 to 43200, or `null` to clear it. `order` on a node is rejected; order changes only through `node_ids`.
- **Response**: same shape as the ingest GET, including the new order and timings.
- **400** when the body has no accepted fields, text is invalid, a timing is invalid, or `node_ids` is not the full set.
- **404** when the path id does not exist.
- Edits the live curriculum only. It does not publish or rewrite a snapshot.
- Full contract: [vincent-knowledge-path.md](vincent-knowledge-path.md)

## Book Clubs (Club de Lectura)

Full product docs: [book-clubs.md](../architecture/book-clubs.md).

### List / Create Clubs
- **GET** `/api/book_clubs/`
- **POST** `/api/book_clubs/` (staff)
- **Auth**: GET public/auth-aware; POST staff

### Club Detail / Update
- **GET/PATCH** `/api/book_clubs/{slug}/`
- **Auth**: Required; PATCH is restricted to Django staff/superusers

### Hub Payload
- **GET** `/api/book_clubs/{slug}/hub/`
- **Auth**: Member, guest token (`X-Book-Club-Guest`), or staff
- **Response**: Progress, next mission/event, open/past questions, `quick_links.topic_id`, etc.

### Mission Schedule
- **GET/PATCH** `/api/book_clubs/{slug}/mission-schedule/`
- **Auth**: Django staff/superusers
- **PATCH body**: `{ "releases": [{ "node_id": 1, "opens_at": "2026-07-20T18:00:00Z" }] }`
- Dates must follow node order; `null` (or no row) leaves a mission **open**.
  Set a future `opens_at` to lock it until that time.
- Knowledge Path and Node endpoints accept `?club={slug}` and return
  `club_opens_at` / `club_schedule_locked`. When a path is linked to a book
  club, the schedule is enforced for everyone (with or without `?club=`),
  except Django staff/superusers and the knowledge-path author.

### Join / Guest Access
- **POST** `/api/book_clubs/{slug}/join/`
- **POST** `/api/book_clubs/{slug}/guest-access/` — body `{ "email" }`
- **GET** `/api/book_clubs/invite-preview/?token=…` — preview público del invite (usado al completar cuenta)

### Membership Introduction (Preséntate)
- **GET/PATCH** `/api/book_clubs/{slug}/membership/introduction/`
- Writes `Profile.profile_description` / `external_url`; sets `intro_updated_at`
- Membership stores presentation state only; it has no per-club role

### Members
- **GET** `/api/book_clubs/{slug}/members/` — by default, only memberships with `intro_updated_at` set
- **Auth**: Club member or staff; only staff/superusers may use `?include_all=1` for the full roster

### Events
- **GET/POST** `/api/book_clubs/{slug}/events/`
- **DELETE** `/api/book_clubs/{slug}/events/` — body `{ "event_id": N }`
- **DELETE** `/api/book_clubs/{slug}/events/{link_id}/` — unlink by `BookClubEvent` id
- **Auth**: Members/guests/staff may list; link and unlink operations require staff/superuser

### Foro (Discussion Questions)
- **GET/POST** `/api/book_clubs/{slug}/discussion-questions/`
- **GET/PATCH/DELETE** `/api/book_clubs/{slug}/discussion-questions/{id}/`
- The course classroom uses the same model and UI: **GET/POST** `/api/payments/courses/{code}/discussion-questions/` and **GET/PATCH/DELETE** `/api/payments/courses/{code}/discussion-questions/{id}/`
- Answers: **GET/POST** `/api/comments/discussion-question/{id}/`
- Canonical frontend routes: `/club-de-lectura/{slug}/foro` and `/club-de-lectura/{slug}/foro/{id}`; old `/preguntas` routes redirect. Course routes: `/cursos/{code}/aula/foro` and `/cursos/{code}/aula/foro/{id}`
- Post-to-see: members (or enrolled students) receive no other answers until publishing their own; staff/superusers always see answers
- One active top-level answer per user; authors may edit/delete their own answer through **PATCH/DELETE** `/api/comments/{comment_id}/`
- Deleting the member's top-level answer makes it inactive and locks the other answers again

### Investigación
- Frontend route: `/club-de-lectura/{slug}/investigacion`
- Uses the club's linked `Topic` and existing Topic APIs (`/api/content/topics/{id}/basic/`, `…/timeline/`, `…/content/{media_type}/`), not a separate book-club media endpoint
- Shows VIDEO/IMAGE/AUDIO/TEXT counts and the timeline in read-only mode
- Topic and timeline data require authentication; guests are prompted to sign in or create an account

## Quizzes

### List Quizzes
- **GET** `/api/quizzes/`
- **Auth**: Optional
- **Response**: List of quizzes

### Create Quiz
- **POST** `/api/quizzes/`
- **Auth**: Required
- **Body**: Quiz data with questions

### Get Quiz Detail
- **GET** `/api/quizzes/{id}/`
- **Auth**: Optional
- **Response**: Quiz with questions

### Submit Quiz
- **POST** `/api/quizzes/{id}/submit/`
- **Auth**: Required
- **Body**: Answers
- **Response**: Score and results

## Comments

### List Comments
- **GET** `/api/comments/`
- **Auth**: Optional
- **Query Params**: `content_id`, `parent`
- **Response**: List of comments

### Create Comment
- **POST** `/api/comments/`
- **Auth**: Required
- **Body**: Comment text and content_id

### Update Comment
- **PATCH** `/api/comments/{id}/`
- **Auth**: Required (must be author)

### Delete Comment
- **DELETE** `/api/comments/{id}/`
- **Auth**: Required (must be author)

## Votes

### Vote on Content
- **POST** `/api/votes/`
- **Auth**: Required
- **Body**: `content_id`, `value` (-1, 0, or 1), `topic_id` (optional)
- **Response**: Updated vote count

### Get User Vote
- **GET** `/api/votes/?content_id={id}&topic_id={id}`
- **Auth**: Required
- **Response**: User's vote status

## Bookmarks

### List Bookmarks
- **GET** `/api/bookmarks/`
- **Auth**: Required
- **Response**: User's bookmarks

### Create Bookmark
- **POST** `/api/bookmarks/`
- **Auth**: Required
- **Body**: `content_id`

### Delete Bookmark
- **DELETE** `/api/bookmarks/{id}/`
- **Auth**: Required

## Messages

### List Conversations
- **GET** `/api/messages/`
- **Auth**: Required
- **Response**: List of message threads

### Get Conversation
- **GET** `/api/messages/{user_id}/`
- **Auth**: Required
- **Response**: Messages with specific user

### Send Message
- **POST** `/api/messages/`
- **Auth**: Required
- **Body**: `receiver_id`, `content`

## Certificates

### List Certificates
- **GET** `/api/certificates/`
- **Auth**: Required
- **Response**: User's certificates

### Request Certificate
- **POST** `/api/certificates/request/{path_id}/`
- **Auth**: Required
- **Body**: Certificate request data (`notes` optional)
- **Requirements**: Path must have `certificates_enabled`, requester must have path access, and requester must have **completed** the path (all nodes + perfect quiz scores). Otherwise `403` with `code: path_not_completed` (or `path_payment_required` / certificates disabled).

### Get Certificate Detail
- **GET** `/api/certificates/{id}/`
- **Auth**: Required (must be owner)

## Search

### Search Content
- **GET** `/api/search/`
- **Auth**: Optional
- **Query Params**: `q` (search query), `type`, `page`
- **Response**: Search results

## Notifications

Custom in-app notification API under profiles. See [Notifications (backend)](../backend/notifications.md) for the verb catalog and policies.

### List Notifications
- **GET** `/api/profiles/notifications/`
- **Auth**: Required
- **Query Params**: `show_all` (`true` to include read; default is unread only)
- **Response**: `{ "notifications": [...], "cleaned_up_count": N }`
- **Note**: Automatically deletes read notifications older than 30 days for the current user.

### Unread Count
- **GET** `/api/profiles/notifications/unread-count/`
- **Auth**: Required
- **Response**: `{ "unread_count": N }`

### Mark as Read
- **POST** `/api/profiles/notifications/{id}/mark-as-read/`
- **Auth**: Required

### Mark All as Read
- **POST** `/api/profiles/notifications/mark-all-as-read/`
- **Auth**: Required

## Payments

Checkout rails. Full setup: [payments/](../payments/README.md). Payphone card: [payphone-setup.md](../payments/payphone-setup.md). BCH self-custody: [bch-direct.md](../payments/bch-direct.md). NOWPayments: [nowpayments-setup.md](../payments/nowpayments-setup.md).

### Gateway status
- **GET** `/api/payments/status/`
- **Auth**: Public
- **Response**: `enabled`, `currencies`, `provider`, `bch_direct_enabled`, `bch_network`, `methods.nowpayments`, `methods.bch_direct`

### Event registration invoice (NOWPayments)
- **POST** `/api/payments/registration/{id}/` — registrant only
- **GET** `/api/payments/registration/{id}/list/` — registrant or event owner
- **Auth**: Required

### Knowledge-path purchase invoice (NOWPayments)
- **POST** `/api/payments/path-purchase/{id}/` — buyer only
- **GET** `/api/payments/path-purchase/{id}/list/` — buyer or path author
- **Auth**: Required

### Transcript-anchor request (NOWPayments)
- **POST** `/api/payments/anchor-request/{id}/` — requester only
- **GET** `/api/payments/anchor-request/{id}/list/` — requester or staff
- **Auth**: Required
- **Note**: Blocked while a non-expired BCH-direct order is `pending`.

### Transcript-anchor request (BCH directo)
- **GET** `/api/payments/anchor-request/{id}/bch/` — current order (`payment` may be `null`)
- **POST** `/api/payments/anchor-request/{id}/bch/` — create or reuse exact-amount order (requester only)
- **POST** `/api/payments/anchor-request/{id}/bch/verify/` — user-triggered on-chain match (`{}` auto address-scan; optional `{ "txid": "…" }` fallback)
- **Auth**: Required (requester; staff may GET/verify)

### Transcript-anchor request (platform tokens)
- **POST** `/api/payments/anchor-request/{id}/tokens/` — debit face-value tokens ($1 → 100 at `$0.01`/token), mark paid, and auto-broadcast OP_RETURN
- **Auth**: Required (requester only)
- Docs: [platform-tokens.md](../payments/platform-tokens.md)

### Platform token packages
- **GET** `/api/payments/token-packages/` — active SKUs
- **GET** `/api/payments/token-purchases/` — own purchases
- **POST** `/api/payments/token-purchases/` — `{ "package_id": N }` start a checkout
- **POST** `/api/payments/token-purchase/{id}/` — NOWPayments invoice (buyer only)
- **GET** `/api/payments/token-purchase/{id}/list/` — buyer or staff
- **GET/POST** `/api/payments/token-purchase/{id}/bch/` — BCH order
- **POST** `/api/payments/token-purchase/{id}/bch/verify/`
- **Auth**: Required
- Docs: [platform-tokens.md](../payments/platform-tokens.md)

### Payphone (Botón de pago)
- **POST** `/api/payments/payphone/` — `{ "kind", "purchaseId" }` create order (buyer only)
- **GET** `/api/payments/payphone/{id}/` — Payphone row for buyer/staff
- **GET** `/api/payments/payphone/return/` — browser return URL; confirms with Payphone then redirects to frontend (no JWT)
- Docs: [payphone-setup.md](../payments/payphone-setup.md)

### Payment detail / IPN
- **GET** `/api/payments/{id}/` — NOWPayments row; syncs with the provider
- **POST** `/api/payments/ipn/` — NOWPayments webhook (no JWT; HMAC `x-nowpayments-sig`)

## Interactive Documentation

For detailed request/response schemas and to test endpoints:

- **Swagger UI**: http://localhost:8000/swagger/
- **ReDoc**: http://localhost:8000/redoc/

## Related Documentation

- [Authentication](authentication.md)
- [API Examples](examples.md)
- [Error Handling](errors.md)
- [Payments](../payments/README.md)

