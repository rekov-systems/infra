import { describe, expect, it } from "vitest";
import { createGuestSession, isValidGuestSession } from "./guest-session";

const secret = "a-test-only-secret-that-is-long-enough-for-hmac-signing";

describe("signed guest sessions", () => {
  it("accepts a session created with the configured secret", async () => {
    const session = await createGuestSession(secret);
    await expect(isValidGuestSession(session, secret)).resolves.toBe(true);
  });

  it("rejects a forged UUID, a modified signature, and a different secret", async () => {
    const forged = `${crypto.randomUUID()}.${Math.floor(Date.now() / 1000)}.${"0".repeat(64)}`;
    await expect(isValidGuestSession(forged, secret)).resolves.toBe(false);
    const session = await createGuestSession(secret);
    await expect(isValidGuestSession(`${session.slice(0, -1)}0`, secret)).resolves.toBe(false);
    await expect(isValidGuestSession(session, `${secret}-other`)).resolves.toBe(false);
  });

  it("rejects expired sessions and refuses to create sessions without a strong secret", async () => {
    const session = await createGuestSession(secret);
    const expiredIssuedAt = String(Math.floor(Date.now() / 1000) - 31 * 24 * 60 * 60);
    const expiredPayload = `${session.split(".")[0]}.${expiredIssuedAt}`;
    const expiredSignature = await (async () => {
      const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
      const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(expiredPayload)));
      return [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    })();
    await expect(isValidGuestSession(`${expiredPayload}.${expiredSignature}`, secret)).resolves.toBe(false);
    await expect(createGuestSession(undefined)).rejects.toThrow("GUEST_SESSION_SECRET_UNAVAILABLE");
  });
});
