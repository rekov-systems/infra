# Rekov infrastructure

## Target services

- `support.rekov.co` — ChatterMate on the existing Contabo VPS.
- `workspace.rekov.co` — Nextcloud Hub AIO on the existing Contabo VPS.
- `mail.rekov.co` — Stalwart on OCI. Its mail containers, mailbox data, SMTP/IMAP ports, DNS and configuration are outside this transition.
- ITFlow and its dedicated MCP integration are being permanently removed. No ITFlow data is to be backed up or moved.

## Current verified state — 17 December 2026

- Nextcloud AIO is running on Contabo; its application containers report healthy and `workspace.rekov.co` returns HTTP 200. Assistant, Calendar, Collectives, Deck, Forms, Tables, Approval, Group folders, Workflow, Office and Context Chat are enabled.
- ChatterMate is still serving from OCI. The last Contabo migration built x86_64 images successfully but stopped during preflight; public support DNS was not changed and the source stayed online. The next attempt must report and fix that preflight failure before cutover.
- Stalwart on OCI was observed healthy. No mail service configuration or mailbox data was changed during the failed attempt.
- ITFlow source code is removed from this repository. Its OCI deployment, volumes, dedicated MCP service and historical backup copies still require removal.
- Nextcloud Context Agent and an AI provider are not configured. Do not present AI actions as ready until configured and checked.

## Operating constraints

- Never stop or reconfigure the OCI mail service as part of the application migration.
- Keep Nextcloud and ChatterMate on Contabo; do not leave ChatterMate on OCI as the final state.
- Do not create an ITFlow backup or copy its data to another host.
- Use the existing Contabo VPS and its Cloudflare Tunnel; preserve unrelated routes and services.
