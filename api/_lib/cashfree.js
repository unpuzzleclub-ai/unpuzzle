import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

// Server-only. Never import this file from src/: it reads secret keys.

const CASHFREE_API_VERSION = '2025-01-01';

export const PAYMENT_STATUS = {
  PENDING: 'Payment Pending',
  FAILED: 'Payment Failed',
  VERIFIED: 'Verified',
};

function requireEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing server environment variable ${name}`);
  return value;
}

function cashfreeBaseUrl() {
  return process.env.CASHFREE_ENV === 'production'
    ? 'https://api.cashfree.com/pg'
    : 'https://sandbox.cashfree.com/pg';
}

export async function cashfreeRequest(path, { method = 'GET', body } = {}) {
  const response = await fetch(`${cashfreeBaseUrl()}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'x-api-version': CASHFREE_API_VERSION,
      'x-client-id': requireEnv('CASHFREE_APP_ID'),
      'x-client-secret': requireEnv('CASHFREE_SECRET_KEY'),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error(
      data.message || `Cashfree request failed (${response.status})`,
    );
    error.status = response.status;
    error.details = data;
    throw error;
  }

  return data;
}

let adminClient;

// Uses the service-role key so the API can update payment status, which the
// public (anon) key must not be allowed to do.
export function supabaseAdmin() {
  if (!adminClient) {
    adminClient = createClient(
      process.env.SUPABASE_URL || import.meta.env.VITE_SUPABASE_URL,
      requireEnv('SUPABASE_SERVICE_ROLE_KEY'),
      { auth: { persistSession: false } },
    );
  }
  return adminClient;
}

export function verifyWebhookSignature(rawBody, timestamp, signature) {
  if (!rawBody || !timestamp || !signature) return false;

  const expected = crypto
    .createHmac('sha256', requireEnv('CASHFREE_SECRET_KEY'))
    .update(timestamp + rawBody)
    .digest('base64');

  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Reads the order's real state from Cashfree and writes it to the
// registration. Used by both the return page and the webhook, so whichever
// arrives first wins and the other is a no-op.
export async function syncOrder(orderId) {
  const supabase = supabaseAdmin();

  const { data: registration, error: fetchError } = await supabase
    .from('tournament_registrations')
    .select(
      'id, payment_status, tournament_id, tournament_name, tournament_date, tournament_venue, tournament_fee, student_name, category, cashfree_order_id',
    )
    .eq('cashfree_order_id', orderId)
    .maybeSingle();

  if (fetchError) throw fetchError;
  if (!registration) return null;

  // Already confirmed: nothing more to learn from Cashfree.
  if (registration.payment_status === PAYMENT_STATUS.VERIFIED) {
    return registration;
  }

  const order = await cashfreeRequest(`/orders/${encodeURIComponent(orderId)}`);
  const payments = await cashfreeRequest(
    `/orders/${encodeURIComponent(orderId)}/payments`,
  ).catch(() => []);

  const successfulPayment = Array.isArray(payments)
    ? payments.find((payment) => payment.payment_status === 'SUCCESS')
    : null;

  const latestPayment =
    Array.isArray(payments) && payments.length
      ? [...payments].sort(
          (a, b) =>
            new Date(b.payment_time || 0) - new Date(a.payment_time || 0),
        )[0]
      : null;

  let nextStatus = registration.payment_status;
  const update = {};

  const amountMatches =
    Number(order.order_amount) === Number(registration.tournament_fee);

  if (order.order_status === 'PAID' && amountMatches) {
    nextStatus = PAYMENT_STATUS.VERIFIED;
    update.cf_payment_id = successfulPayment?.cf_payment_id
      ? String(successfulPayment.cf_payment_id)
      : null;
    update.payment_method = successfulPayment?.payment_group || null;
    update.paid_at =
      successfulPayment?.payment_completion_time || new Date().toISOString();
  } else if (
    ['EXPIRED', 'TERMINATED'].includes(order.order_status) ||
    ['FAILED', 'USER_DROPPED', 'CANCELLED'].includes(
      latestPayment?.payment_status,
    )
  ) {
    nextStatus = PAYMENT_STATUS.FAILED;
  }

  if (
    nextStatus !== registration.payment_status ||
    Object.keys(update).length
  ) {
    update.payment_status = nextStatus;

    const { error: updateError } = await supabase
      .from('tournament_registrations')
      .update(update)
      .eq('id', registration.id)
      .neq('payment_status', PAYMENT_STATUS.VERIFIED);

    if (updateError) throw updateError;
  }

  return { ...registration, ...update, payment_status: nextStatus };
}

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}
