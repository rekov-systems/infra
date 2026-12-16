# Rekov Ops

Rekov's single operational application: ITFlow's code and the ITFlow MCP server are copied into this repository and built together. Runtime deployment does not clone GitHub repositories or apply patches from a second repository.

The stack in `compose.yml` contains the PHP application, MariaDB, the scheduler, and its private MCP endpoint. Rekov Ops manages customer, project, quote, contract, service, internal billing, expense, receivable and payment records. It does not issue or validate fiscal documents. Documents issued outside the application can be entered manually against a client or internal billing record. The upstream updater is disabled for this managed copy; upgrades come from this repository's deployment workflow.

## First run

The initial admin is `ops@rekov.co`; `ITFLOW_ADMIN_PASSWORD` is used only on first boot. Infisical supplies the ITFlow API key, its credential decryption password, `MCP_API_KEY`, and the existing `CONVERSATION_SECRET_KEY`. Both deployment workflows derive one dedicated short-lived MCP identity/email-relay secret from that master key and install the same derived value into ChatterMate and Rekov Ops; the master key is not sent to the Rekov Ops server, and ChatterMate's own conversation/session signing secret is left unchanged. ChatterMate signs the backend-owned organization, channel, and session for each chat turn and sends that context only to the private Rekov Ops MCP endpoint. The token proves which conversation is calling, not that its visitor is verified: private records stay locked until the visitor verifies an email code against an ITFlow contact. Persistent volumes retain the database, uploaded files, generated config, and MCP verification data. Historical fiscal metadata from an earlier implementation is retained on existing installations and copied to the manual external-document register when possible; it is marked unverified and is never revalidated by Rekov Ops. The single Compose package is deployed through this repository's `Deploy Rekov Ops` GitHub Actions workflow. It targets `management.rekov.co`; it does not publish another application domain or clone upstream repositories. Deployment run `47722909466` completed on 6 December 2026, Colombia time (7 December UTC), and the login route returned HTTP 200. A full application-backup restore round trip passed locally against disposable MariaDB 10.11 and a test upload; restoring a backup from the deployed installation and verifying its real records are still pending.

The application has no host-published port. The existing Caddy container routes `management.rekov.co` to the ITFlow container on the shared ChatterMate Docker network. The MCP has no public host port; ChatterMate joins that network and uses `http://rekov-ops-mcp:8700/mcp` with the MCP bearer key.

## Source and license

See [SOURCE_PROVENANCE.md](SOURCE_PROVENANCE.md). Source is vendored and independently modified here. There are no Git submodules, upstream remotes, deployment-time clones, or patch application steps.
The deployment builds `itflow/rekov-ops-source.tar.gz` from these vendored trees and serves it publicly from the login page as the AGPL corresponding-source offer. The bundle excludes secrets, user uploads, and runtime data.

The MCP's runtime and development dependencies are pinned with hashes in `mcp/requirements.lock` and `mcp/requirements-dev.lock`. Refresh them intentionally with `uv pip compile --python-version 3.12 --generate-hashes pyproject.toml -o requirements.lock` and the same command plus `--extra dev -o requirements-dev.lock`; the Docker build and CI install from these locks.

## Current status

The interface defaults to Spanish (Colombia). Administrators can change the UI language separately from regional date, number, currency, and timezone formatting. Quote acceptance and localized client-facing quote pages are implemented. The UTF-8 modal regression check covers dynamically loaded accents/ñ. Localization is partial: system emails, unmapped UI, JavaScript labels, help and validation copy still need review. Recurring billing creates internal administrative records only. See [the Colombia implementation status](docs/COLOMBIA-READY.md) and [the functional audit](docs/AUDITORIA-FUNCIONAL.md).
