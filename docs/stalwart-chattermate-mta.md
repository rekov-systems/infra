# Stalwart MTA Hook support for ChatterMate

The source patch is [overlays/chattermate/stalwart-mta.patch](../overlays/chattermate/stalwart-mta.patch). It targets the exact public source revision declared by both running ChatterMate 1.0.35 images: `chattermate/chattermate.chat` commit `0b0153463d6a3206a7fb88fd7c21ab6d33bd2fe9`. The running image labels and runtime logs identify the current deployment as the public Community build; the Enterprise submodules are not active there.

The patch adds `/api/v1/webhooks/email/stalwart/{account_id}`. It validates the per-inbox Bearer token, accepts only Stalwart's DATA-stage request, parses envelope recipients, RFC message headers, text and HTML MIME parts, threading headers, and attachments. Messages are committed to a PostgreSQL queue before the endpoint returns `{"action":"accept"}`. A polling task in the existing backend processes the queue asynchronously and retries failures with backoff. The existing email channel pipeline sends replies using the SMTP credentials of the matched inbox. After Stalwart accepts the SMTP delivery, ChatterMate imports that same MIME message into the Stalwart Sent mailbox through JMAP. This archival step is idempotent by Message-ID and best-effort: a JMAP outage is logged but does not trigger a duplicate customer email. Existing provider webhooks remain unchanged.

The Email integrations UI displays the endpoint and token only to organization managers. Stalwart must call it at DATA with Bearer authentication. Keep **TempFail on Error enabled**: if ChatterMate cannot durably accept a message, Stalwart should return a temporary SMTP failure and retry instead of silently skipping the hook. Leave **Allow Invalid Certs** disabled.

## Deployment

Run **Deploy ChatterMate Stalwart MTA support** in GitHub Actions. The workflow fetches the pinned source without private submodules, applies this patch, runs the targeted backend tests and frontend tests/type check, then stages the tested source on the existing OCI VM. It verifies the live image revision before rebuilding. Docker builds the backend and frontend locally on that VM; the original `chattermate/*:latest` images and database remain untouched. Only the existing ChatterMate backend/frontend and workers are recreated. Health checks and the OpenAPI route check must pass or the previous Compose file and images are restored.

No changes are made to Cloudflare DNS, Contabo, ITFlow, Stalwart, or the existing data volumes. The workflow adds no service or container.
