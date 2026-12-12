const MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
const encoder = new TextEncoder();

function bytesToHex(bytes: Uint8Array) {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(value: string) {
  return Uint8Array.from(value.match(/.{2}/g) ?? [], (byte) => Number.parseInt(byte, 16));
}

async function signature(payload: string, secret: string) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return bytesToHex(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(payload))));
}

function constantTimeEqual(left: string, right: string) {
  if (left.length !== right.length) return false;
  let mismatch = 0;
  for (let i = 0; i < left.length; i += 1) mismatch |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return mismatch === 0;
}

export async function createGuestSession(secret: string | undefined) {
  if (!secret || secret.length < 32) throw new Error("GUEST_SESSION_SECRET_UNAVAILABLE");
  const id = crypto.randomUUID();
  const issuedAt = Math.floor(Date.now() / 1000);
  const payload = `${id}.${issuedAt}`;
  return `${payload}.${await signature(payload, secret)}`;
}

export async function isValidGuestSession(value: string | undefined, secret: string | undefined) {
  if (!value || !secret || secret.length < 32) return false;
  const parts = value.split(".");
  if (parts.length !== 3) return false;
  const [id, issuedAtText, suppliedSignature] = parts;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id) || !/^\d{10}$/.test(issuedAtText) || !/^[0-9a-f]{64}$/.test(suppliedSignature)) return false;
  const issuedAt = Number(issuedAtText);
  const now = Math.floor(Date.now() / 1000);
  if (issuedAt > now + 60 || now - issuedAt > MAX_AGE_SECONDS) return false;
  const expected = await signature(`${id}.${issuedAtText}`, secret);
  return constantTimeEqual(suppliedSignature, expected);
}

export function guestSessionMaxAge() {
  return MAX_AGE_SECONDS;
}
