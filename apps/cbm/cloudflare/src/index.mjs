const MAX_SHARE_BYTES = 2 * 1024 * 1024;
const encoder = new TextEncoder();

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", ...headers } });
}

function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function secureId(bytes = 32) {
  const value = crypto.getRandomValues(new Uint8Array(bytes));
  return [...value].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function internal(request, env) {
  const supplied = request.headers.get("x-cbm-internal-key") ?? "";
  return Boolean(env.CBM_INTERNAL_API_KEY) && constantTimeEqual(supplied, env.CBM_INTERNAL_API_KEY);
}

function kelviqPlans(env) {
  return {
    web: String(env.KELVIQ_WEB_PLAN_IDENTIFIER ?? "").trim(),
    desktop: String(env.KELVIQ_DESKTOP_PLAN_IDENTIFIER ?? "").trim(),
  };
}

async function allowRate(request, env, scope, limit, windowMs) {
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const material = encoder.encode(`${env.CBM_INTERNAL_API_KEY ?? ""}:${scope}:${ip}`);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", material));
  const keyHash = [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  const now = Date.now();
  const windowStart = now - (now % windowMs);
  const row = await env.DB.prepare(`INSERT INTO cbm_api_rate_limits (key_hash, window_start, requests) VALUES (?, ?, 1) ON CONFLICT(key_hash) DO UPDATE SET window_start = CASE WHEN cbm_api_rate_limits.window_start < excluded.window_start THEN excluded.window_start ELSE cbm_api_rate_limits.window_start END, requests = CASE WHEN cbm_api_rate_limits.window_start < excluded.window_start THEN 1 ELSE cbm_api_rate_limits.requests + 1 END RETURNING requests`)
    .bind(keyHash, windowStart).first();
  return Number(row?.requests ?? 0) <= limit;
}

async function kelviqRequest(env, path, init = {}) {
  if (!env.KELVIQ_API_KEY) throw new Error("KELVIQ_NOT_CONFIGURED");
  const response = await fetch(`${env.KELVIQ_API_BASE_URL}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${env.KELVIQ_API_KEY}`, accept: "application/json", ...(init.body ? { "content-type": "application/json" } : {}), ...init.headers },
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(`KELVIQ_UPSTREAM_${response.status}`);
  return payload;
}

async function configuredPlan(env, productType) {
  const planIdentifier = kelviqPlans(env)[productType];
  if (!planIdentifier || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(planIdentifier)) throw new Error("KELVIQ_PLAN_NOT_CONFIGURED");
  const [plan, priceResponse] = await Promise.all([
    kelviqRequest(env, `/catalog/plans/${encodeURIComponent(planIdentifier)}/`),
    kelviqRequest(env, `/catalog/plans/${encodeURIComponent(planIdentifier)}/prices/`),
  ]);
  if (plan?.identifier !== planIdentifier || plan.isLatest !== true || plan.isArchived === true) throw new Error("KELVIQ_PLAN_NOT_PUBLISHED");
  const expectedPeriod = productType === "web" ? "MONTHLY" : "ONE_TIME";
  const price = (priceResponse?.results ?? []).find((item) => item.enabled !== false && item.priceType === "PAID" && item.currency === "USD");
  const basePrice = price?.chargeCatalogPrice?.find((item) => item.feature == null);
  const charge = basePrice?.charges?.find((item) => item.chargePeriod === expectedPeriod);
  const amount = Number(charge?.priceData?.amount);
  if (!price || !charge || !Number.isFinite(amount) || amount < 0) throw new Error("KELVIQ_PLAN_PRICE_INVALID");
  return { id: planIdentifier, name: productType === "web" ? "CBM Web Pro" : "CBM Desktop", description: plan.description ?? "", price: Math.round(amount * 100), currency: price.currency, billingType: productType === "web" ? "recurring" : "onetime", billingPeriod: expectedPeriod === "MONTHLY" ? "every-month" : "once", taxBehavior: price.taxBehavior };
}

async function products(env) {
  const plans = kelviqPlans(env);
  const configured = [];
  if (plans.web) configured.push(configuredPlan(env, "web"));
  if (plans.desktop) configured.push(configuredPlan(env, "desktop"));
  return Promise.all(configured);
}

async function createCheckout(request, env) {
  if (!internal(request, env)) return json({ error: "UNAUTHORIZED" }, 401);
  if (!env.KELVIQ_API_KEY) return json({ error: "BILLING_NOT_CONFIGURED" }, 503);
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 8192) return json({ error: "PAYLOAD_TOO_LARGE" }, 413);
  if (!await allowRate(request, env, "checkout", 10, 60 * 60 * 1000)) return json({ error: "RATE_LIMITED" }, 429, { "retry-after": "3600" });
  const body = await request.json().catch(() => null);
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const productId = typeof body?.productId === "string" ? body.productId : "";
  const userId = request.headers.get("x-cbm-owner-id") ?? "";
  const account = userId ? await env.DB.prepare(`SELECT id, email FROM cbm_users WHERE id = ? LIMIT 1`).bind(userId).first() : null;
  const units = body?.units === undefined ? 1 : body.units;
  const productType = productId === kelviqPlans(env).web ? "web" : productId === kelviqPlans(env).desktop ? "desktop" : "";
  if (!account || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email !== String(account.email).toLowerCase() || !productType || !Number.isInteger(units) || units < 1 || units > 100) {
    return json({ error: "INVALID_CHECKOUT_REQUEST" }, 400);
  }
  let product;
  try { product = await configuredPlan(env, productType); }
  catch { return json({ error: "PRODUCT_UNAVAILABLE" }, 502); }
  if (productType === "web" && units !== 1) return json({ error: "SUBSCRIPTION_UNITS_MUST_BE_ONE" }, 400);
  const orderRef = crypto.randomUUID();
  const now = Date.now();
  await env.DB.prepare(`INSERT INTO cbm_billing_orders (order_ref, provider, plan_identifier, product_type, customer_id, customer_email, units, status, created_at, updated_at, user_id) VALUES (?, 'kelviq', ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`)
    .bind(orderRef, productId, productType === "web" ? "web_pro" : "desktop", userId, email, units, now, now, userId).run();
  try {
    const checkoutRequest = {
      planIdentifier: productId,
      chargePeriod: productType === "web" ? "MONTHLY" : "ONE_TIME",
      customerId: userId,
      email,
      lockEmail: true,
      successUrl: `${env.APP_ORIGIN}/account?checkout=returned&order=${encodeURIComponent(orderRef)}`,
      cancelUrl: `${env.APP_ORIGIN}/account?checkout=cancelled&order=${encodeURIComponent(orderRef)}`,
      metadata: { cbm_order_ref: orderRef, cbm_user_id: userId, cbm_product_type: productType === "web" ? "web_pro" : "desktop", cbm_units: String(units) },
    };
    if (productType === "desktop" && units > 1) {
      if (!(product.taxBehavior === "INCLUSIVE" || product.taxBehavior === "EXCLUSIVE")) throw new Error("KELVIQ_DESKTOP_TAX_BEHAVIOR_REQUIRED");
      checkoutRequest.customAmount = Number(((product.price / 100) * units).toFixed(2));
      checkoutRequest.currencyCode = product.currency;
      checkoutRequest.taxBehavior = product.taxBehavior;
    }
    const checkout = await kelviqRequest(env, "/checkout/", { method: "POST", body: JSON.stringify(checkoutRequest) });
    if (typeof checkout?.checkoutUrl !== "string" || !checkout.checkoutUrl.startsWith("https://")) throw new Error("KELVIQ_INVALID_CHECKOUT_URL");
    await env.DB.prepare(`UPDATE cbm_billing_orders SET provider_checkout_id = ?, updated_at = ? WHERE order_ref = ?`)
      .bind(checkout.checkoutSessionId ?? null, Date.now(), orderRef).run();
    return json({ checkoutUrl: checkout.checkoutUrl });
  } catch {
    await env.DB.prepare(`UPDATE cbm_billing_orders SET status = 'disputed', updated_at = ? WHERE order_ref = ?`).bind(Date.now(), orderRef).run();
    return json({ error: "CHECKOUT_UNAVAILABLE" }, 502);
  }
}

async function licenseRequest(request, env, action) {
  if (!env.KELVIQ_API_KEY) return json({ error: "LICENSING_NOT_CONFIGURED" }, 503);
  if (!await allowRate(request, env, `license-${action}`, 30, 60 * 60 * 1000)) return json({ error: "RATE_LIMITED" }, 429, { "retry-after": "3600" });
  const body = await request.json().catch(() => null);
  if (typeof body?.key !== "string" || body.key.length < 12 || body.key.length > 256) return json({ error: "INVALID_LICENSE_KEY" }, 400);
  if (action === "activate" && (typeof body.instance_name !== "string" || body.instance_name.length < 1 || body.instance_name.length > 120)) return json({ error: "INVALID_INSTANCE_NAME" }, 400);
  if ((action === "validate" || action === "deactivate") && (typeof body.instance_id !== "string" || body.instance_id.length < 1 || body.instance_id.length > 200)) return json({ error: "INVALID_INSTANCE_ID" }, 400);
  const kelviqBody = {
    licenseKey: body.key,
    ...(body.customer_id ? { customerId: body.customer_id } : {}),
    ...(body.instance_name ? { instanceName: body.instance_name } : {}),
    ...(body.instance_id ? { instanceId: body.instance_id } : {}),
  };
  const path = action === "activate" ? "/license/activate/" : action === "validate" ? "/license/validate/" : "/license/deactivate/";
  try { return json(await kelviqRequest(env, path, { method: "POST", body: JSON.stringify(kelviqBody) }), 200, { "cache-control": "no-store" }); }
  catch { return json({ error: "LICENSE_PROVIDER_UNAVAILABLE" }, 502); }
}

async function verifyKelviq(request, env, rawBody) {
  const webhookId = request.headers.get("webhook-id") ?? "";
  const timestamp = request.headers.get("webhook-timestamp") ?? "";
  const signature = request.headers.get("webhook-signature") ?? "";
  if (!webhookId || !/^\d+$/.test(timestamp) || !env.KELVIQ_WEBHOOK_SECRET) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp)) > 300) return false;
  const key = await crypto.subtle.importKey("raw", encoder.encode(env.KELVIQ_WEBHOOK_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signedPayload = `${webhookId}.${timestamp}.${rawBody}`;
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(signedPayload)));
  const expected = [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  const [version, received] = signature.split(",", 2);
  return version === "v1" && typeof received === "string" && constantTimeEqual(received.toLowerCase(), expected);
}

async function kelviqWebhook(request, env) {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 1024 * 1024) return json({ error: "PAYLOAD_TOO_LARGE" }, 413);
  const rawBody = await request.text();
  if (rawBody.length > 1024 * 1024) return json({ error: "PAYLOAD_TOO_LARGE" }, 413);
  if (!await verifyKelviq(request, env, rawBody)) return json({ error: "INVALID_SIGNATURE" }, 401);
  let event;
  try { event = JSON.parse(rawBody); } catch { return json({ error: "INVALID_JSON" }, 400); }
  if (typeof event.id !== "string" || event.id !== request.headers.get("webhook-id") || typeof event.type !== "string" || !event.data?.object) return json({ error: "INVALID_EVENT" }, 400);
  if (event.test === true) return json({ received: true, test: true });
  const now = Date.now();
  const inserted = await env.DB.prepare(`INSERT OR IGNORE INTO cbm_billing_events (provider, event_id, event_type, received_at) VALUES ('kelviq', ?, ?, ?)`)
    .bind(event.id, event.type, now).run();
  if (inserted.meta.changes === 0) {
    const prior = await env.DB.prepare(`SELECT processed_at FROM cbm_billing_events WHERE provider = 'kelviq' AND event_id = ?`).bind(event.id).first();
    if (prior?.processed_at != null) return json({ received: true, duplicate: true });
  }

  const object = event.data.object;
  if (event.type === "checkout.completed") {
    const orderRef = object.metadata?.cbm_order_ref;
    if (typeof orderRef === "string") {
      const planIdentifier = object.plan?.identifier;
      const email = object.customer?.email ?? null;
      await env.DB.prepare(`UPDATE cbm_billing_orders SET provider_checkout_id = COALESCE(provider_checkout_id, ?), customer_email = COALESCE(?, customer_email), customer_id = COALESCE(?, customer_id), amount = ?, currency = ?, status = 'paid', updated_at = ? WHERE order_ref = ? AND plan_identifier = ? AND status IN ('pending','paid')`)
        .bind(object.id ?? null, email, object.customer?.customerId ?? object.customer?.customer_id ?? null, Number.isInteger(object.amount_units) ? object.amount_units : null, typeof object.currency === "string" ? object.currency : null, now, orderRef, planIdentifier ?? "").run();
    }
  } else if (["subscription.created", "subscription.updated", "subscription.cancelled", "subscription.paused", "subscription.resumed", "subscription.plan_changed"].includes(event.type)) {
    const customer = object.customer ?? {};
    const customerId = customer.customerId ?? customer.customer_id ?? object.customer_id ?? null;
    const email = typeof customer.email === "string" ? customer.email.toLowerCase() : null;
    const matchedUser = customerId ? await env.DB.prepare(`SELECT id FROM cbm_users WHERE id = ? LIMIT 1`).bind(customerId).first() : email ? await env.DB.prepare(`SELECT id FROM cbm_users WHERE email = ? COLLATE NOCASE LIMIT 1`).bind(email).first() : null;
    const userId = matchedUser?.id ?? null;
    const planIdentifier = object.plan?.identifier ?? object.plan_identifier ?? "";
    const status = String(object.status ?? event.type.replace("subscription.", "")).toLowerCase();
    const currentPeriodEnd = object.billing_period_end_time ?? object.end_date ?? null;
    if (typeof object.id === "string" && planIdentifier) {
      await env.DB.prepare(`INSERT INTO cbm_billing_subscriptions (provider_subscription_id, provider_customer_id, provider, plan_identifier, customer_email, status, current_period_end, updated_at, user_id) VALUES (?, ?, 'kelviq', ?, ?, ?, ?, ?, ?) ON CONFLICT(provider_subscription_id) DO UPDATE SET provider_customer_id = excluded.provider_customer_id, plan_identifier = excluded.plan_identifier, customer_email = excluded.customer_email, status = excluded.status, current_period_end = excluded.current_period_end, updated_at = excluded.updated_at, user_id = COALESCE(excluded.user_id, cbm_billing_subscriptions.user_id)`)
        .bind(object.id, customerId, planIdentifier, email, status, currentPeriodEnd, now, userId).run();
    }
  } else if (event.type === "order.created" || event.type === "order.updated") {
    const orderRef = object.metadata?.cbm_order_ref;
    if (typeof orderRef === "string") await env.DB.prepare(`UPDATE cbm_billing_orders SET provider_order_id = COALESCE(provider_order_id, ?), amount = COALESCE(?, amount), currency = COALESCE(?, currency), updated_at = ? WHERE order_ref = ?`)
      .bind(object.id ?? null, Number.isInteger(object.amount_units) ? object.amount_units : null, object.currency ?? null, now, orderRef).run();
  } else if (event.type === "order.refunded" || event.type === "refund.updated") {
    const orderId = object.order_id ?? object.order?.id ?? null;
    const orderRef = object.metadata?.cbm_order_ref;
    const refunded = object.status === "REFUNDED" || object.status === "refunded";
    if (refunded && (orderId || orderRef)) await env.DB.prepare(`UPDATE cbm_billing_orders SET status = 'refunded', updated_at = ? WHERE (? IS NOT NULL AND provider_order_id = ?) OR (? IS NOT NULL AND order_ref = ?)`)
      .bind(now, orderId, orderId, orderRef ?? null, orderRef ?? null).run();
  }
  await env.DB.prepare(`UPDATE cbm_billing_events SET processed_at = ? WHERE provider = 'kelviq' AND event_id = ?`).bind(now, event.id).run();
  return json({ received: true });
}

async function createShare(request, env) {
  const body = await request.json().catch(() => null);
  if (typeof body?.payload !== "string" || typeof body?.ownerId !== "string" || body.ownerId.length > 256) return json({ error: "INVALID_SHARE" }, 400);
  const payload = encoder.encode(body.payload);
  if (!payload.length || payload.byteLength > MAX_SHARE_BYTES) return json({ error: "SHARE_TOO_LARGE" }, 413);
  const token = secureId(16);
  const objectKey = `shares/${crypto.randomUUID()}`;
  const createdAt = Date.now();
  const expiresAt = Number.isSafeInteger(body.expiresAt) && body.expiresAt > createdAt ? body.expiresAt : null;
  await env.OBJECTS.put(objectKey, payload, { httpMetadata: { contentType: "application/json" } });
  try {
    await env.DB.prepare(`INSERT INTO cbm_shares (token, object_key, owner_id, created_at, expires_at, payload_size) VALUES (?, ?, ?, ?, ?, ?)`)
      .bind(token, objectKey, body.ownerId, createdAt, expiresAt, payload.byteLength).run();
  } catch (error) {
    await env.OBJECTS.delete(objectKey);
    throw error;
  }
  return json({ token, createdAt, expiresAt });
}

async function getShare(token, env) {
  const row = await env.DB.prepare(`SELECT object_key, created_at, expires_at FROM cbm_shares WHERE token = ?`).bind(token).first();
  if (!row || (row.expires_at && Number(row.expires_at) <= Date.now())) return json({ error: "NOT_FOUND" }, 404);
  const object = await env.OBJECTS.get(row.object_key);
  if (!object) return json({ error: "NOT_FOUND" }, 404);
  return new Response(object.body, { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-cbm-created-at": String(row.created_at), "x-cbm-expires-at": row.expires_at == null ? "" : String(row.expires_at) } });
}

async function listShares(ownerId, env) {
  const result = await env.DB.prepare(`SELECT token, created_at, expires_at FROM cbm_shares WHERE owner_id = ? AND (expires_at IS NULL OR expires_at > ?) ORDER BY created_at DESC LIMIT 500`)
    .bind(ownerId, Date.now()).all();
  return json({ shares: result.results });
}

async function deleteShare(token, ownerId, env) {
  const row = await env.DB.prepare(`SELECT object_key FROM cbm_shares WHERE token = ? AND owner_id = ?`).bind(token, ownerId).first();
  if (!row) return json({ error: "NOT_FOUND" }, 404);
  await env.DB.prepare(`DELETE FROM cbm_shares WHERE token = ? AND owner_id = ?`).bind(token, ownerId).run();
  await env.OBJECTS.delete(row.object_key);
  return json({ ok: true });
}

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function bytesToHex(value) { return [...value].map((byte) => byte.toString(16).padStart(2, "0")).join(""); }
function hexToBytes(value) { return Uint8Array.from(value.match(/.{2}/g) ?? [], (byte) => Number.parseInt(byte, 16)); }
function newSessionToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}
async function sha256(value) { return bytesToHex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value)))); }
async function derivePassword(password, saltHex) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: hexToBytes(saltHex), iterations: 100_000 }, key, 256);
  return bytesToHex(new Uint8Array(bits));
}
function safeCompare(a, b) {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) difference |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return difference === 0;
}
async function accountRateLimit(request, env, scope, email = "") {
  const ip = request.headers.get("x-cbm-client-ip") ?? request.headers.get("cf-connecting-ip") ?? "unknown";
  const attemptKey = await sha256(`${env.CBM_INTERNAL_API_KEY}:${scope}:${ip}:${email}`);
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const row = await env.DB.prepare(`INSERT INTO cbm_auth_attempts (attempt_key, window_start, attempts) VALUES (?, ?, 1) ON CONFLICT(attempt_key) DO UPDATE SET window_start = CASE WHEN cbm_auth_attempts.window_start <= ? THEN ? ELSE cbm_auth_attempts.window_start END, attempts = CASE WHEN cbm_auth_attempts.window_start <= ? THEN 1 ELSE cbm_auth_attempts.attempts + 1 END RETURNING attempts`)
    .bind(attemptKey, now, now - windowMs, now, now - windowMs).first();
  return Number(row?.attempts ?? 99) <= (scope === "register" || scope === "recovery" ? 5 : 10);
}
async function accountAction(request, env) {
  if (!internal(request, env)) return json({ error: "UNAUTHORIZED" }, 401);
  const body = await request.json().catch(() => null);
  const action = body?.action;
  if (action === "logout") {
    if (typeof body.sessionToken === "string") await env.DB.prepare(`DELETE FROM cbm_sessions WHERE token_hash = ?`).bind(await sha256(body.sessionToken)).run();
    return json({ ok: true });
  }
  if (action === "delete") {
    const user = await sessionUser(body.sessionToken, env);
    if (!user) return json({ error: "AUTH_REQUIRED" }, 401);
    const activeSubscription = await env.DB.prepare(`SELECT 1 FROM cbm_billing_subscriptions WHERE user_id = ? AND provider = 'kelviq' AND plan_identifier = ? AND status IN ('active', 'trialing', 'past_due') LIMIT 1`).bind(user.id, env.KELVIQ_WEB_PLAN_IDENTIFIER ?? "").first();
    if (activeSubscription) return json({ error: "CANCEL_SUBSCRIPTION_FIRST" }, 409);
    const shares = await env.DB.prepare(`SELECT object_key FROM cbm_shares WHERE owner_id = ?`).bind(user.id).all();
    for (const share of shares.results) await env.OBJECTS.delete(share.object_key);
    await env.DB.batch([
      env.DB.prepare(`DELETE FROM cbm_shares WHERE owner_id = ?`).bind(user.id),
      env.DB.prepare(`UPDATE cbm_billing_orders SET user_id = NULL, customer_email = NULL, customer_id = NULL WHERE user_id = ?`).bind(user.id),
      env.DB.prepare(`UPDATE cbm_billing_subscriptions SET user_id = NULL, customer_email = NULL, provider_customer_id = NULL WHERE user_id = ?`).bind(user.id),
      env.DB.prepare(`DELETE FROM cbm_users WHERE id = ?`).bind(user.id),
    ]);
    return json({ ok: true });
  }
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (action === "forgot_password") {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return json({ error: "INVALID_CREDENTIALS_FORMAT" }, 400);
    if (!await accountRateLimit(request, env, "recovery", email)) return json({ error: "AUTH_RATE_LIMITED" }, 429, { "retry-after": "900" });
    const account = await env.DB.prepare(`SELECT id, email FROM cbm_users WHERE email = ? COLLATE NOCASE AND email_verified = 1 LIMIT 1`).bind(email).first();
    if (!account) return json({ resetRequested: true }, 200, { "cache-control": "no-store" });
    const random = crypto.getRandomValues(new Uint32Array(1))[0];
    const code = String(random % 1000000).padStart(6, "0");
    const now = Date.now();
    await env.DB.prepare(`INSERT INTO cbm_password_resets (email, user_id, code_hash, expires_at, attempts, created_at) VALUES (?, ?, ?, ?, 0, ?) ON CONFLICT(email) DO UPDATE SET user_id = excluded.user_id, code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0, created_at = excluded.created_at`)
      .bind(email, account.id, await sha256(`${env.CBM_INTERNAL_API_KEY}:${email}:${code}`), now + 10 * 60 * 1000, now).run();
    return json({ resetRequested: true, resetRequired: true, resetCode: code, email: account.email }, 200, { "cache-control": "no-store" });
  }
  if (action === "reset_password") {
    const code = typeof body?.code === "string" ? body.code : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || !/^\d{6}$/.test(code) || password.length < 12 || password.length > 128) return json({ error: "INVALID_CREDENTIALS_FORMAT" }, 400);
    if (!await accountRateLimit(request, env, "password_reset", email)) return json({ error: "AUTH_RATE_LIMITED" }, 429, { "retry-after": "900" });
    const challenge = await env.DB.prepare(`SELECT user_id, code_hash, expires_at, attempts FROM cbm_password_resets WHERE email = ? COLLATE NOCASE LIMIT 1`).bind(email).first();
    const candidate = await sha256(`${env.CBM_INTERNAL_API_KEY}:${email}:${code}`);
    if (!challenge || Number(challenge.expires_at) <= Date.now() || Number(challenge.attempts) >= 6 || !safeCompare(candidate, String(challenge.code_hash))) {
      if (challenge) await env.DB.prepare(`UPDATE cbm_password_resets SET attempts = attempts + 1 WHERE email = ? COLLATE NOCASE`).bind(email).run();
      return json({ error: "INVALID_VERIFICATION_CODE" }, 400);
    }
    const saltHex = bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
    const passwordHash = await derivePassword(password, saltHex);
    await env.DB.batch([
      env.DB.prepare(`UPDATE cbm_users SET password_salt = ?, password_hash = ? WHERE id = ?`).bind(saltHex, passwordHash, challenge.user_id),
      env.DB.prepare(`DELETE FROM cbm_sessions WHERE user_id = ?`).bind(challenge.user_id),
      env.DB.prepare(`DELETE FROM cbm_password_resets WHERE email = ? COLLATE NOCASE`).bind(email),
    ]);
    const user = await env.DB.prepare(`SELECT id, email FROM cbm_users WHERE id = ? LIMIT 1`).bind(challenge.user_id).first();
    if (!user) return json({ error: "INVALID_VERIFICATION_CODE" }, 400);
    const token = newSessionToken();
    const now = Date.now();
    await env.DB.prepare(`INSERT INTO cbm_sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)`)
      .bind(await sha256(token), user.id, now, now + SESSION_TTL_MS).run();
    return json({ user, sessionToken: token, expiresAt: now + SESSION_TTL_MS }, 200, { "cache-control": "no-store" });
  }
  let user;
  if (action === "verify") {
    const code = typeof body?.code === "string" ? body.code : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || !/^\d{6}$/.test(code)) return json({ error: "INVALID_VERIFICATION_CODE" }, 400);
    if (!await accountRateLimit(request, env, "verify", email)) return json({ error: "AUTH_RATE_LIMITED" }, 429, { "retry-after": "900" });
    const challenge = await env.DB.prepare(`SELECT user_id, code_hash, expires_at, attempts FROM cbm_email_verifications WHERE email = ? COLLATE NOCASE LIMIT 1`).bind(email).first();
    const candidate = await sha256(`${env.CBM_INTERNAL_API_KEY}:${email}:${code}`);
    if (!challenge || Number(challenge.expires_at) <= Date.now() || Number(challenge.attempts) >= 6 || !safeCompare(candidate, String(challenge.code_hash))) {
      if (challenge) await env.DB.prepare(`UPDATE cbm_email_verifications SET attempts = attempts + 1 WHERE email = ? COLLATE NOCASE`).bind(email).run();
      return json({ error: "INVALID_VERIFICATION_CODE" }, 400);
    }
    await env.DB.batch([
      env.DB.prepare(`UPDATE cbm_users SET email_verified = 1 WHERE id = ?`).bind(challenge.user_id),
      env.DB.prepare(`DELETE FROM cbm_email_verifications WHERE email = ? COLLATE NOCASE`).bind(email),
    ]);
    user = await env.DB.prepare(`SELECT id, email FROM cbm_users WHERE id = ? LIMIT 1`).bind(challenge.user_id).first();
  } else {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || password.length < 12 || password.length > 128) return json({ error: "INVALID_CREDENTIALS_FORMAT" }, 400);
  if (action !== "login" && action !== "register") return json({ error: "INVALID_ACTION" }, 400);
  if (!await accountRateLimit(request, env, action, email)) return json({ error: "AUTH_RATE_LIMITED" }, 429, { "retry-after": "900" });

  if (action === "register") {
    const existing = await env.DB.prepare(`SELECT id, email, password_salt, password_hash, email_verified FROM cbm_users WHERE email = ? COLLATE NOCASE LIMIT 1`).bind(email).first();
    if (existing?.email_verified) return json({ error: "AUTH_EMAIL_IN_USE" }, 409);
    let pending = existing;
    if (pending) {
      const existingHash = await derivePassword(password, String(pending.password_salt));
      if (!safeCompare(existingHash, String(pending.password_hash))) return json({ error: "AUTH_EMAIL_IN_USE" }, 409);
    } else {
      const saltHex = bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
      const passwordHash = await derivePassword(password, saltHex);
      pending = await env.DB.prepare(`INSERT INTO cbm_users (id, email, password_salt, password_hash, created_at, email_verified) VALUES (?, ?, ?, ?, ?, 0) RETURNING id, email`)
        .bind(crypto.randomUUID(), email, saltHex, passwordHash, Date.now()).first();
    }
    if (!pending) return json({ error: "ACCOUNT_STORAGE_UNAVAILABLE" }, 503);
    const random = crypto.getRandomValues(new Uint32Array(1))[0];
    const code = String(random % 1000000).padStart(6, "0");
    const now = Date.now();
    await env.DB.prepare(`INSERT INTO cbm_email_verifications (email, user_id, code_hash, expires_at, attempts, created_at) VALUES (?, ?, ?, ?, 0, ?) ON CONFLICT(email) DO UPDATE SET user_id = excluded.user_id, code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0, created_at = excluded.created_at`)
      .bind(email, pending.id, await sha256(`${env.CBM_INTERNAL_API_KEY}:${email}:${code}`), now + 10 * 60 * 1000, now).run();
    return json({ verificationRequired: true, verificationCode: code, email }, 200, { "cache-control": "no-store" });
  } else {
    const row = await env.DB.prepare(`SELECT id, email, password_salt, password_hash, email_verified FROM cbm_users WHERE email = ? COLLATE NOCASE LIMIT 1`).bind(email).first();
    const salt = typeof row?.password_salt === "string" ? row.password_salt : "00000000000000000000000000000000";
    const actual = await derivePassword(password, salt);
    if (!row || !safeCompare(actual, String(row.password_hash))) return json({ error: "AUTH_INVALID_CREDENTIALS" }, 401);
    if (!row.email_verified) return json({ error: "EMAIL_NOT_VERIFIED" }, 403);
    user = { id: row.id, email: row.email };
  }
  }

  await env.DB.prepare(`DELETE FROM cbm_sessions WHERE user_id = ?`).bind(user.id).run();
  const token = newSessionToken();
  const now = Date.now();
  await env.DB.prepare(`INSERT INTO cbm_sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)`)
    .bind(await sha256(token), user.id, now, now + SESSION_TTL_MS).run();
  return json({ user, sessionToken: token, expiresAt: now + SESSION_TTL_MS }, 200, { "cache-control": "no-store" });
}
async function sessionUser(token, env) {
  if (!token || !/^[A-Za-z0-9_-]{40,50}$/.test(token)) return null;
  return env.DB.prepare(`SELECT u.id, u.email FROM cbm_sessions s JOIN cbm_users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ? LIMIT 1`)
    .bind(await sha256(token), Date.now()).first();
}
async function accountSession(request, env) {
  if (!internal(request, env)) return json({ error: "UNAUTHORIZED" }, 401);
  const user = await sessionUser(request.headers.get("x-cbm-session-token"), env);
  return json({ configured: true, user: user ? { id: user.id, email: user.email } : null }, 200, { "cache-control": "no-store" });
}
async function accountAccess(request, env) {
  if (!internal(request, env)) return json({ error: "UNAUTHORIZED" }, 401);
  const ownerId = request.headers.get("x-cbm-owner-id") ?? "";
  const user = await env.DB.prepare(`SELECT id, email FROM cbm_users WHERE id = ? LIMIT 1`).bind(ownerId).first();
  if (!user) return json({ error: "AUTH_REQUIRED" }, 401);
  const subscription = await env.DB.prepare(`SELECT status, current_period_end FROM cbm_billing_subscriptions WHERE user_id = ? AND provider = 'kelviq' AND plan_identifier = ? AND status IN ('active', 'trialing', 'past_due') ORDER BY updated_at DESC LIMIT 1`).bind(user.id, env.KELVIQ_WEB_PLAN_IDENTIFIER ?? "").first();
  const kelviqDesktop = await env.DB.prepare(`SELECT COALESCE(SUM(units), 0) AS units FROM cbm_billing_orders WHERE user_id = ? AND provider = 'kelviq' AND product_type = 'desktop' AND status = 'paid'`).bind(user.id).first();
  const cloudProjects = await env.DB.prepare(`SELECT COUNT(*) AS count FROM cbm_cloud_projects WHERE user_id = ?`).bind(user.id).first();
  const desktopInstallations = Number(kelviqDesktop?.units ?? 0);
  const desktopDevices = await env.DB.prepare(`SELECT COUNT(*) AS count FROM cbm_desktop_devices WHERE user_id = ?`).bind(user.id).first();
  const cloudProjectLimit = subscription ? 200 : 10;
  return json({ plan: subscription ? "web_pro" : "free", webProActive: Boolean(subscription), currentPeriodEnd: subscription?.current_period_end ?? null, desktopInstallations, desktopDevicesUsed: Number(desktopDevices?.count ?? 0), cloudProjects: Number(cloudProjects?.count ?? 0), cloudProjectLimit, adsEnabled: !subscription && desktopInstallations === 0 }, 200, { "cache-control": "no-store" });
}
async function accountOrderStatus(request, env) {
  if (!internal(request, env)) return json({ error: "UNAUTHORIZED" }, 401);
  const ownerId = request.headers.get("x-cbm-owner-id") ?? "";
  const body = await request.json().catch(() => null);
  const orderRef = typeof body?.orderRef === "string" ? body.orderRef : "";
  if (!ownerId || !/^[0-9a-f-]{36}$/i.test(orderRef)) return json({ error: "INVALID_ORDER_REFERENCE" }, 400);
  const order = await env.DB.prepare(`SELECT status, units, product_type AS productType FROM cbm_billing_orders WHERE order_ref = ? AND user_id = ? LIMIT 1`).bind(orderRef, ownerId).first();
  if (!order) return json({ error: "ORDER_NOT_FOUND" }, 404);
  let entitlementActive = false;
  if (order.status === "paid" && order.productType === "desktop") {
    const licenses = await env.DB.prepare(`SELECT COALESCE(SUM(units), 0) AS units FROM cbm_billing_orders WHERE user_id = ? AND provider = 'kelviq' AND product_type = 'desktop' AND status = 'paid'`).bind(ownerId).first();
    entitlementActive = Number(licenses?.units ?? 0) >= Number(order.units ?? 1);
  } else if (order.status === "paid" && order.productType === "web_pro") {
    entitlementActive = Boolean(await env.DB.prepare(`SELECT 1 FROM cbm_billing_subscriptions WHERE user_id = ? AND provider = 'kelviq' AND plan_identifier = ? AND status IN ('active', 'trialing', 'past_due') LIMIT 1`).bind(ownerId, env.KELVIQ_WEB_PLAN_IDENTIFIER ?? "").first());
  }
  return json({ status: order.status, units: Number(order.units ?? 1), productType: order.productType, entitlementActive }, 200, { "cache-control": "no-store" });
}
async function customerBillingPortal(request, env) {
  if (!internal(request, env)) return json({ error: "UNAUTHORIZED" }, 401);
  const ownerId = request.headers.get("x-cbm-owner-id") ?? "";
  const customer = await env.DB.prepare(`SELECT id, email FROM cbm_users WHERE id = ? LIMIT 1`).bind(ownerId).first();
  const subscription = await env.DB.prepare(`SELECT 1 FROM cbm_billing_subscriptions WHERE user_id = ? AND provider = 'kelviq' AND status IN ('active', 'trialing', 'past_due') LIMIT 1`).bind(ownerId).first();
  if (!customer || !subscription) return json({ error: "BILLING_CUSTOMER_NOT_FOUND" }, 404);
  try {
    const portal = await kelviqRequest(env, "/portal/session/", { method: "POST", body: JSON.stringify({ customerId: ownerId }) });
    const portalUrl = typeof portal.customerPortalUrl === "string" ? new URL(portal.customerPortalUrl) : null;
    if (!portalUrl || portalUrl.protocol !== "https:" || !portal.token) return json({ error: "BILLING_PORTAL_UNAVAILABLE" }, 502);
    portalUrl.searchParams.set("token", portal.token);
    return json({ portalUrl: portalUrl.toString() }, 200, { "cache-control": "no-store" });
  } catch { return json({ error: "BILLING_PORTAL_UNAVAILABLE" }, 502); }
}
async function accountData(request, env, kind, id = "") {
  if (!internal(request, env)) return json({ error: "UNAUTHORIZED" }, 401);
  const ownerId = request.headers.get("x-cbm-owner-id") ?? "";
  if (!ownerId || !(await env.DB.prepare(`SELECT id FROM cbm_users WHERE id = ? LIMIT 1`).bind(ownerId).first())) return json({ error: "AUTH_REQUIRED" }, 401);
  const method = request.method;
  const body = method === "POST" || method === "PATCH" ? await request.json().catch(() => null) : null;
  if (kind === "projects") {
    if (method === "GET" && !id) {
      const rows = await env.DB.prepare(`SELECT project_id AS id, name, tags, customer, updated_at AS updatedAt FROM cbm_cloud_projects WHERE user_id = ? ORDER BY updated_at DESC LIMIT 1000`).bind(ownerId).all();
      return json({ projects: rows.results.map((row) => ({ ...row, tags: JSON.parse(row.tags || "[]") })) });
    }
    if (method === "GET" && id) {
      const row = await env.DB.prepare(`SELECT project_id AS id, name, tags, customer, updated_at AS updatedAt, payload FROM cbm_cloud_projects WHERE user_id = ? AND project_id = ? LIMIT 1`).bind(ownerId, id).first();
      return row ? json({ project: { ...row, tags: JSON.parse(row.tags || "[]") } }) : json({ error: "PROJECT_NOT_FOUND" }, 404);
    }
    if (method === "POST" && !id && body) {
      const planIdentifier = env.KELVIQ_WEB_PLAN_IDENTIFIER ?? "";
      const pro = Boolean(await env.DB.prepare(`SELECT 1 FROM cbm_billing_subscriptions WHERE user_id = ? AND provider = 'kelviq' AND plan_identifier = ? AND status IN ('active', 'trialing', 'past_due') LIMIT 1`).bind(ownerId, planIdentifier).first());
      const projectLimit = pro ? 200 : 10;
      const saved = await env.DB.prepare(`INSERT INTO cbm_cloud_projects (user_id, project_id, name, tags, customer, updated_at, payload) SELECT ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM cbm_cloud_projects WHERE user_id = ? AND project_id = ?) OR (SELECT COUNT(*) FROM cbm_cloud_projects WHERE user_id = ?) < ? ON CONFLICT(user_id, project_id) DO UPDATE SET name = excluded.name, tags = excluded.tags, customer = excluded.customer, updated_at = excluded.updated_at, payload = excluded.payload WHERE excluded.updated_at > cbm_cloud_projects.updated_at RETURNING project_id`)
        .bind(ownerId, body.id, body.name, JSON.stringify(body.tags ?? []), body.customer ?? null, body.updatedAt, body.payload, ownerId, body.id, ownerId, projectLimit).first();
      if (saved) return json({ ok: true });
      const existing = await env.DB.prepare(`SELECT 1 FROM cbm_cloud_projects WHERE user_id = ? AND project_id = ?`).bind(ownerId, body.id).first();
      if (existing) return json({ error: "PROJECT_VERSION_CONFLICT" }, 409);
      const count = await env.DB.prepare(`SELECT COUNT(*) AS count FROM cbm_cloud_projects WHERE user_id = ?`).bind(ownerId).first();
      return json({ error: "CLOUD_PROJECT_LIMIT", limit: projectLimit, count: Number(count?.count ?? 0) }, 403);
    }
    if (method === "PATCH" && id && body) {
      const saved = await env.DB.prepare(`UPDATE cbm_cloud_projects SET tags = ?, updated_at = ? WHERE user_id = ? AND project_id = ? RETURNING project_id`)
        .bind(JSON.stringify(body.tags ?? []), Date.now(), ownerId, id).first();
      return saved ? json({ tags: body.tags }) : json({ error: "PROJECT_NOT_FOUND" }, 404);
    }
    if (method === "DELETE" && id) {
      const deleted = await env.DB.prepare(`DELETE FROM cbm_cloud_projects WHERE user_id = ? AND project_id = ? RETURNING project_id`).bind(ownerId, id).first();
      return deleted ? json({ ok: true }) : json({ error: "PROJECT_NOT_FOUND" }, 404);
    }
  }
  if (kind === "scenarios") {
    if (method === "GET" && !id) {
      const rows = await env.DB.prepare(`SELECT scenario_id AS id, mode, label, rate_per_wm AS ratePerWM, rate_basis AS rateBasis, divisor, currency, saved_at AS savedAt, valid_from AS validFrom, valid_to AS validTo FROM cbm_tariff_scenarios WHERE user_id = ? ORDER BY saved_at DESC LIMIT 500`).bind(ownerId).all();
      return json({ scenarios: rows.results });
    }
    if (method === "POST" && !id && body) {
      const result = await env.DB.prepare(`INSERT INTO cbm_tariff_scenarios (user_id, scenario_id, mode, label, rate_per_wm, rate_basis, divisor, currency, saved_at, valid_from, valid_to) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(user_id, scenario_id) DO UPDATE SET mode = excluded.mode, label = excluded.label, rate_per_wm = excluded.rate_per_wm, rate_basis = excluded.rate_basis, divisor = excluded.divisor, currency = excluded.currency, saved_at = excluded.saved_at, valid_from = excluded.valid_from, valid_to = excluded.valid_to WHERE excluded.saved_at > cbm_tariff_scenarios.saved_at RETURNING scenario_id`)
        .bind(ownerId, body.id, body.mode, body.label, body.ratePerWM, body.rateBasis, body.divisor, body.currency, body.savedAt, body.validFrom ?? null, body.validTo ?? null).first();
      return result ? json({ ok: true }) : json({ error: "SCENARIO_VERSION_CONFLICT" }, 409);
    }
    if (method === "DELETE" && id) {
      await env.DB.prepare(`DELETE FROM cbm_tariff_scenarios WHERE user_id = ? AND scenario_id = ?`).bind(ownerId, id).run();
      return json({ ok: true });
    }
  }
  if (kind === "quotes") {
    if (method === "GET") {
      const rows = await env.DB.prepare(`SELECT quote FROM cbm_freight_quotes WHERE user_id = ? ORDER BY saved_at DESC LIMIT 100`).bind(ownerId).all();
      return json({ quotes: rows.results.map((row) => JSON.parse(row.quote)) });
    }
    if (method === "POST" && body?.quote) {
      await env.DB.prepare(`INSERT INTO cbm_freight_quotes (user_id, quote_id, quote, saved_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, quote_id) DO UPDATE SET quote = excluded.quote, saved_at = excluded.saved_at`)
        .bind(ownerId, body.quote.id, JSON.stringify(body.quote), body.quote.createdAt).run();
      return json({ ok: true });
    }
    if (method === "DELETE" && id) {
      await env.DB.prepare(`DELETE FROM cbm_freight_quotes WHERE user_id = ? AND quote_id = ?`).bind(ownerId, id).run();
      return json({ ok: true });
    }
  }
  return json({ error: "NOT_FOUND" }, 404);
}
async function consumeUsage(request, env) {
  if (!internal(request, env)) return json({ error: "UNAUTHORIZED" }, 401);
  const body = await request.json().catch(() => null);
  const identity = typeof body?.identity === "string" ? body.identity : "";
  const operation = body?.operation;
  // Guest session IDs include dot-separated issued-at and signature segments.
  // The web API only forwards this value after validating the signed guest cookie.
  if (!/^[A-Za-z0-9_.-]{1,256}$/.test(identity) || !["planner", "advanced"].includes(operation)) return json({ error: "INVALID_USAGE_REQUEST" }, 400);
  const owner = body.userId ? await env.DB.prepare(`SELECT id, email FROM cbm_users WHERE id = ? LIMIT 1`).bind(body.userId).first() : null;
  let pro = false;
  if (owner) {
    const planIdentifier = env.KELVIQ_WEB_PLAN_IDENTIFIER ?? "";
    pro = Boolean(await env.DB.prepare(`SELECT 1 FROM cbm_billing_subscriptions WHERE user_id = ? AND provider = 'kelviq' AND plan_identifier = ? AND status IN ('active', 'trialing', 'past_due') LIMIT 1`).bind(owner.id, planIdentifier).first());
  }
  const day = new Date().toISOString().slice(0, 10);
  const limit = pro ? Number.MAX_SAFE_INTEGER : operation === "planner" ? (owner ? 20 : 5) : (owner ? 5 : 1);
  const identityKey = await sha256(`${env.CBM_INTERNAL_API_KEY}:${identity}`);
  const current = await env.DB.prepare(`SELECT consumed FROM cbm_usage_daily WHERE identity_key = ? AND operation = ? AND usage_day = ?`).bind(identityKey, operation, day).first();
  if (body.phase === "check") {
    const consumed = Number(current?.consumed ?? 0);
    return json({ allowed: pro || consumed < limit, operation, limit: pro ? null : limit, consumed, plan: pro ? "web_pro" : owner ? "free_account" : "guest" });
  }
  if (body.phase !== "commit") return json({ error: "INVALID_USAGE_PHASE" }, 400);
  const row = await env.DB.prepare(`INSERT INTO cbm_usage_daily (identity_key, operation, usage_day, consumed) VALUES (?, ?, ?, 1) ON CONFLICT(identity_key, operation, usage_day) DO UPDATE SET consumed = cbm_usage_daily.consumed + 1 WHERE cbm_usage_daily.consumed < ? RETURNING consumed`)
    .bind(identityKey, operation, day, limit).first();
  if (!row) return json({ allowed: false, operation, limit, consumed: Number(current?.consumed ?? 0), plan: pro ? "web_pro" : owner ? "free_account" : "guest" }, 429);
  return json({ allowed: true, operation, limit: pro ? null : limit, consumed: Number(row.consumed), plan: pro ? "web_pro" : owner ? "free_account" : "guest" });
}
async function desktopDownload(request, env, platform) {
  if (!internal(request, env)) return json({ error: "UNAUTHORIZED" }, 401);
  const ownerId = request.headers.get("x-cbm-owner-id") ?? "";
  const account = ownerId ? await env.DB.prepare(`SELECT id FROM cbm_users WHERE id = ? LIMIT 1`).bind(ownerId).first() : null;
  if (!account) return json({ error: "AUTH_REQUIRED" }, 401);
  const entitlement = await env.DB.prepare(`SELECT COALESCE(SUM(units), 0) AS units FROM cbm_billing_orders WHERE user_id = ? AND provider = 'kelviq' AND product_type = 'desktop' AND status = 'paid'`).bind(ownerId).first();
  if (Number(entitlement?.units ?? 0) < 1) return json({ error: "DESKTOP_LICENSE_REQUIRED" }, 403);
  const keys = { "windows-x64": "releases/desktop/windows-x64/latest.exe", "windows-x64-msi": "releases/desktop/windows-x64/latest.msi", "linux-x64-appimage": "releases/desktop/linux-x64/latest.AppImage", "linux-x64-deb": "releases/desktop/linux-x64/latest.deb" };
  const key = keys[platform];
  if (!key) return json({ error: "UNSUPPORTED_PLATFORM" }, 400);
  const object = await env.OBJECTS.get(key);
  if (!object) return json({ error: "INSTALLER_NOT_PUBLISHED" }, 404);
  return new Response(object.body, { headers: { "content-type": object.httpMetadata?.contentType ?? "application/octet-stream", "content-length": String(object.size), "content-disposition": `attachment; filename=\"${key.split("/").at(-1)}\"`, "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });
}

async function desktopDevices(request, env, method) {
  if (!internal(request, env)) return json({ error: "UNAUTHORIZED" }, 401);
  const userId = request.headers.get("x-cbm-owner-id") ?? "";
  if (!userId) return json({ error: "OWNER_REQUIRED" }, 400);
  const account = await env.DB.prepare(`SELECT id FROM cbm_users WHERE id = ? LIMIT 1`).bind(userId).first();
  if (!account) return json({ error: "AUTH_REQUIRED" }, 401);
  const paid = await env.DB.prepare(`SELECT COALESCE(SUM(units), 0) AS units FROM cbm_billing_orders WHERE user_id = ? AND provider = 'kelviq' AND product_type = 'desktop' AND status = 'paid'`).bind(userId).first();
  const licensed = Number(paid?.units ?? 0);
  if (licensed < 1) return json({ error: "DESKTOP_LICENSE_REQUIRED" }, 403);

  if (method === "GET") {
    const rows = await env.DB.prepare(`SELECT device_id AS id, device_name AS name, created_at AS createdAt, last_seen_at AS lastSeenAt FROM cbm_desktop_devices WHERE user_id = ? ORDER BY last_seen_at DESC`).bind(userId).all();
    return json({ licensed, used: rows.results.length, devices: rows.results }, 200, { "cache-control": "no-store" });
  }

  const body = await request.json().catch(() => null);
  const deviceId = typeof body?.deviceId === "string" ? body.deviceId : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(deviceId)) return json({ error: "INVALID_DEVICE_ID" }, 400);

  if (method === "DELETE") {
    await env.DB.prepare(`DELETE FROM cbm_desktop_devices WHERE user_id = ? AND device_id = ?`).bind(userId, deviceId).run();
    return json({ ok: true });
  }
  if (method !== "POST") return json({ error: "METHOD_NOT_ALLOWED" }, 405);

  const deviceName = typeof body?.deviceName === "string" ? body.deviceName.trim().slice(0, 100) : "CBM Desktop";
  const now = Date.now();
  const inserted = await env.DB.prepare(`
    INSERT INTO cbm_desktop_devices (user_id, device_id, device_name, created_at, last_seen_at)
    SELECT ?, ?, ?, ?, ?
    WHERE EXISTS (SELECT 1 FROM cbm_desktop_devices WHERE user_id = ? AND device_id = ?)
       OR (SELECT COUNT(*) FROM cbm_desktop_devices WHERE user_id = ?) < ?
    ON CONFLICT(user_id, device_id) DO UPDATE SET device_name = excluded.device_name, last_seen_at = excluded.last_seen_at
    RETURNING device_id
  `).bind(userId, deviceId, deviceName || "CBM Desktop", now, now, userId, deviceId, userId, licensed).first();
  if (!inserted) {
    const current = await env.DB.prepare(`SELECT COUNT(*) AS count FROM cbm_desktop_devices WHERE user_id = ?`).bind(userId).first();
    return json({ error: "DESKTOP_DEVICE_LIMIT_REACHED", licensed, used: Number(current?.count ?? 0) }, 403);
  }
  const current = await env.DB.prepare(`SELECT COUNT(*) AS count FROM cbm_desktop_devices WHERE user_id = ?`).bind(userId).first();
  return json({ ok: true, licensed, used: Number(current?.count ?? 0), deviceId }, 200, { "cache-control": "no-store" });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("origin");
    if (origin && origin !== env.APP_ORIGIN) return json({ error: "INVALID_ORIGIN" }, 403);
    if (request.method === "GET" && url.pathname === "/health") return json({ ok: true, service: "cbm-cloud" });
    if (request.method === "GET" && url.pathname === "/v1/products") {
      if (!env.KELVIQ_API_KEY) return json({ error: "BILLING_NOT_CONFIGURED" }, 503);
      try { return json({ products: await products(env) }, 200, { "cache-control": "public, max-age=300" }); }
      catch { return json({ error: "PRODUCTS_UNAVAILABLE" }, 502); }
    }
    if (request.method === "POST" && url.pathname === "/v1/accounts/action") return accountAction(request, env);
    if (request.method === "GET" && url.pathname === "/v1/accounts/session") return accountSession(request, env);
    if (request.method === "GET" && url.pathname === "/v1/accounts/access") return accountAccess(request, env);
    if (request.method === "POST" && url.pathname === "/v1/accounts/order-status") return accountOrderStatus(request, env);
    if (request.method === "POST" && url.pathname === "/v1/customers/billing") return customerBillingPortal(request, env);
    if (request.method === "POST" && url.pathname === "/v1/usage/consume") return consumeUsage(request, env);
    const desktopDownloadMatch = url.pathname.match(/^\/v1\/desktop\/download\/([a-z0-9-]+)$/);
    if (request.method === "GET" && desktopDownloadMatch) return desktopDownload(request, env, desktopDownloadMatch[1]);
    if (url.pathname === "/v1/desktop/devices" && ["GET", "POST", "DELETE"].includes(request.method)) return desktopDevices(request, env, request.method);
    const accountDataMatch = url.pathname.match(/^\/v1\/accounts\/(projects|scenarios|quotes)(?:\/([A-Za-z0-9_-]{1,128}))?$/);
    if (accountDataMatch) return accountData(request, env, accountDataMatch[1], accountDataMatch[2] ?? "");
    if (request.method === "POST" && url.pathname === "/v1/checkout") return createCheckout(request, env);
    if (request.method === "POST" && url.pathname === "/webhooks/kelviq") return kelviqWebhook(request, env);
    const licenseMatch = url.pathname.match(/^\/v1\/licenses\/(activate|validate|deactivate)$/);
    if (request.method === "POST" && licenseMatch) return licenseRequest(request, env, licenseMatch[1]);

    const shareMatch = url.pathname.match(/^\/v1\/shares(?:\/([a-f0-9]{64}))?$/);
    if (shareMatch && request.method === "GET" && shareMatch[1]) return getShare(shareMatch[1], env);
    if (shareMatch && request.method === "GET" && !shareMatch[1]) {
      if (!internal(request, env)) return json({ error: "UNAUTHORIZED" }, 401);
      const ownerId = request.headers.get("x-cbm-owner-id") ?? "";
      if (!ownerId) return json({ error: "OWNER_REQUIRED" }, 400);
      return listShares(ownerId, env);
    }
    if (shareMatch && request.method === "POST" && !shareMatch[1]) {
      if (!internal(request, env)) return json({ error: "UNAUTHORIZED" }, 401);
      return createShare(request, env);
    }
    if (shareMatch && request.method === "DELETE" && shareMatch[1]) {
      if (!internal(request, env)) return json({ error: "UNAUTHORIZED" }, 401);
      const ownerId = request.headers.get("x-cbm-owner-id") ?? "";
      if (!ownerId) return json({ error: "OWNER_REQUIRED" }, 400);
      return deleteShare(shareMatch[1], ownerId, env);
    }
    return json({ error: "NOT_FOUND" }, 404);
  },
  async scheduled(_event, env, ctx) {
    ctx.waitUntil((async () => {
      const now = Date.now();
      const expired = await env.DB.prepare(`SELECT token, object_key FROM cbm_shares WHERE expires_at IS NOT NULL AND expires_at <= ? LIMIT 500`).bind(now).all();
      for (const share of expired.results) await env.OBJECTS.delete(share.object_key);
      if (expired.results.length) {
        const statements = expired.results.map((share) => env.DB.prepare(`DELETE FROM cbm_shares WHERE token = ?`).bind(share.token));
        await env.DB.batch(statements);
      }
    })());
  },
};
