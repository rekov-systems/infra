import { randomBytes } from "crypto";
import { mkdir, readFile, rename, writeFile } from "fs/promises";
import path from "path";
import { getDatabase } from "@/lib/database";

export interface SharedPlanRecord {
  token: string;
  createdAt: number;
  payload: string;
  expiresAt?: number;
  ownerId?: string;
}

const DATA_DIR = path.join(process.cwd(), ".data");
const SHARES_FILE = path.join(DATA_DIR, "shares.json");
const DEFAULT_TTL_MS = 30 * 24 * 60 * 60 * 1000;

type ShareFile = Record<string, SharedPlanRecord>;

async function readAll(): Promise<ShareFile> {
  try {
    const raw = await readFile(SHARES_FILE, "utf8");
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Share store has an invalid format.");
    return parsed as ShareFile;
  } catch (cause) {
    if (cause && typeof cause === "object" && "code" in cause && cause.code === "ENOENT") return {};
    throw cause;
  }
}

async function writeAll(data: ShareFile): Promise<void> {
  await mkdir(DATA_DIR, { recursive: true });
  const tempFile = `${SHARES_FILE}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`;
  await writeFile(tempFile, JSON.stringify(data, null, 2), { encoding: "utf8", mode: 0o600 });
  await rename(tempFile, SHARES_FILE);
}

let localQueue: Promise<void> = Promise.resolve();
async function withLocalLock<T>(run: () => Promise<T>): Promise<T> {
  const previous = localQueue;
  let release!: () => void;
  localQueue = new Promise<void>((resolve) => { release = resolve; });
  await previous;
  try { return await run(); } finally { release(); }
}

let schemaReady: Promise<void> | undefined;
async function ensureShareTable(sql: NonNullable<ReturnType<typeof getDatabase>>): Promise<void> {
  schemaReady ??= sql`
    CREATE TABLE IF NOT EXISTS cbm_shared_plans (
      token TEXT PRIMARY KEY,
      created_at BIGINT NOT NULL,
      payload TEXT NOT NULL,
      expires_at BIGINT
      , owner_id TEXT
    )
  `.then(async () => {
    await sql`CREATE INDEX IF NOT EXISTS cbm_shared_plans_expiry_idx ON cbm_shared_plans (expires_at)`;
  }).then(() => undefined).catch((error) => {
    schemaReady = undefined;
    throw error;
  });
  await schemaReady;
  await sql`ALTER TABLE cbm_shared_plans ADD COLUMN IF NOT EXISTS owner_id TEXT`;
}

function prune(data: ShareFile, now: number): ShareFile {
  const out: ShareFile = {};
  for (const [token, record] of Object.entries(data)) {
    if (record.expiresAt != null && record.expiresAt <= now) continue;
    out[token] = record;
  }
  return out;
}

export async function createShare(
  payload: string,
  ttlMs: number = DEFAULT_TTL_MS,
  ownerId?: string,
): Promise<SharedPlanRecord> {
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) throw new Error("Share expiration must be a positive duration.");
  const token = randomBytes(16).toString("hex");
  const now = Date.now();
  const record: SharedPlanRecord = {
    token,
    createdAt: now,
    payload,
    expiresAt: now + ttlMs,
    ownerId,
  };
  const sql = getDatabase();
  if (sql) {
    await ensureShareTable(sql);
    await sql`DELETE FROM cbm_shared_plans WHERE expires_at IS NOT NULL AND expires_at <= ${now}`;
    await sql`
      INSERT INTO cbm_shared_plans (token, created_at, payload, expires_at, owner_id)
      VALUES (${record.token}, ${record.createdAt}, ${record.payload}, ${record.expiresAt ?? null}, ${ownerId ?? null})
    `;
  } else {
    await withLocalLock(async () => {
      const data = prune(await readAll(), now);
      data[token] = record;
      await writeAll(data);
    });
  }
  return record;
}

export async function getShare(token: string): Promise<SharedPlanRecord | undefined> {
  if (!/^[a-f0-9]{32}$/.test(token)) return undefined;
  const now = Date.now();
  const sql = getDatabase();
  if (sql) {
    await ensureShareTable(sql);
    const [row] = await sql`
      SELECT token, created_at, payload, expires_at, owner_id FROM cbm_shared_plans
      WHERE token = ${token} AND (expires_at IS NULL OR expires_at > ${now}) LIMIT 1
    `;
    if (!row) return undefined;
    return { token: String(row.token), createdAt: Number(row.created_at), payload: String(row.payload), expiresAt: row.expires_at == null ? undefined : Number(row.expires_at), ownerId: row.owner_id == null ? undefined : String(row.owner_id) };
  }
  return withLocalLock(async () => {
    const stored = await readAll();
    const data = prune(stored, now);
    if (Object.keys(data).length !== Object.keys(stored).length) await writeAll(data);
    const record = data[token];
    if (!record || (record.expiresAt != null && record.expiresAt <= now)) return undefined;
    return record;
  });
}

export async function listOwnedShares(ownerId: string) {
  const now = Date.now(); const sql = getDatabase();
  if (sql) {
    await ensureShareTable(sql);
    const rows = await sql`SELECT token, created_at, expires_at FROM cbm_shared_plans WHERE owner_id = ${ownerId} AND (expires_at IS NULL OR expires_at > ${now}) ORDER BY created_at DESC LIMIT 500`;
    return rows.map((row) => ({ token: String(row.token), createdAt: Number(row.created_at), expiresAt: row.expires_at == null ? undefined : Number(row.expires_at) }));
  }
  return withLocalLock(async () => Object.values(prune(await readAll(), now)).filter((record) => record.ownerId === ownerId).map(({ token, createdAt, expiresAt }) => ({ token, createdAt, expiresAt })).sort((a, b) => b.createdAt - a.createdAt));
}

export async function revokeOwnedShare(ownerId: string, token: string): Promise<boolean> {
  if (!/^[a-f0-9]{32}$/.test(token)) return false;
  const sql = getDatabase();
  if (sql) {
    await ensureShareTable(sql);
    const rows = await sql`DELETE FROM cbm_shared_plans WHERE token = ${token} AND owner_id = ${ownerId} RETURNING token`;
    return rows.length > 0;
  }
  return withLocalLock(async () => {
    const data = prune(await readAll(), Date.now());
    if (data[token]?.ownerId !== ownerId) return false;
    delete data[token]; await writeAll(data); return true;
  });
}
