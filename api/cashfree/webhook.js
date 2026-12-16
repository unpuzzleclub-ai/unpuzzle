import { json, syncOrder, verifyWebhookSignature } from "../_lib/cashfree.js";

// Cashfree calls this server-to-server, so payments are recorded even if the
// payer closes the browser before returning to the site.
export async function POST(request) {
  const rawBody = await request.text();

  const valid = verifyWebhookSignature(
    rawBody,
    request.headers.get("x-webhook-timestamp"),
    request.headers.get("x-webhook-signature")
  );

  if (!valid) {
    return json({ error: "Invalid signature" }, 401);
  }

  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return json({ error: "Invalid payload" }, 400);
  }

  const orderId = payload?.data?.order?.order_id;
  if (!orderId) return json({ ok: true });

  try {
    // Re-read the order from Cashfree rather than trusting the payload fields.
    await syncOrder(orderId);
    return json({ ok: true });
  } catch (error) {
    console.error("Webhook sync failed", error.details || error);
    // Non-2xx makes Cashfree retry later.
    return json({ error: "Sync failed" }, 500);
  }
}
