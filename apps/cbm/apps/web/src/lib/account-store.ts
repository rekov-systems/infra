import { createHash, createHmac, randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from "crypto";
import type { Sql } from "postgres";
import { getDatabase } from "@/lib/database";
import type { SavedFreightQuote } from "@/lib/freight-quotes";

function scrypt(password: string, salt: Buffer, keyLength: number, options: { N: number; r: number; p: number; maxmem: number }) {
  return new Promise<Buffer>((resolve, reject) => scryptCallback(password, salt, keyLength, options, (error, key) => error ? reject(error) : resolve(key as Buffer)));
}
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
let schemaPromise: Promise<void> | undefined;

export interface AccountUser { id: string; email: string }
export interface CloudProject { id: string; name: string; tags: string[]; customer?: string; updatedAt: number; payload: string }
export interface CloudTariffScenario { id: string; mode: "sea" | "air" | "road" | "rail"; label: string; ratePerWM: number; rateBasis: "wm" | "chargeable_kg"; divisor: number; currency: string; savedAt: number; validFrom?: string; validTo?: string }
export type CloudFreightQuote = SavedFreightQuote;

function db(): Sql {
  const sql = getDatabase();
  if (!sql) throw new Error("ACCOUNT_STORAGE_UNAVAILABLE");
  if ((process.env.SESSION_SECRET ?? "").length < 32) throw new Error("SESSION_SECRET_NOT_CONFIGURED");
  return sql;
}

async function ensureTables(sql: Sql) {
  schemaPromise ??= Promise.all([
    sql`CREATE TABLE IF NOT EXISTS cbm_users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, created_at BIGINT NOT NULL)`,
    sql`CREATE TABLE IF NOT EXISTS cbm_sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES cbm_users(id) ON DELETE CASCADE, created_at BIGINT NOT NULL, expires_at BIGINT NOT NULL)`,
    sql`CREATE INDEX IF NOT EXISTS cbm_sessions_user_idx ON cbm_sessions (user_id)`,
    sql`CREATE TABLE IF NOT EXISTS cbm_cloud_projects (user_id TEXT NOT NULL REFERENCES cbm_users(id) ON DELETE CASCADE, project_id TEXT NOT NULL, name TEXT NOT NULL, tags JSONB NOT NULL DEFAULT '[]'::jsonb, customer TEXT, updated_at BIGINT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY (user_id, project_id))`,
    sql`CREATE TABLE IF NOT EXISTS cbm_auth_attempts (attempt_key TEXT PRIMARY KEY, window_start BIGINT NOT NULL, attempts INTEGER NOT NULL)`,
    sql`CREATE TABLE IF NOT EXISTS cbm_tariff_scenarios (user_id TEXT NOT NULL REFERENCES cbm_users(id) ON DELETE CASCADE, scenario_id TEXT NOT NULL, mode TEXT NOT NULL, label TEXT NOT NULL, rate_per_wm DOUBLE PRECISION NOT NULL, rate_basis TEXT NOT NULL, divisor DOUBLE PRECISION NOT NULL, currency TEXT NOT NULL, saved_at BIGINT NOT NULL, PRIMARY KEY (user_id, scenario_id))`,
    sql`CREATE TABLE IF NOT EXISTS cbm_freight_quotes (user_id TEXT NOT NULL REFERENCES cbm_users(id) ON DELETE CASCADE, quote_id TEXT NOT NULL, quote JSONB NOT NULL, saved_at BIGINT NOT NULL, PRIMARY KEY (user_id, quote_id))`,
  ]).then(async () => {
    await sql`ALTER TABLE cbm_tariff_scenarios ADD COLUMN IF NOT EXISTS valid_from DATE`;
    await sql`ALTER TABLE cbm_tariff_scenarios ADD COLUMN IF NOT EXISTS valid_to DATE`;
  }).then(() => undefined).catch((error) => { schemaPromise = undefined; throw error; });
  await schemaPromise;
}

function digestToken(token: string) { return createHash("sha256").update(token).digest("hex"); }
function rateKey(value: string) { return createHmac("sha256", process.env.SESSION_SECRET!).update(value).digest("hex"); }

async function checkRateLimit(sql: Sql, key: string, limit: number) {
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const [row] = await sql`
    INSERT INTO cbm_auth_attempts (attempt_key, window_start, attempts)
    VALUES (${rateKey(key)}, ${now}, 1)
    ON CONFLICT (attempt_key) DO UPDATE SET
      window_start = CASE WHEN cbm_auth_attempts.window_start <= ${now - windowMs} THEN ${now} ELSE cbm_auth_attempts.window_start END,
      attempts = CASE WHEN cbm_auth_attempts.window_start <= ${now - windowMs} THEN 1 ELSE cbm_auth_attempts.attempts + 1 END
    RETURNING attempts
  `;
  return Number(row?.attempts ?? limit + 1) <= limit;
}

function dateColumn(value: unknown): string | undefined {
  if (!value) return undefined;
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
}

export async function registerAccount(email: string, password: string, rateIdentity: string) {
  const sql = db(); await ensureTables(sql);
  if (!await checkRateLimit(sql, `register:${rateIdentity}`, 5)) throw new Error("AUTH_RATE_LIMITED");
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }) as Buffer;
  const encoded = `scrypt$16384$8$1$${salt.toString("hex")}$${key.toString("hex")}`;
  const id = randomUUID();
  const [row] = await sql`INSERT INTO cbm_users (id, email, password_hash, created_at) VALUES (${id}, ${email}, ${encoded}, ${Date.now()}) ON CONFLICT (email) DO NOTHING RETURNING id, email`;
  if (!row) throw new Error("AUTH_INVALID_CREDENTIALS");
  return { id: String(row.id), email: String(row.email) };
}

export async function authenticateAccount(email: string, password: string, rateIdentity: string) {
  const sql = db(); await ensureTables(sql);
  if (!await checkRateLimit(sql, `login:${rateIdentity}:${email}`, 10)) throw new Error("AUTH_RATE_LIMITED");
  const [row] = await sql`SELECT id, email, password_hash FROM cbm_users WHERE email = ${email} LIMIT 1`;
  const stored = String(row?.password_hash ?? "");
  const [algorithm, n, r, p, saltHex, expectedHex] = stored.split("$");
  let valid = false;
  if (algorithm === "scrypt" && n === "16384" && r === "8" && p === "1" && /^[a-f0-9]{32}$/.test(saltHex ?? "") && /^[a-f0-9]{128}$/.test(expectedHex ?? "")) {
    const actual = await scrypt(password, Buffer.from(saltHex, "hex"), 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }) as Buffer;
    valid = timingSafeEqual(actual, Buffer.from(expectedHex, "hex"));
  } else {
    // Equalize the expensive password check for unknown accounts.
    await scrypt(password, Buffer.alloc(16), 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  }
  if (!row || !valid) throw new Error("AUTH_INVALID_CREDENTIALS");
  return { id: String(row.id), email: String(row.email) };
}

export async function createAccountSession(userId: string) {
  const sql = db(); await ensureTables(sql);
  const token = randomBytes(32).toString("base64url");
  const now = Date.now(); const expiresAt = now + SESSION_TTL_MS;
  await sql`INSERT INTO cbm_sessions (token_hash, user_id, created_at, expires_at) VALUES (${digestToken(token)}, ${userId}, ${now}, ${expiresAt})`;
  return { token, expiresAt };
}

export async function findAccountSession(token: string): Promise<AccountUser | null> {
  const sql = db(); await ensureTables(sql);
  const now = Date.now();
  const [row] = await sql`SELECT u.id, u.email FROM cbm_sessions s JOIN cbm_users u ON u.id = s.user_id WHERE s.token_hash = ${digestToken(token)} AND s.expires_at > ${now} LIMIT 1`;
  if (!row) return null;
  return { id: String(row.id), email: String(row.email) };
}

export async function revokeAccountSession(token: string) {
  const sql = db(); await ensureTables(sql);
  await sql`DELETE FROM cbm_sessions WHERE token_hash = ${digestToken(token)}`;
}

export async function listCloudProjects(userId: string): Promise<CloudProject[]> {
  const sql = db(); await ensureTables(sql);
  const rows = await sql`SELECT project_id, name, tags, customer, updated_at, payload FROM cbm_cloud_projects WHERE user_id = ${userId} ORDER BY updated_at DESC LIMIT 1000`;
  return rows.map((row) => ({ id: String(row.project_id), name: String(row.name), tags: Array.isArray(row.tags) ? row.tags as string[] : [], customer: row.customer == null ? undefined : String(row.customer), updatedAt: Number(row.updated_at), payload: String(row.payload) }));
}

export async function getCloudProject(userId: string, projectId: string): Promise<CloudProject | null> {
  const sql = db(); await ensureTables(sql);
  const [row] = await sql`SELECT project_id, name, tags, customer, updated_at, payload FROM cbm_cloud_projects WHERE user_id = ${userId} AND project_id = ${projectId} LIMIT 1`;
  if (!row) return null;
  return { id: String(row.project_id), name: String(row.name), tags: Array.isArray(row.tags) ? row.tags as string[] : [], customer: row.customer == null ? undefined : String(row.customer), updatedAt: Number(row.updated_at), payload: String(row.payload) };
}

export async function deleteCloudProject(userId: string, projectId: string): Promise<boolean> {
  const sql = db(); await ensureTables(sql);
  const rows = await sql`DELETE FROM cbm_cloud_projects WHERE user_id = ${userId} AND project_id = ${projectId} RETURNING project_id`;
  return rows.length > 0;
}

export async function saveCloudProject(userId: string, project: CloudProject) {
  const sql = db(); await ensureTables(sql);
  const rows = await sql`INSERT INTO cbm_cloud_projects (user_id, project_id, name, tags, customer, updated_at, payload) VALUES (${userId}, ${project.id}, ${project.name}, ${JSON.stringify(project.tags)}, ${project.customer ?? null}, ${project.updatedAt}, ${project.payload}) ON CONFLICT (user_id, project_id) DO UPDATE SET name = EXCLUDED.name, tags = EXCLUDED.tags, customer = EXCLUDED.customer, updated_at = EXCLUDED.updated_at, payload = EXCLUDED.payload WHERE EXCLUDED.updated_at > cbm_cloud_projects.updated_at RETURNING project_id`;
  return rows.length > 0;
}

export async function updateCloudProjectTags(userId: string, projectId: string, tags: string[]) {
  const sql = db(); await ensureTables(sql);
  const rows = await sql`UPDATE cbm_cloud_projects SET tags = ${JSON.stringify(tags)}, updated_at = ${Date.now()} WHERE user_id = ${userId} AND project_id = ${projectId} RETURNING project_id`;
  return rows.length > 0;
}

export async function listTariffScenarios(userId: string): Promise<CloudTariffScenario[]> {
  const sql = db(); await ensureTables(sql);
  const rows = await sql`SELECT scenario_id, mode, label, rate_per_wm, rate_basis, divisor, currency, saved_at, valid_from, valid_to FROM cbm_tariff_scenarios WHERE user_id = ${userId} ORDER BY saved_at DESC LIMIT 500`;
  return rows.map((row) => ({ id: String(row.scenario_id), mode: row.mode as CloudTariffScenario["mode"], label: String(row.label), ratePerWM: Number(row.rate_per_wm), rateBasis: row.rate_basis as CloudTariffScenario["rateBasis"], divisor: Number(row.divisor), currency: String(row.currency), savedAt: Number(row.saved_at), validFrom: dateColumn(row.valid_from), validTo: dateColumn(row.valid_to) }));
}

export async function saveTariffScenario(userId: string, scenario: CloudTariffScenario): Promise<boolean> {
  const sql = db(); await ensureTables(sql);
  const rows = await sql`INSERT INTO cbm_tariff_scenarios (user_id, scenario_id, mode, label, rate_per_wm, rate_basis, divisor, currency, saved_at, valid_from, valid_to) VALUES (${userId}, ${scenario.id}, ${scenario.mode}, ${scenario.label}, ${scenario.ratePerWM}, ${scenario.rateBasis}, ${scenario.divisor}, ${scenario.currency}, ${scenario.savedAt}, ${scenario.validFrom || null}, ${scenario.validTo || null}) ON CONFLICT (user_id, scenario_id) DO UPDATE SET mode = EXCLUDED.mode, label = EXCLUDED.label, rate_per_wm = EXCLUDED.rate_per_wm, rate_basis = EXCLUDED.rate_basis, divisor = EXCLUDED.divisor, currency = EXCLUDED.currency, saved_at = EXCLUDED.saved_at, valid_from = EXCLUDED.valid_from, valid_to = EXCLUDED.valid_to WHERE EXCLUDED.saved_at > cbm_tariff_scenarios.saved_at RETURNING scenario_id`;
  return rows.length > 0;
}

export async function deleteTariffScenario(userId: string, id: string) {
  const sql = db(); await ensureTables(sql);
  const rows = await sql`DELETE FROM cbm_tariff_scenarios WHERE user_id = ${userId} AND scenario_id = ${id} RETURNING scenario_id`;
  return rows.length > 0;
}

export async function listFreightQuotes(userId: string): Promise<CloudFreightQuote[]> {
  const sql = db(); await ensureTables(sql);
  const rows = await sql`SELECT quote FROM cbm_freight_quotes WHERE user_id = ${userId} ORDER BY saved_at DESC LIMIT 100`;
  return rows.flatMap((row) => {
    let quote = row.quote;
    // Earlier builds inserted JSON.stringify(quote) as plain text into JSONB,
    // making the stored JSON value a string. Decode those rows while reading
    // so existing account quotes remain available after upgrading.
    if (typeof quote === "string") {
      try { quote = JSON.parse(quote) as unknown; } catch { return []; }
    }
    return quote && typeof quote === "object" && !Array.isArray(quote) ? [quote as CloudFreightQuote] : [];
  });
}

export async function saveFreightQuote(userId: string, quote: CloudFreightQuote) {
  const sql = db(); await ensureTables(sql);
  await sql`INSERT INTO cbm_freight_quotes (user_id, quote_id, quote, saved_at) VALUES (${userId}, ${quote.id}, ${sql.json(quote)}, ${quote.createdAt}) ON CONFLICT (user_id, quote_id) DO UPDATE SET quote = EXCLUDED.quote, saved_at = EXCLUDED.saved_at`;
  await sql`DELETE FROM cbm_freight_quotes WHERE user_id = ${userId} AND quote_id NOT IN (SELECT quote_id FROM cbm_freight_quotes WHERE user_id = ${userId} ORDER BY saved_at DESC LIMIT 100)`;
}

export async function deleteFreightQuote(userId: string, id: string) {
  const sql = db(); await ensureTables(sql);
  const rows = await sql`DELETE FROM cbm_freight_quotes WHERE user_id = ${userId} AND quote_id = ${id} RETURNING quote_id`;
  return rows.length > 0;
}
