# OSR Education screenshot backend

A separate Cloudflare Worker and **private R2 bucket**. No D1 database, no connection to the student Learning Platform, and no public upload endpoint. A small versioned JSON manifest per application stores captions, ordering and publication state. Conditional R2 writes prevent lost edits. The public website uses the deployed Worker at https://osr-ed-screenshots.tjin-d5a.workers.dev.

## Deploy (from a terminal you already use with Cloudflare)

Requires Node.js 22+ and a Cloudflare account with R2 enabled. Do not enable public bucket access or a bucket public domain.

```sh
git clone https://github.com/osr-ed/osr-ed.github.io.git
cd osr-ed.github.io/screenshot-backend
node --test
npx wrangler@4 login
npx wrangler@4 r2 bucket create osr-ed-screenshots
npx wrangler@4 deploy
npx wrangler@4 secret put ADMIN_TOKEN
```

At the secret prompt enter a randomly generated secret (at least 32 characters; recommended: generate locally with `openssl rand -hex 32`). Keep it in your password manager, never GitHub or the website JavaScript. If a bucket already exists, verify it is private and dedicated to this project before using it. The admin API denies access until the secret is configured. Change ADMIN_ORIGINS in wrangler.json if the future administrator frontend moves to another exact origin. Do not include an origin wildcard. The public reads allow any origin and only return published content. For the initial owner-only UI, enter the token at runtime and hold it only in memory, never localStorage or source files. Before expanding to other administrators, add proper per-user sign-in and access controls (e.g. Cloudflare Access).

After deployment, Wrangler reports the actual Worker URL. Set BASE to that URL and check:

```sh
curl "$BASE/api/health"
curl "$BASE/api/galleries/practice-quizzes"
```

The public gallery should be empty initially. Confirm that an unauthenticated request to "$BASE/api/admin/galleries/practice-quizzes" returns 401, and that the bucket does not have public access. If necessary, use the Cloudflare dashboard to set up the Worker and its R2 binding manually.

## API contract v1

Paths are relative to the Worker URL. Admin routes require `Authorization: Bearer <secret>`. Browser requests from allowed admin origins support CORS. For every write, send `If-Match` with the ETag from the most recent admin gallery response (including quotes). For a new gallery the ETag is `"0"`. A 409 conflict means refresh and retry; missing revision returns 428.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | /api/health | Service health (does not verify storage) |
| GET | /api/galleries/:app | Published screenshots, in order |
| GET, HEAD | /api/images/:app/:id | Published image only |
| GET | /api/admin/apps | Allowed application slugs and limits |
| GET | /api/admin/galleries/:app | All screenshots including drafts, with ETag |
| POST | /api/admin/galleries/:app | Raw PNG/JPEG/WebP bytes, creates private draft |
| GET, HEAD | /api/admin/images/:app/:id | Authenticated preview |
| PATCH | /api/admin/galleries/:app/:id | Set title, caption, alt, published, reviewed |
| PUT | /api/admin/galleries/:app/order | JSON object { "ids": [all screenshot IDs in desired order] } |
| DELETE | /api/admin/galleries/:app/:id | Remove screenshot from gallery and delete object |

Upload sends the file itself as the request body, with the image's MIME type in Content-Type. Limit 10 MiB per image, 50 images per application. JSON mutations use application/json, max 16 KiB. IDs are generated server-side. Upload assigns the selected application; to move an image, upload it as a new draft to the other application, then remove the old one after reviewing. Replacement similarly uses a new draft. For previews, fetch the authenticated image as a Blob and use a temporary object URL, revoking it after use.

PATCH example:
```json
{"title":"Practice question","caption":"Students answer a question and review feedback.","alt":"Example practice question with answer choices","published":true,"reviewed":true}
```
Review must be confirmed explicitly when publishing or editing published metadata. Title, caption and alt text must be nonempty to publish. Set published:false to unpublish. Publication is not automatic on upload. Admin responses include a new ETag and items; public results include only id, title, caption, alt, and the absolute image URL (width/height null until dimensions are supported). No storage keys or secret values are exposed to visitors. Render text with textContent, not innerHTML.

Errors use {"error":{"code":"...","message":"..."}}. DELETE may return cleanupPending:true if storage deletion failed; the removed record is already inaccessible through the public API. A rare interrupted upload can leave an unreferenced private object; review private bucket objects against the manifests before manually cleaning them up. Do not apply a lifecycle deletion rule to all images.

## Privacy and publication

This is a public screenshot showcase, not a place for student records. Use demo or synthetic data and review every image and caption before publishing. Crop/redact sensitive content before uploading; export a clean image without EXIF or other metadata. The backend checks size and file signatures, not complete image decoding, embedded metadata, or the presence of identifying information. It does not automatically redact or re-encode images. Only PNG, JPEG and WebP are accepted; SVG and HTML are rejected. Unpublishing and deleting prevent future access through this API, but cannot recall copies visitors already saved.

## Administrator frontend

Visit https://osr-ed.github.io/admin/ and enter the administrator secret. The manager supports application selection, multi-file private uploads, authenticated previews, title/caption/alt editing, explicit review and publication, unpublishing, ordering and deletion. The secret is retained only in JavaScript memory, never stored in the browser or source code. Locking the manager or leaving the page clears it. Public galleries read only published items from the Worker; no Git commit is required to update screenshots. The administrator page itself is a public static shell; authorization is enforced by the Worker on every private request. The single secret is appropriate for the initial owner-only setup, not shared administrator accounts.

For a first smoke test, use a synthetic or redacted screenshot: upload, confirm it is absent on the public page, preview, enter metadata, review and publish, open the public application page, then unpublish and verify that the public image is no longer served. Repeat with a second image to verify ordering.

## Testing

`node --test` uses Node's built-in test runner with a mock R2 bucket. It exercises authentication, CORS, draft/publish lifecycle, validation, optimistic concurrency and ordering. Mock tests do not replace a real Worker/R2 smoke test. The owner deployed the Worker and verified health, public gallery reads, and unauthenticated admin rejection. The Node API tests passed in Codespaces. Authenticated browser acceptance testing remains required.
