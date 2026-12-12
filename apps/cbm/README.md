# CBM Platform

Monorepo: multi-line CBM calculator and 3D load planner.

## Commands

```bash
pnpm install
pnpm dev
pnpm test
```

## Local development and storage

The planner, CBM calculator, pallet tools, shared-link guest flow, and browser-local project records work without a database. Guest workspace access is issued through `/login` and signed with `SESSION_SECRET`; account login, cross-device project sync, and account-linked tariff scenarios also require PostgreSQL and the same secret in `apps/web/.env.local`. For local development, start the included database and copy the example settings:

```bash
docker compose up -d db
cp apps/web/.env.example apps/web/.env.local
openssl rand -base64 48
```

Replace `SESSION_SECRET` in `apps/web/.env.local` with the generated value, then run `pnpm dev`. The compose database password is for local development only. The database user must be allowed to create the app tables on first use. Without both settings, `/api/auth` reports `configured: false`, and account-backed project endpoints return HTTP 503; browser-local records remain available. See [docs/persistence.md](docs/persistence.md) for local storage behavior.

## Apps

- `apps/web` — `/cbm-calculator`, `/planner`, `/dashboard`, share links via `/api/share`

## Project status and completion criteria

See [docs/parity/PROJECT-STATUS.md](docs/parity/PROJECT-STATUS.md) for the end goal, local run status, implemented areas, and open audit items. Detailed feature evidence remains in [docs/parity/ledger.csv](docs/parity/ledger.csv).
