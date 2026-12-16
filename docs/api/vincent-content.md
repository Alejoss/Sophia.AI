# Vincent content catalog

Machine contract for the local Vincent worker: find the ids inside a collection,
then correct a card's thumbnail, display text, the shared creation date
(`authored_on`), and the shared playback length (`duration_ms`).

**Implementation**: `acbc_app/content/views_vincent_catalog.py`  
**Auth**: [`VINCENT_API_KEY`](../deployment/environment-variables.md#vincent_api_key)

A user JWT is not accepted on the update route. Opening it in a browser without
the Vincent key returns **403**.

Related:

- [Knowledge-path ingest](knowledge-path-ingest.md) — read path nodes, not collections
- [Vincent knowledge-path edit](vincent-knowledge-path.md) — reorder a curriculum and edit node timings
- [Transcript ingest](transcript-ingest.md) — transcript text, not card metadata

---

## Authentication

Set `VINCENT_API_KEY` on the backend. If that variable is empty, Vincent falls
back to `TRANSCRIPT_INGEST_API_KEY`. If both are empty, the update returns **403**.
When `VINCENT_API_KEY` is set, the legacy ingest key is rejected.

Send one of:

```http
X-Vincent-Key: <VINCENT_API_KEY>
```

```http
Authorization: Bearer <VINCENT_API_KEY>
```

`X-Transcript-Ingest-Key` is accepted only while `VINCENT_API_KEY` is unset.

This update does **not** use `VINCENT_ACTOR_USER_ID`. That setting is only the
user who owns files Vincent publishes into a topic. The catalog update may
change any content profile the id points at.

---

## Finding ids

`GET /api/content/collections/{collection_id}/content/`

This is the site's collection listing. It does **not** read `X-Vincent-Key`.

| Collection | Who can read it |
|------------|-----------------|
| Public (`is_public`) | Anyone, including Vincent with no header |
| Private | The owner's user session only. Anyone else, including Vincent's key, gets **404** |

Query parameters:

| Param | Values | Default |
|-------|--------|---------|
| `page` | 1-based | `1` |
| `page_size` | 1–100 | `12` |
| `search` | matches title, author, personal note, original title, original author | empty |
| `sort` | `name` or `date` | `date` |
| `order` | `asc` or `desc` | `desc` |

Omitting `sort` and `order` returns the newest card date first.
`sort=name` is case-insensitive and uses the card title (profile title, then
original title). `sort=date` uses `authored_on`, then the calendar day of
`created_at`, then the calendar day of the file's `uploaded_at`. An unknown
`sort` or `order` returns **400**.

Follow `current_page` until it equals `total_pages`. `count` is the full
filtered size, not the page size.

### Example

```bash
curl -s "https://academiablockchain.com/api/content/collections/2/content/?page=1&page_size=100&search=atlas&sort=name&order=asc"
```

### Response `200`

```json
{
  "count": 48,
  "current_page": 1,
  "total_pages": 1,
  "results": [
    {
      "id": 501,
      "title": "La rebelión de Atlas",
      "author": "Ayn Rand",
      "personal_note": "",
      "thumbnail": "https://…/cover.jpg",
      "thumbnail_preview": "https://…/preview.webp",
      "user": 4,
      "created_at": "2026-01-15T18:04:11Z",
      "content": {
        "id": 88,
        "media_type": "TEXT",
        "original_title": "Atlas Shrugged",
        "created_at": "2026-01-15T18:04:11Z",
        "authored_on": null,
        "duration_ms": null,
        "uploaded_by": 4,
        "file_details": {
          "uploaded_at": "2026-01-15T18:04:12Z"
        }
      }
    }
  ]
}
```

Ids the update needs:

| Field | Use |
|-------|-----|
| `results[].id` | Content profile id. This is the path id for the Vincent update. The thumbnail, title, author, and note belong to this profile. |
| `results[].content.id` | Shared content id. `authored_on` is stored here and is the same for every profile of that content. |
| `results[].user` | Owner of this profile. |
| `results[].content.authored_on` | Current creation date, `YYYY-MM-DD` or `null`. |
| `results[].content.duration_ms` | Playback length in milliseconds, or `null` when it has not been recorded. |

A blank profile title in storage is returned as `original_title`. Hidden items
(`is_visible` false) appear only for the collection owner.

---

## Logged-in edits (not for Vincent)

These are the routes the website uses. They require a user session. The Vincent
key does not authenticate them.

| Method | Path | What it changes |
|--------|------|-----------------|
| `PATCH` | `/api/content/content-profiles/{content_profile_id}/` | The **logged-in owner's** profile: `title`, `author`, `personal_note`, `thumbnail` (multipart, max 3 MB), `is_visible`, `is_producer`. Does not change `authored_on`. |
| `PUT` | `/api/content/content_update/{content_id}/` | Shared content fields. `authored_on` is `YYYY-MM-DD` or `null`, and only the original uploader (or staff) may set it. Source fields (`original_title`, `original_author`, `url`, `media_type`, subtitle flags) stay locked once another user has the content. |

Hiding a profile (`is_visible: false`) requires `is_producer: true` on that
profile, including on the Vincent update below. Neither of these routes writes
`duration_ms`.

---

## Publishing new topic content (not an update)

Vincent can create content, not revise a collection card, with:

- `POST /api/content/agent/topics/{topic_id}/upload/presign/`
- `POST /api/content/agent/topics/{topic_id}/upload/confirm/`

Same `X-Vincent-Key`. The actor user (`VINCENT_ACTOR_USER_ID`, default `2`)
must be the topic creator or a moderator. Confirm returns `content_id` and
`content_profile_id`. It does not set `authored_on` or a thumbnail, and it does
not put the file in a named collection.

---

## Update a content profile

`PATCH /api/content/agent/content-profiles/{content_profile_id}/`

Partial update. Omitted fields stay as they are. Unknown fields, including
`media_type`, `url`, and `uploaded_by`, are ignored. A body with none of the
accepted fields returns **400** `No hay campos para actualizar.`

The key may update a profile that belongs to any user. `authored_on`,
`duration_ms`, `original_title`, and `original_author` are on the shared
content row, so a change is visible from every library that has that content.

### Accepted fields

| Field | Where it is stored | Notes |
|-------|--------------------|-------|
| `title` | Profile | Card title. `null` or `""` clears it. Max 255 characters. |
| `author` | Profile | Card author. `null` or `""` clears it. Max 255 characters. |
| `personal_note` | Profile | `null` clears it. |
| `thumbnail` | Profile | Image file, max 3 MB. JSON `null` or `""` removes it. A non-file string is **400**. |
| `is_visible` | Profile | `false` is **403** unless this profile is (or is being set as) the producer. |
| `is_producer` | Profile | Boolean. |
| `authored_on` | Content | `YYYY-MM-DD`. `null` or `""` clears it. Any other text is **400**. |
| `duration_ms` | Content | Playback length in whole milliseconds. `1259000` is 20 minutes and 59 seconds. `null` or `""` clears it. Decimals, negative numbers, and other text are **400**. When set, cards and the player show it. |
| `original_title` | Content | Shared title. Blank clears it. Max 255 characters. |
| `original_author` | Content | Shared author. Blank clears it. Max 255 characters. |

This route does not replace the file, change `url`, change `media_type`, move
the profile to another collection, or change who owns the profile.

### JSON example

```bash
curl -s -X PATCH \
  "https://academiablockchain.com/api/content/agent/content-profiles/501/" \
  -H "X-Vincent-Key: $VINCENT_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"title":"La rebelión de Atlas","author":"Ayn Rand","authored_on":"1957-10-10","duration_ms":1259000}'
```

Clear the date and the duration:

```bash
curl -s -X PATCH \
  "https://academiablockchain.com/api/content/agent/content-profiles/501/" \
  -H "X-Vincent-Key: $VINCENT_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"authored_on":null,"duration_ms":null}'
```

### Thumbnail example

Send the image as multipart. Other accepted fields may be in the same request.

```bash
curl -s -X PATCH \
  "https://academiablockchain.com/api/content/agent/content-profiles/501/" \
  -H "X-Vincent-Key: $VINCENT_API_KEY" \
  -F "thumbnail=@cover.jpg" \
  -F "author=Ayn Rand"
```

Remove the thumbnail:

```bash
curl -s -X PATCH \
  "https://academiablockchain.com/api/content/agent/content-profiles/501/" \
  -H "X-Vincent-Key: $VINCENT_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"thumbnail":null}'
```

### Response `200`

`ContentProfileSerializer`: profile id, title, author, note, thumbnail URLs,
visibility, and nested `content` (including `authored_on`, `duration_ms`,
`original_title`, and `original_author`).

### Errors

| Status | When |
|--------|------|
| **400** | Invalid `authored_on` or `duration_ms`, thumbnail over 3 MB or not an image, text over 255 characters, thumbnail sent as a plain string, or no accepted field in the body. |
| **403** | Missing, empty, or wrong Vincent key. Also hiding a profile that is not the producer. |
| **404** | No content profile with that id. |

An invalid `authored_on` or `duration_ms` does not save the other fields in the same request.
