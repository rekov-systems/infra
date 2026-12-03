# Rekov ITFlow + JCFlow integration

ITFlow is Rekov's one internal PSA installation at `https://management.rekov.co`.
There is no second ITFlow staging site. The JCFlow admin module offers two
issuance environments in the same installation: JCFlow test (`sk_test_`, DIAN
sandbox) and JCFlow production (`sk_live_`, DIAN). Choosing an environment does
not create a second app, database, domain, or ITFlow deployment.

## Operations

Staff use ITFlow's native features for clients, projects, tasks, tickets,
contracts, quotes, recurring invoices, invoice line items, discounts, tax rates,
and payment recording. JCFlow stays the issuer of DIAN documents. The ITFlow
admin-only `JCFlow DIAN` page previews a draft invoice, lets authorized staff
choose an environment and document type, and records status, CUFE/consecutive,
PDF, and XML when JCFlow returns them. The same page stores the test/live API keys
encrypted; JCFlow associates each key with its company. The adapter reads
the company ID from JCFlow's issuance response and reuses it for status and
artifact requests. Production requires typing a confirmation
phrase after reviewing the exact preview. Credit/debit notes require the
original JCFlow document ID and DIAN reason code.

The adapter intentionally fails closed for unsupported mappings. Its current
invoice payload supports COP and recognized ITFlow tax names mapped to the
JCFlow/DIAN tax codes (IVA, INC/consumption, ICA). Zero-rate/exempt treatments,
discounts/credits, tax regimes not represented by these mappings, and payloads
that do not reconcile exactly are blocked. Those cases need a documented JCFlow
payload mapping and a test-environment response before being enabled. Quotes and
recurring invoices use ITFlow's native workflow; staff review the generated
invoice draft before fiscal issuance. ITFlow records payment status natively;
this integration does not add a payment gateway or card-data storage.

## ChatterMate and customer privacy

One Rekov ChatterMate agent connects to the `public` MCP profile. ITFlow keeps all Rekov customers; no single-customer intake ID is used. Unverified
visitors only receive knowledge-based public answers. All customer-specific
reads and ticket/task creation require email verification. ChatterMate signs the verified
conversation identity; the MCP resolves that email to the ITFlow contact and
applies the resulting client ID on the server. The LLM cannot choose a client
ID. Finance, invoice, contract, customer-list, and JCFlow tools are not exposed
to the public profile. The MCP key is held server-side in ChatterMate and is
never sent to the browser.

The email code uses the already-connected ChatterMate `contact@rekov.co` inbox;
no SMTP password is needed in Infisical. The MCP's verification state, JCFlow idempotency ledger, encrypted JCFlow keys,
and encryption key persist in its Docker volume. Preserve that volume in backups.

## Deployment

- `Install ITFlow on Rekov OCI` installs pinned upstream ITFlow and its
  admin-only JCFlow module at `management.rekov.co`. Only after its login health
  check succeeds does the workflow remove the empty FreeITSM runtime, its
  volumes, route, and `itsm.rekov.co` DNS record.
- `Deploy ITFlow MCP and JCFlow integration` builds one private MCP container
  on the existing ChatterMate Docker network. It exposes no public port; the
  host's loopback `127.0.0.1:8700` is used only by the ITFlow admin page.
- `Back up ITFlow` encrypts its database and files before uploading to R2.

After installing ITFlow, create a least-privilege API key in the ITFlow admin UI
and store both generated values as `ITFLOW_API_KEY` and
`ITFLOW_API_KEY_PASSWORD` in Infisical. Add the deployed MCP to the
Rekov agent's MCP tools using Streamable HTTP at
`http://rekov-itflow-mcp:8700/mcp`, with `Authorization: Bearer <MCP_API_KEY>`.
The ChatterMate backend's `ITFLOW_MCP_URL` must match this URL so it adds signed
identity context only to this connector.

## Infisical secrets

Required for ITFlow install: `ITFLOW_ADMIN_PASSWORD` and `MCP_API_KEY`.
Required for MCP deployment: `ITFLOW_API_KEY`, `ITFLOW_API_KEY_PASSWORD`, and
`MCP_API_KEY`. The MCP identity-signing key is derived from `MCP_API_KEY`.
JCFlow test/production API keys are
entered in ITFlow → Admin → JCFlow DIAN, encrypted in the persistent MCP volume,
and never placed in Infisical. The environment selector uses the saved key
immediately; changing environment or credentials does not require a deployment.
Infrastructure secrets (`OCI_NEXT_SSH_PRIVATE_KEY`, Cloudflare DNS token/zone,
Terraform R2 state access, and encrypted-backup settings) are already used by
the existing workflows. Do not put JCFlow issuer tax-profile data in ITFlow or
Infisical; JCFlow already owns it.
