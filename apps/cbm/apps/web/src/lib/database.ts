import postgres, { type Sql } from "postgres";

declare global {
  // eslint-disable-next-line no-var
  var __cbmSql: Sql | undefined;
}

export function databaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

export function getDatabase(): Sql | null {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return null;
  if (!globalThis.__cbmSql) {
    globalThis.__cbmSql = postgres(url, {
      max: 1,
      idle_timeout: 20,
      connect_timeout: 10,
      prepare: false,
      onnotice: () => undefined,
    });
  }
  return globalThis.__cbmSql;
}
