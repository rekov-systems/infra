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
3. Sign into ITFlow as `ops@rekov.co`; create a narrowly scoped API key and add
   it to Infisical as `ITFLOW_API_KEY`.
4. Set `ITFLOW_PUBLIC_INTAKE_CLIENT_ID` to the internal generic support-intake
   client ID used for anonymous new tickets. Existing private records still
   require email verification.
5. Run `Deploy ITFlow MCP and JCFlow integration`. Connect its Streamable HTTP
   MCP URL to the single Rekov agent in ChatterMate using the Infisical
   `MCP_API_KEY` as a bearer header.
6. Configure test JCFlow credentials and validate invoice preview, sandbox
   issuance, status, and returned artifacts. Add live credentials only after
   sandbox acceptance.

## JCFlow workflow

ITFlow remains the source for quotes, service agreements, recurring invoice
schedules, draft invoices, line items, and payment records. Staff review the
invoice draft and use `Admin → Integrations → JCFlow DIAN` to preview it. The
module passes an idempotent request to JCFlow; status polling writes the fiscal
result, CUFE/consecutive and available PDF/XML back into ITFlow. JCFlow remains
the source of issuer identity and DIAN configuration.

Supported document types are electronic invoice, credit note, and debit note.
Credit/debit notes require the JCFlow original document identifier and DIAN
reason code. Current mapping blocks discounts/credits and zero/exempt or
unrecognized taxes rather than guessing. These mappings should be expanded only
after testing the exact JCFlow API payload in its test environment.

## Scope and safety

The public Rekov agent can answer general service questions without identity.
For private client status, ChatterMate sends an email code to the ITFlow contact;
MCP verifies the code and derives the allowed client on the server. The model
cannot select another customer's ID. Customer-facing tools cannot issue fiscal
documents or read finance/contract records. ITFlow's native payment recording
is used; there is no gateway adapter or card-data storage in this deployment.
