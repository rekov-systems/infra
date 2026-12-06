# Rekov Ops

Rekov's single operational application: ITFlow's code and the ITFlow MCP server are copied into this repository and built together. Runtime deployment does not clone GitHub repositories or apply patches from a second repository.

The stack in `compose.yml` contains the PHP application, MariaDB, the scheduler, and its private MCP endpoint. JCFlow test and production credentials are entered from the Admin interface and stored encrypted by the MCP integration. JCFlow remains responsible for DIAN authorization, numbering, issuance status, CUFE/CUDE, and official XML/PDF artifacts. The upstream updater is disabled for this managed copy; upgrades will come from this repository's IaC deployment.

## First run

The initial admin is `ops@rekov.co`; `ITFLOW_ADMIN_PASSWORD` is used only on first boot. Infisical supplies the ITFlow API key, its credential decryption password, `MCP_API_KEY`, and ChatterMate's existing `CONVERSATION_SECRET_KEY` to the deployment workflow. The master key is used to derive the email-relay and short-lived MCP identity signing secret; only the derived secret reaches Rekov Ops, and the master key is not sent to that server. ChatterMate signs the backend-owned organization, channel, and session for each chat turn and sends that context only to the private Rekov Ops MCP endpoint. The token proves which conversation is calling, not that its visitor is verified: private records stay locked until the visitor verifies an email code against an ITFlow contact. The workflow stores application secrets as root-protected files and mounts them as Compose secrets. A separate `internal_jcflow_api_key` is generated once and stored on the server; it authorizes the Admin-to-JCFlow API only and is never registered with ChatterMate. JCFlow API keys remain in the Admin interface. Persistent volumes retain the database, uploaded files, generated config, MCP verification data, and JCFlow settings. The single Compose package is deployed through this repository's `Deploy Rekov Ops` GitHub Actions workflow. It targets `management.rekov.co`; it does not publish another application domain or clone upstream repositories. The first deployment still needs to run and pass validation before this is production-ready.

The application has no host-published port. The existing Caddy container routes `management.rekov.co` to the ITFlow container on the shared ChatterMate Docker network. The MCP has no public host port; ChatterMate joins that network and uses `http://rekov-ops-mcp:8700/mcp` with the MCP bearer key.

## Source and license

See [SOURCE_PROVENANCE.md](SOURCE_PROVENANCE.md). Source is vendored and independently modified here. There are no Git submodules, upstream remotes, deployment-time clones, or patch application steps.
The deployment builds `itflow/rekov-ops-source.tar.gz` from these vendored trees and serves it publicly from the login page as the AGPL corresponding-source offer. The bundle excludes secrets, user uploads, and runtime data.

The MCP's runtime and development dependencies are pinned with hashes in `mcp/requirements.lock` and `mcp/requirements-dev.lock`. Refresh them intentionally with `uv pip compile --python-version 3.12 --generate-hashes pyproject.toml -o requirements.lock` and the same command plus `--extra dev -o requirements-dev.lock`; the Docker build and CI install from these locks.

## Current status

The interface defaults to Spanish (Colombia); change it under Admin → Settings → Localization, independently of regional date/currency formatting. This revision applied the reviewed catalog to 71 static PHP templates and added 14 more reviewed labels across 6 templates; the regression suite now checks 347 Spanish cases. Localization is not yet complete: other system emails, unmapped UI, JavaScript-generated labels, help, and some validation messages still need review. Recurring services create drafts by default; each schedule can explicitly opt into idempotent JCFlow issuance in test or production, with production still behind the fiscal release gate. This is not a claim that every Colombian fiscal scenario is supported. See [the Colombia implementation plan](docs/COLOMBIA-READY.md) and the [functional audit](docs/AUDITORIA-FUNCIONAL.md). Do not use production mode until the JCFlow mapping has been validated against the relevant Colombian tax cases.
