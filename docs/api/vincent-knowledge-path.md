# Vincent knowledge-path edit

Machine contract for the local Vincent worker: read one knowledge path, then
put its chapters back in order and correct node text or estimated minutes.

The curriculum editor lists nodes by the stored `order` field. The number in a
title such as `Leccion 04` is not that position. Changing `estimated_minutes`
on the website does not rewrite `order`. When those positions are wrong,
Vincent sets the full sequence here instead of moving 33 rows with the up and
down arrows.

**Read**: `GET /api/content/knowledge-path-ingest/{knowledge_path_id}/`  
**Write**: `PATCH /api/content/agent/knowledge-paths/{knowledge_path_id}/`  
**Implementation**: `acbc_app/content/views_vincent_knowledge_path.py`  
**Auth**: [`VINCENT_API_KEY`](../deployment/environment-variables.md#vincent_api_key)

A user JWT is not accepted on the write route. The path author, logged in
without the Vincent key, gets **403**. Opening the URL in a browser without
the key returns **403**.

This write does **not** use `VINCENT_ACTOR_USER_ID`. The key may edit any
knowledge path the id points at.

Related:

- [Knowledge-path ingest](knowledge-path-ingest.md) — the read Vincent uses first
- [Vincent content catalog](vincent-content.md) — collection cards, not curricula

---

## Authentication

Same key as the other Vincent write routes. Set `VINCENT_API_KEY` on the
backend. If that variable is empty, Vincent falls back to
`TRANSCRIPT_INGEST_API_KEY`. If both are empty, the update returns **403**.
When `VINCENT_API_KEY` is set, the legacy ingest key is rejected.

Send one of:

```http
X-Vincent-Key: <VINCENT_API_KEY>
```

```http
Authorization: Bearer <VINCENT_API_KEY>
```

`X-Transcript-Ingest-Key` is accepted only while `VINCENT_API_KEY` is unset.

The read route still accepts the same key. See
[knowledge-path ingest](knowledge-path-ingest.md).

---

## Logged-in edits (not for Vincent)

The website uses the author's session, not the Vincent key:

| Method | Path | What it changes |
|--------|------|-----------------|
| `PUT` | `/api/knowledge_paths/{path_id}/` | Path fields for the author |
| `PUT` | `/api/knowledge_paths/{path_id}/nodes/{node_id}/` | One node's title, description, and `estimated_minutes` |
| `PUT` | `/api/knowledge_paths/{path_id}/nodes/reorder/` | Order, body `{ "node_orders": [{ "id", "order" }] }` |

`order` on a single node update is ignored. The reorder route is what the
editor's arrows call, one swap at a time.

---

## Read the current curriculum

`GET /api/content/knowledge-path-ingest/{knowledge_path_id}/`

Use `nodes[].id`, `nodes[].title`, `nodes[].order`, and
`nodes[].estimated_minutes`. `nodes[].position` is `1` for the first row in
that `order`. Sort the ids yourself from the chapter number in the title when
the stored order is wrong.

---

## Update the path

`PATCH /api/content/agent/knowledge-paths/{knowledge_path_id}/`

`Content-Type: application/json`. Partial update. Omitted fields stay as they
are. Unknown fields, including `is_visible`, `reference_price`, `author`, and
`content_profile_id`, are ignored. A body with none of the accepted fields
returns **400** `No hay campos para actualizar.`

| Field | Effect |
|-------|--------|
| `title` | Path title. Required text, at most 200 characters, when present. |
| `description` | Path description. Blank or `null` clears it. |
| `node_ids` | Every node id on this path, exactly once, first chapter first. Orders become `1..n` in that sequence. |
| `nodes` | List of node patches. Each object needs `id` plus at least one of `title`, `description`, `estimated_minutes`. |

`node_ids` must be the complete curriculum. A shorter list, a repeated id, or
an id from another path returns **400** and writes nothing. That is what keeps
a 33-chapter path from being left half-reordered.

`nodes[].order` is rejected. Order changes only through `node_ids`, so a
single-node patch cannot silently skip the rest of the curriculum.

`nodes[].estimated_minutes` is a whole number of minutes from 1 to 43200, or
`null` to clear it. `0` is rejected and the node is left unchanged.

Node `title` follows the same 200-character rule. Node `description` may be
blank.

The response is the same shape as the knowledge-path ingest GET, so the new
`order`, `position`, titles, and `estimated_minutes` are in that body.

This writes the live curriculum only. It does not publish a snapshot, and it
does not change a snapshot that was already stored.

### Put the chapters back in order

```bash
curl -s "https://academiablockchain.com/api/content/knowledge-path-ingest/1/" \
  -H "X-Vincent-Key: $VINCENT_API_KEY"

curl -s -X PATCH \
  "https://academiablockchain.com/api/content/agent/knowledge-paths/1/" \
  -H "X-Vincent-Key: $VINCENT_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "node_ids": [104, 101, 106],
    "nodes": [
      {"id": 104, "estimated_minutes": 60},
      {"id": 101, "estimated_minutes": 45}
    ]
  }'
```

`node_ids` in that example is the desired sequence: chapter 1's node id, then
chapter 2's, then chapter 3's. Send all 33 ids for a 33-node path. The
response `nodes` array is that sequence.

### Correct one timing without moving chapters

```bash
curl -s -X PATCH \
  "https://academiablockchain.com/api/content/agent/knowledge-paths/1/" \
  -H "X-Vincent-Key: $VINCENT_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"nodes": [{"id": 104, "estimated_minutes": 60}]}'
```

---

## Errors

| Status | When |
|--------|------|
| **200** | The path was updated. Body is the ingest detail. |
| **400** | Empty or useless body, invalid text, bad `estimated_minutes`, or `node_ids` that is not the full set of this path's nodes. Nothing is written. |
| **403** | Missing, empty, or wrong Vincent key. A logged-in author without the key gets this too. |
| **404** | No knowledge path with that id. |
| **415** | Body is not JSON. |
