# Rekov internal PSA and billing runbook

## One deployment

- ITFlow: `https://management.rekov.co`, pinned upstream ITFlow on the existing
  OCI VM. This is the only ITFlow instance and its one internal database.
- ChatterMate stays at `https://support.rekov.co` with one Rekov customer agent.
- ITFlow MCP is one private container on ChatterMate's existing Docker network.
- JCFlow's test and production environments are options in ITFlow's JCFlow
  page, not separate Rekov sites or deployments.
- FreeITSM is retired after the ITFlow login health check; Rekov confirmed it
  contains no real data to migrate.

## Deployment order

1. Populate the Infisical values listed in `support/itflow-mcp/README.md` and
   the existing production workflow variables.
2. Run `Install ITFlow on Rekov OCI`. Confirm `management.rekov.co/login.php`
   loads. The workflow then removes the old FreeITSM containers, volumes, Caddy
   route, and its DNS record.
3. Sign into ITFlow as `ops@rekov.co`; create a narrowly scoped API key. Save
   both values from the dialog to Infisical as `ITFLOW_API_KEY` and
   `ITFLOW_API_KEY_PASSWORD`.
4. In Infisical, save the two values from ITFlow's API-key dialog as
   `ITFLOW_API_KEY` and `ITFLOW_API_KEY_PASSWORD`. `MCP_API_KEY` is the
   separate bearer key for ChatterMate. No generic intake client, conversation
   secret, or JCFlow credentials are required in Infisical. The workflow
   derives a domain-separated identity-signing key from `MCP_API_KEY` and
   connects the private Streamable HTTP MCP to the single Rekov agent.
5. In ITFlow → Admin → JCFlow DIAN, save the JCFlow test and production API key
   for each environment. JCFlow associates each key with its company; the MCP
   stores the company ID returned by JCFlow on each issued document. Keys are
   encrypted in the persistent MCP data volume. Validate test preview, sandbox
   issuance, status, and returned
   artifacts before using production. The page's environment selector switches
   immediately; no redeployment is needed.

## JCFlow workflow

ITFlow remains the source for quotes, service agreements, recurring invoice
schedules, draft invoices, line items, and payment records. Staff review the
invoice draft and use `Admin → JCFlow DIAN` to preview it. The
module passes an idempotent request to JCFlow; status polling writes the fiscal
result, CUFE/consecutive and available PDF/XML back into ITFlow. JCFlow remains
the source of issuer identity and DIAN configuration.

Supported document types are electronic invoice, credit note, and debit note.
Credit/debit notes require the JCFlow original document identifier and DIAN
reason code. Current mapping blocks discounts/credits and zero/exempt or
unrecognized taxes rather than guessing. These mappings should be expanded only
after testing the exact JCFlow API payload in its test environment.

## Scope and safety

The public Rekov agent can answer general service and knowledge questions without identity. ITFlow still contains all Rekov customers; there is no single-customer or generic intake record. Unverified users cannot access ITFlow records or create tickets. For private client status or ticket/task creation, ChatterMate sends a code to the email registered on the ITFlow contact. MCP verifies the code and derives the client on the server; the model cannot select a client ID. New tickets can be linked to a project after MCP confirms that project belongs to the verified client; tasks can only be added to tickets owned by that client. Public tools cannot modify projects. Customer-facing tools cannot issue fiscal documents or read finance/contract records. ITFlow's native payment recording
is used; there is no gateway adapter or card-data storage in this deployment.
