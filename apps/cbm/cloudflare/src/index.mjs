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

function productIds(env) {
  return (env.CREEM_PRODUCT_IDS ?? "").split(",").map((id) => id.trim()).filter((id) => /^prod_[A-Za-z0-9]+$/.test(id));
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

async function creem(request, env) {
  const response = await fetch(`${env.CREEM_API_BASE_URL}/v1/${request}`, {
    headers: { "x-api-key": env.CREEM_API_KEY, accept: "application/json" },
  });
  if (!response.ok) throw new Error(`CREEM_UPSTREAM_${response.status}`);
  return response.json();
}

async function products(env) {
  const ids = productIds(env);
  if (!ids.length) return [];
  const data = await creem(`products/search?page_number=1&page_size=100`, env);
  return (data.items ?? []).filter((item) => ids.includes(item.id)).map((item) => ({
    id: item.id,
    name: item.name,
    description: item.description ?? "",
    price: item.price,
    currency: item.currency,
    billingType: item.billing_type,
    billingPeriod: item.billing_period ?? null,
    productUrl: item.product_url ?? null,
  }));
}

async function createCheckout(request, env) {
  if (!env.CREEM_API_KEY) return json({ error: "BILLING_NOT_CONFIGURED" }, 503);
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 8192) return json({ error: "PAYLOAD_TOO_LARGE" }, 413);
  if (!await allowRate(request, env, "checkout", 10, 60 * 60 * 1000)) return json({ error: "RATE_LIMITED" }, 429, { "retry-after": "3600" });
  const body = await request.json().catch(() => null);
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const productId = typeof body?.productId === "string" ? body.productId : "";
  const units = body?.units === undefined ? 1 : body.units;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !productIds(env).includes(productId) || !Number.isInteger(units) || units < 1 || units > 100) {
    return json({ error: "INVALID_CHECKOUT_REQUEST" }, 400);
  }
  let product;
  try { product = await creem(`products?product_id=${encodeURIComponent(productId)}`, env); }
  catch { return json({ error: "PRODUCT_UNAVAILABLE" }, 502); }
  if (product.billing_type === "recurring" && units !== 1) return json({ error: "SUBSCRIPTION_UNITS_MUST_BE_ONE" }, 400);
  if (product.billing_type === "onetime" && product.id !== productId) return json({ error: "PRODUCT_MISMATCH" }, 400);
  const orderRef = crypto.randomUUID();
  const now = Date.now();
  await env.DB.prepare(`INSERT INTO cbm_checkout_orders (order_ref, creem_product_id, customer_email, units, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'pending', ?, ?)`)
    .bind(orderRef, productId, email, units, now, now).run();
  try {
    const response = await fetch(`${env.CREEM_API_BASE_URL}/v1/checkouts`, {
      method: "POST",
      headers: { "x-api-key": env.CREEM_API_KEY, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        product_id: productId,
        units,
        request_id: orderRef,
        customer: { email },
        success_url: `${env.APP_ORIGIN}/pricing?checkout=returned&order=${encodeURIComponent(orderRef)}`,
        metadata: { orderRef, productId },
      }),
    });
    const checkout = await response.json().catch(() => null);
    if (!response.ok || typeof checkout?.checkout_url !== "string") throw new Error(`CREEM_CHECKOUT_${response.status}`);
    await env.DB.prepare(`UPDATE cbm_checkout_orders SET checkout_id = ?, updated_at = ? WHERE order_ref = ?`)
      .bind(checkout.id, Date.now(), orderRef).run();
    return json({ checkoutUrl: checkout.checkout_url });
  } catch {
    await env.DB.prepare(`UPDATE cbm_checkout_orders SET status = 'disputed', updated_at = ? WHERE order_ref = ?`).bind(Date.now(), orderRef).run();
    return json({ error: "CHECKOUT_UNAVAILABLE" }, 502);
  }
}

async function licenseRequest(request, env, action) {
  if (!env.CREEM_API_KEY) return json({ error: "LICENSING_NOT_CONFIGURED" }, 503);
  if (!await allowRate(request, env, `license-${action}`, 30, 60 * 60 * 1000)) return json({ error: "RATE_LIMITED" }, 429, { "retry-after": "3600" });
  const body = await request.json().catch(() => null);
  if (typeof body?.key !== "string" || body.key.length < 12 || body.key.length > 256) return json({ error: "INVALID_LICENSE_KEY" }, 400);
  if (action === "activate" && (typeof body.instance_name !== "string" || body.instance_name.length < 1 || body.instance_name.length > 120)) return json({ error: "INVALID_INSTANCE_NAME" }, 400);
  if ((action === "validate" || action === "deactivate") && (typeof body.instance_id !== "string" || body.instance_id.length < 1 || body.instance_id.length > 200)) return json({ error: "INVALID_INSTANCE_ID" }, 400);
  const upstream = await fetch(`${env.CREEM_API_BASE_URL}/v1/licenses/${action}`, {
    method: "POST",
    headers: { "x-api-key": env.CREEM_API_KEY, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(body),
  });
  const responseBody = await upstream.text();
  return new Response(responseBody, { status: upstream.status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
}

async function verifyCreem(request, env, rawBody) {
  const signature = request.headers.get("creem-signature") ?? "";
  if (!signature || !env.CREEM_WEBHOOK_SECRET) return false;
  const key = await crypto.subtle.importKey("raw", encoder.encode(env.CREEM_WEBHOOK_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(rawBody)));
  const expected = [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return constantTimeEqual(signature.toLowerCase(), expected);
}

async function creemWebhook(request, env) {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 1024 * 1024) return json({ error: "PAYLOAD_TOO_LARGE" }, 413);
  const rawBody = await request.text();
  if (rawBody.length > 1024 * 1024) return json({ error: "PAYLOAD_TOO_LARGE" }, 413);
  if (!await verifyCreem(request, env, rawBody)) return json({ error: "INVALID_SIGNATURE" }, 401);
  let event;
  try { event = JSON.parse(rawBody); } catch { return json({ error: "INVALID_JSON" }, 400); }
  if (typeof event.id !== "string" || typeof event.eventType !== "string" || !event.object) return json({ error: "INVALID_EVENT" }, 400);
  const now = Date.now();
  const inserted = await env.DB.prepare(`INSERT OR IGNORE INTO cbm_creem_events (event_id, event_type, received_at) VALUES (?, ?, ?)`)
    .bind(event.id, event.eventType, now).run();
  if (inserted.meta.changes === 0) {
    const prior = await env.DB.prepare(`SELECT processed_at FROM cbm_creem_events WHERE event_id = ?`).bind(event.id).first();
    if (prior?.processed_at != null) return json({ received: true, duplicate: true });
  }

  const object = event.object;
  const orderRef = object.metadata?.orderRef ?? object.request_id;
  if (event.eventType === "checkout.completed" && typeof orderRef === "string") {
    const order = object.order ?? {};
    const email = object.customer?.email ?? order.customer?.email ?? null;
    await env.DB.prepare(`UPDATE cbm_checkout_orders SET checkout_id = COALESCE(?, checkout_id), creem_order_id = ?, customer_email = COALESCE(?, customer_email), units = COALESCE(?, units), amount = ?, currency = ?, status = 'paid', updated_at = ? WHERE order_ref = ?`)
      .bind(object.id ?? null, typeof order.id === "string" ? order.id : null, email, Number.isInteger(object.units) ? object.units : null, Number.isInteger(order.amount) ? order.amount : null, typeof order.currency === "string" ? order.currency : null, now, orderRef).run();
  } else if (["subscription.active", "subscription.paid", "subscription.update", "subscription.canceled", "subscription.expired", "subscription.paused", "subscription.unpaid"].includes(event.eventType)) {
    const product = object.product;
    const customer = object.customer;
    if (typeof object.id === "string" && typeof product?.id === "string") {
      const status = event.eventType === "subscription.expired" ? "expired" : (object.status ?? event.eventType.replace("subscription.", ""));
      await env.DB.prepare(`INSERT INTO cbm_subscriptions (creem_subscription_id, creem_customer_id, creem_product_id, customer_email, status, current_period_end, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(creem_subscription_id) DO UPDATE SET creem_customer_id = excluded.creem_customer_id, creem_product_id = excluded.creem_product_id, customer_email = excluded.customer_email, status = excluded.status, current_period_end = excluded.current_period_end, updated_at = excluded.updated_at`)
        .bind(object.id, typeof customer?.id === "string" ? customer.id : null, product.id, typeof customer?.email === "string" ? customer.email.toLowerCase() : null, status, object.current_period_end_date ?? null, now).run();
    }
  } else if (event.eventType === "refund.created" || event.eventType === "dispute.created") {
    const order = object.order;
    const orderId = typeof order === "string" ? order : order?.id;
    if (typeof orderId === "string") {
      await env.DB.prepare(`UPDATE cbm_checkout_orders SET status = ?, updated_at = ? WHERE creem_order_id = ?`)
        .bind(event.eventType === "refund.created" ? "refunded" : "disputed", now, orderId).run();
    }
  }
  await env.DB.prepare(`UPDATE cbm_creem_events SET processed_at = ? WHERE event_id = ?`).bind(now, event.id).run();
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

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("origin");
    if (origin && origin !== env.APP_ORIGIN) return json({ error: "INVALID_ORIGIN" }, 403);
    if (request.method === "GET" && url.pathname === "/health") return json({ ok: true, service: "cbm-cloud" });
    if (request.method === "GET" && url.pathname === "/v1/products") {
      if (!env.CREEM_API_KEY) return json({ error: "BILLING_NOT_CONFIGURED" }, 503);
      try { return json({ products: await products(env) }, 200, { "cache-control": "public, max-age=300" }); }
      catch { return json({ error: "PRODUCTS_UNAVAILABLE" }, 502); }
    }
    if (request.method === "POST" && url.pathname === "/v1/checkout") return createCheckout(request, env);
    if (request.method === "POST" && url.pathname === "/webhooks/creem") return creemWebhook(request, env);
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
