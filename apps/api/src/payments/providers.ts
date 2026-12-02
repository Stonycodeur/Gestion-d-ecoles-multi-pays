import { Injectable } from '@nestjs/common';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { PAYPAL_DEFAULT_CURRENCIES, signWebhook, toMinor, minorDigits, fromMinor, verifyWebhook } from '@ecolemanager/shared';

/** Thrown by an adapter for a genuine event that needs no action (the webhook answers 200 so the provider stops retrying). */
export class IgnoredWebhook extends Error {}

export interface InitiateRequest { reference: string; amountMinor: number; currency: string; payer?: string; country: string }
export interface InitiateResult { providerRef: string; status: 'pending' | 'succeeded'; redirectUrl?: string; instructions?: string }
export interface WebhookEvent { eventId: string; providerRef: string; status: 'succeeded' | 'failed'; amountMinor?: number }

/** A payment provider. `sandbox` and `live` implementations follow the same flow: initiate -> (asynchronous) signed webhook -> confirmation. */
export interface PaymentProvider {
  readonly code: string;
  readonly mode: 'sandbox' | 'live';
  /** Currencies the gateway can charge; undefined = any currency. The service converts the invoice amount when the invoice currency is not in this list. */
  readonly supportedCurrencies?: readonly string[];
  initiate(r: InitiateRequest): Promise<InitiateResult>;
  /** Verifies authenticity and returns the event, or throws. `raw` is the exact body received. */
  parseWebhook(raw: string, headers: Record<string, string | undefined>): WebhookEvent | Promise<WebhookEvent>;
}

const webhookSecret = () => { const s = process.env.PAYMENT_WEBHOOK_SECRET; if (!s || s.length < 16) throw new Error('PAYMENT_WEBHOOK_SECRET (>= 16 chars) is required'); return s; };

/** Sandbox for ALL providers (mobile money, card): same flow as the real ones, confirmation arrives as a signed webhook. */
export class SandboxProvider implements PaymentProvider {
  readonly mode = 'sandbox' as const;
  constructor(readonly code: string, readonly supportedCurrencies?: readonly string[]) {}
  async initiate(r: InitiateRequest): Promise<InitiateResult> {
    return { providerRef: `sbx_${this.code}_${randomUUID()}`, status: 'pending', instructions: `SANDBOX: confirm with POST /payments/<id>/sandbox-confirm (ref ${r.reference})` };
  }
  parseWebhook(raw: string, h: Record<string, string | undefined>): WebhookEvent {
    const ts = Number(h['x-webhook-timestamp']), sig = h['x-webhook-signature'] ?? '';
    if (!verifyWebhook(webhookSecret(), ts, raw, sig)) throw new Error('invalid webhook signature');
    const b = JSON.parse(raw) as { id: string; provider_ref: string; status: 'succeeded' | 'failed'; amount_minor?: number };
    return { eventId: b.id, providerRef: b.provider_ref, status: b.status, amountMinor: b.amount_minor };
  }
  /** Builds a correctly signed event, exactly what the real provider would POST. */
  static signedEvent(providerRef: string, status: 'succeeded' | 'failed', amountMinor: number, eventId: string = randomUUID()) {
    const body = JSON.stringify({ id: eventId, provider_ref: providerRef, status, amount_minor: amountMinor });
    const ts = Math.floor(Date.now() / 1000);
    return { body, headers: { 'x-webhook-timestamp': String(ts), 'x-webhook-signature': signWebhook(webhookSecret(), ts, body) } };
  }
}

/** Stripe Checkout (card). Needs STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET (signature scheme `t=...,v1=...`). */
export class StripeProvider implements PaymentProvider {
  readonly code = 'stripe'; readonly mode = 'live' as const;
  async initiate(r: InitiateRequest): Promise<InitiateResult> {
    const key = process.env.STRIPE_SECRET_KEY; if (!key) throw new Error('STRIPE_SECRET_KEY is not set');
    const form = new URLSearchParams({ mode: 'payment', 'line_items[0][quantity]': '1', 'line_items[0][price_data][currency]': r.currency.toLowerCase(),
      'line_items[0][price_data][unit_amount]': String(r.amountMinor), 'line_items[0][price_data][product_data][name]': r.reference,
      success_url: process.env.PAYMENT_RETURN_URL ?? 'https://example.invalid/paid', cancel_url: process.env.PAYMENT_RETURN_URL ?? 'https://example.invalid/cancelled', client_reference_id: r.reference });
    const res = await fetch('https://api.stripe.com/v1/checkout/sessions', { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/x-www-form-urlencoded' }, body: form });
    if (!res.ok) throw new Error(`Stripe error ${res.status}`);
    const j = (await res.json()) as { id: string; url: string };
    return { providerRef: j.id, status: 'pending', redirectUrl: j.url };
  }
  parseWebhook(raw: string, h: Record<string, string | undefined>): WebhookEvent {
    const secret = process.env.STRIPE_WEBHOOK_SECRET; if (!secret) throw new Error('STRIPE_WEBHOOK_SECRET is not set');
    const parts = Object.fromEntries((h['stripe-signature'] ?? '').split(',').map((kv) => kv.split('=') as [string, string]));
    if (!verifyWebhook(secret, Number(parts.t), raw, parts.v1 ?? '')) throw new Error('invalid Stripe signature');
    const e = JSON.parse(raw) as { id: string; type: string; data: { object: { id: string; amount_total?: number } } };
    return { eventId: e.id, providerRef: e.data.object.id, status: e.type === 'checkout.session.completed' ? 'succeeded' : 'failed', amountMinor: e.data.object.amount_total };
  }
}

/** Airtel Money collection API (OAuth2 client credentials + merchant payment). Needs AIRTEL_BASE_URL, AIRTEL_CLIENT_ID, AIRTEL_CLIENT_SECRET.
 *  Callback authenticity: the operator callback is verified with the shared HMAC (AIRTEL_CALLBACK_SECRET) configured on the merchant account. */
export class AirtelMoneyProvider implements PaymentProvider {
  readonly code = 'airtel_money'; readonly mode = 'live' as const;
  private async token(): Promise<string> {
    const base = process.env.AIRTEL_BASE_URL, id = process.env.AIRTEL_CLIENT_ID, secret = process.env.AIRTEL_CLIENT_SECRET;
    if (!base || !id || !secret) throw new Error('AIRTEL_BASE_URL / AIRTEL_CLIENT_ID / AIRTEL_CLIENT_SECRET are required');
    const r = await fetch(`${base}/auth/oauth2/token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_id: id, client_secret: secret, grant_type: 'client_credentials' }) });
    if (!r.ok) throw new Error(`Airtel auth error ${r.status}`);
    return ((await r.json()) as { access_token: string }).access_token;
  }
  async initiate(r: InitiateRequest): Promise<InitiateResult> {
    if (!r.payer) throw new Error('payer phone number is required for Mobile Money');
    const tx = randomUUID();
    const res = await fetch(`${process.env.AIRTEL_BASE_URL}/merchant/v2/payments/`, { method: 'POST',
      headers: { authorization: `Bearer ${await this.token()}`, 'content-type': 'application/json', 'X-Country': r.country, 'X-Currency': r.currency },
      body: JSON.stringify({ reference: r.reference, subscriber: { country: r.country, currency: r.currency, msisdn: r.payer }, transaction: { amount: r.amountMinor, country: r.country, currency: r.currency, id: tx } }) });
    if (!res.ok) throw new Error(`Airtel payment error ${res.status}`);
    return { providerRef: tx, status: 'pending', instructions: 'Validez la demande sur votre téléphone / approve the prompt on your phone' };
  }
  parseWebhook(raw: string, h: Record<string, string | undefined>): WebhookEvent {
    const secret = process.env.AIRTEL_CALLBACK_SECRET; if (!secret) throw new Error('AIRTEL_CALLBACK_SECRET is not set');
    if (!verifyWebhook(secret, Number(h['x-webhook-timestamp']), raw, h['x-webhook-signature'] ?? '')) throw new Error('invalid callback signature');
    const b = JSON.parse(raw) as { transaction: { id: string; status_code: string; airtel_money_id?: string } };
    return { eventId: b.transaction.airtel_money_id ?? `${b.transaction.id}:${b.transaction.status_code}`, providerRef: b.transaction.id, status: b.transaction.status_code === 'TS' ? 'succeeded' : 'failed' };
  }
}

/** Moov Money: generic HTTPS collection adapter configured by MOOV_BASE_URL / MOOV_API_KEY / MOOV_CALLBACK_SECRET.
 *  The exact payload is operator-specific: it must be aligned with the documentation delivered with the merchant account (docs/INTEGRATIONS.md). */
export class MoovMoneyProvider implements PaymentProvider {
  readonly code = 'moov_money'; readonly mode = 'live' as const;
  async initiate(r: InitiateRequest): Promise<InitiateResult> {
    const base = process.env.MOOV_BASE_URL, key = process.env.MOOV_API_KEY;
    if (!base || !key) throw new Error('MOOV_BASE_URL / MOOV_API_KEY are required');
    if (!r.payer) throw new Error('payer phone number is required for Mobile Money');
    const ref = randomUUID();
    const res = await fetch(`${base}/collections`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ reference: ref, merchant_reference: r.reference, msisdn: r.payer, amount: r.amountMinor, currency: r.currency }) });
    if (!res.ok) throw new Error(`Moov payment error ${res.status}`);
    return { providerRef: ref, status: 'pending', instructions: 'Validez la demande sur votre téléphone / approve the prompt on your phone' };
  }
  parseWebhook(raw: string, h: Record<string, string | undefined>): WebhookEvent {
    const secret = process.env.MOOV_CALLBACK_SECRET; if (!secret) throw new Error('MOOV_CALLBACK_SECRET is not set');
    if (!verifyWebhook(secret, Number(h['x-webhook-timestamp']), raw, h['x-webhook-signature'] ?? '')) throw new Error('invalid callback signature');
    const b = JSON.parse(raw) as { id: string; reference: string; status: string };
    return { eventId: b.id, providerRef: b.reference, status: b.status === 'SUCCESS' ? 'succeeded' : 'failed' };
  }
}


/** Orange Money Web Payment (OAuth2 client credentials, then a payment page the payer opens). Needs ORANGE_BASE_URL, ORANGE_CLIENT_ID, ORANGE_CLIENT_SECRET, ORANGE_MERCHANT_KEY,
 *  ORANGE_NOTIF_URL (the platform webhook) and ORANGE_CALLBACK_SECRET (HMAC shared with the gateway or proxy that forwards the notification, see docs/INTEGRATIONS.md). */
export class OrangeMoneyProvider implements PaymentProvider {
  readonly code = 'orange_money'; readonly mode = 'live' as const;
  async initiate(r: InitiateRequest): Promise<InitiateResult> {
    const base = process.env.ORANGE_BASE_URL, id = process.env.ORANGE_CLIENT_ID, secret = process.env.ORANGE_CLIENT_SECRET, merchant = process.env.ORANGE_MERCHANT_KEY, notif = process.env.ORANGE_NOTIF_URL;
    if (!base || !id || !secret || !merchant || !notif) throw new Error('ORANGE_BASE_URL / ORANGE_CLIENT_ID / ORANGE_CLIENT_SECRET / ORANGE_MERCHANT_KEY / ORANGE_NOTIF_URL are required');
    const t = await fetch(`${base}/oauth/v3/token`, { method: 'POST', headers: { authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`, 'content-type': 'application/x-www-form-urlencoded' }, body: 'grant_type=client_credentials' });
    if (!t.ok) throw new Error(`Orange auth error ${t.status}`);
    const token = ((await t.json()) as { access_token: string }).access_token;
    const ret = process.env.PAYMENT_RETURN_URL ?? 'https://example.org/payments/return';
    const res = await fetch(`${base}/orange-money-webpay/${r.country.toLowerCase()}/v1/webpayment`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ merchant_key: merchant, currency: r.currency, order_id: r.reference, amount: fromMinor(r.amountMinor, r.currency), return_url: ret, cancel_url: ret, notif_url: notif, lang: 'fr', reference: r.reference }) });
    if (!res.ok) throw new Error(`Orange payment error ${res.status}`);
    const b = (await res.json()) as { payment_url: string; pay_token: string };
    return { providerRef: b.pay_token, status: 'pending', redirectUrl: b.payment_url, instructions: 'Ouvrez la page Orange Money / open the Orange Money page' };
  }
  parseWebhook(raw: string, h: Record<string, string | undefined>): WebhookEvent {
    const secret = process.env.ORANGE_CALLBACK_SECRET; if (!secret) throw new Error('ORANGE_CALLBACK_SECRET is not set');
    if (!verifyWebhook(secret, Number(h['x-webhook-timestamp']), raw, h['x-webhook-signature'] ?? '')) throw new Error('invalid callback signature');
    const b = JSON.parse(raw) as { pay_token: string; status: string; txnid?: string };
    return { eventId: b.txnid ?? `${b.pay_token}:${b.status}`, providerRef: b.pay_token, status: b.status === 'SUCCESS' ? 'succeeded' : 'failed' };
  }
}

/** Wave Checkout (API key, hosted payment page, signed webhook). Needs WAVE_API_KEY, WAVE_WEBHOOK_SECRET; WAVE_BASE_URL defaults to https://api.wave.com.
 *  Wave only charges XOF (and GMD, GHS, UGX per account): the service converts the invoice with the configured rates (supportedCurrencies). */
export class WaveProvider implements PaymentProvider {
  readonly code = 'wave'; readonly mode = 'live' as const;
  readonly supportedCurrencies = (process.env.WAVE_CURRENCIES ?? 'XOF').split(',').map((c) => c.trim().toUpperCase()).filter(Boolean);
  async initiate(r: InitiateRequest): Promise<InitiateResult> {
    const key = process.env.WAVE_API_KEY; if (!key) throw new Error('WAVE_API_KEY is required');
    const ret = process.env.PAYMENT_RETURN_URL ?? 'https://example.org/payments/return';
    const res = await fetch(`${process.env.WAVE_BASE_URL ?? 'https://api.wave.com'}/v1/checkout/sessions`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', 'idempotency-key': r.reference },
      body: JSON.stringify({ amount: String(fromMinor(r.amountMinor, r.currency)), currency: r.currency, client_reference: r.reference, success_url: ret, error_url: ret }) });
    if (!res.ok) throw new Error(`Wave checkout error ${res.status}`);
    const b = (await res.json()) as { id: string; wave_launch_url: string };
    return { providerRef: b.id, status: 'pending', redirectUrl: b.wave_launch_url, instructions: 'Ouvrez Wave pour payer / open Wave to pay' };
  }
  /** Header `Wave-Signature: t=<unix>,v1=<hex>`: HMAC-SHA256 of `<t><raw body>` with the webhook secret; five minutes of tolerance. */
  parseWebhook(raw: string, h: Record<string, string | undefined>): WebhookEvent {
    const secret = process.env.WAVE_WEBHOOK_SECRET; if (!secret) throw new Error('WAVE_WEBHOOK_SECRET is not set');
    const parts = Object.fromEntries((h['wave-signature'] ?? '').split(',').map((x) => x.split('=') as [string, string]));
    const t = Number(parts.t); const sig = String(parts.v1 ?? '');
    if (!Number.isFinite(t) || Math.abs(Date.now() / 1000 - t) > 300) throw new Error('stale or missing Wave signature');
    const want = createHmac('sha256', secret).update(`${parts.t}${raw}`).digest('hex');
    if (sig.length !== want.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(want))) throw new Error('invalid callback signature');
    const e = JSON.parse(raw) as { id: string; type: string; data: { id: string; amount?: string; currency?: string } };
    if (e.type !== 'checkout.session.completed' && e.type !== 'checkout.session.payment_failed') throw new IgnoredWebhook(e.type);
    const minor = e.data.amount !== undefined && e.data.currency ? toMinor(Number(e.data.amount), e.data.currency) : undefined;
    return { eventId: e.id, providerRef: e.data.id, status: e.type === 'checkout.session.completed' ? 'succeeded' : 'failed', amountMinor: minor };
  }
}

/** MTN MoMo Collection (request to pay): subscription key + API user, bearer token per call. Needs MTN_BASE_URL, MTN_SUBSCRIPTION_KEY, MTN_API_USER, MTN_API_KEY, MTN_TARGET_ENV,
 *  MTN_CALLBACK_URL and MTN_CALLBACK_SECRET (HMAC shared with the gateway or proxy forwarding the callback, see docs/INTEGRATIONS.md). */
export class MtnMomoProvider implements PaymentProvider {
  readonly code = 'mtn_momo'; readonly mode = 'live' as const;
  async initiate(r: InitiateRequest): Promise<InitiateResult> {
    const base = process.env.MTN_BASE_URL, sub = process.env.MTN_SUBSCRIPTION_KEY, user = process.env.MTN_API_USER, key = process.env.MTN_API_KEY, env = process.env.MTN_TARGET_ENV, cb = process.env.MTN_CALLBACK_URL;
    if (!base || !sub || !user || !key || !env) throw new Error('MTN_BASE_URL / MTN_SUBSCRIPTION_KEY / MTN_API_USER / MTN_API_KEY / MTN_TARGET_ENV are required');
    if (!r.payer) throw new Error('payer phone number is required for Mobile Money');
    const t = await fetch(`${base}/collection/token/`, { method: 'POST', headers: { authorization: `Basic ${Buffer.from(`${user}:${key}`).toString('base64')}`, 'ocp-apim-subscription-key': sub } });
    if (!t.ok) throw new Error(`MTN auth error ${t.status}`);
    const token = ((await t.json()) as { access_token: string }).access_token; const ref = randomUUID();
    const res = await fetch(`${base}/collection/v1_0/requesttopay`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'x-reference-id': ref, 'x-target-environment': env, 'ocp-apim-subscription-key': sub, 'content-type': 'application/json', ...(cb ? { 'x-callback-url': cb } : {}) },
      body: JSON.stringify({ amount: String(fromMinor(r.amountMinor, r.currency)), currency: r.currency, externalId: r.reference, payer: { partyIdType: 'MSISDN', partyId: r.payer }, payerMessage: r.reference, payeeNote: r.reference }) });
    if (res.status !== 202) throw new Error(`MTN payment error ${res.status}`);
    return { providerRef: ref, status: 'pending', instructions: 'Validez la demande MTN MoMo sur votre téléphone / approve the MTN MoMo prompt on your phone' };
  }
  parseWebhook(raw: string, h: Record<string, string | undefined>): WebhookEvent {
    const secret = process.env.MTN_CALLBACK_SECRET; if (!secret) throw new Error('MTN_CALLBACK_SECRET is not set');
    if (!verifyWebhook(secret, Number(h['x-webhook-timestamp']), raw, h['x-webhook-signature'] ?? '')) throw new Error('invalid callback signature');
    const b = JSON.parse(raw) as { referenceId?: string; externalId?: string; financialTransactionId?: string; status: string };
    const ref = b.referenceId ?? ''; if (!ref) throw new Error('referenceId missing');
    if (b.status === 'PENDING') throw new IgnoredWebhook('pending');
    return { eventId: b.financialTransactionId ?? `${ref}:${b.status}`, providerRef: ref, status: b.status === 'SUCCESSFUL' ? 'succeeded' : 'failed' };
  }
}

/** The PayPal currency list: PAYPAL_CURRENCIES (comma separated) replaces the default when PayPal opens the account to more currencies. */
export const paypalCurrencies = (): readonly string[] => (process.env.PAYPAL_CURRENCIES ? process.env.PAYPAL_CURRENCIES.split(',').map((c) => c.trim().toUpperCase()).filter(Boolean) : PAYPAL_DEFAULT_CURRENCIES);

/** PayPal Checkout (Orders v2). Needs PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET, PAYPAL_WEBHOOK_ID; PAYPAL_BASE_URL defaults to production (use https://api-m.sandbox.paypal.com for tests).
 *  Flow: create an order -> the payer approves on PayPal -> the signed webhook CHECKOUT.ORDER.APPROVED makes us capture the order -> the payment is confirmed once. */
export class PaypalProvider implements PaymentProvider {
  readonly code = 'paypal'; readonly mode = 'live' as const;
  get supportedCurrencies() { return paypalCurrencies(); }
  private base = () => process.env.PAYPAL_BASE_URL ?? 'https://api-m.paypal.com';
  private async token(): Promise<string> {
    const id = process.env.PAYPAL_CLIENT_ID, secret = process.env.PAYPAL_CLIENT_SECRET;
    if (!id || !secret) throw new Error('PAYPAL_CLIENT_ID / PAYPAL_CLIENT_SECRET are required');
    const r = await fetch(`${this.base()}/v1/oauth2/token`, { method: 'POST', headers: { authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`, 'content-type': 'application/x-www-form-urlencoded' }, body: 'grant_type=client_credentials' });
    if (!r.ok) throw new Error(`PayPal auth error ${r.status}`);
    return ((await r.json()) as { access_token: string }).access_token;
  }
  async initiate(r: InitiateRequest): Promise<InitiateResult> {
    const ret = process.env.PAYMENT_RETURN_URL ?? 'https://example.invalid/paid';
    const res = await fetch(`${this.base()}/v2/checkout/orders`, { method: 'POST', headers: { authorization: `Bearer ${await this.token()}`, 'content-type': 'application/json', 'paypal-request-id': r.reference + ':' + r.amountMinor },
      body: JSON.stringify({ intent: 'CAPTURE', purchase_units: [{ reference_id: r.reference, custom_id: r.reference, amount: { currency_code: r.currency, value: (r.amountMinor / 10 ** minorDigits(r.currency)).toFixed(minorDigits(r.currency)) } }],
        payment_source: { paypal: { experience_context: { return_url: ret, cancel_url: ret, user_action: 'PAY_NOW' } } } }) });
    if (!res.ok) throw new Error(`PayPal order error ${res.status}`);
    const j = (await res.json()) as { id: string; links?: { rel: string; href: string }[] };
    return { providerRef: j.id, status: 'pending', redirectUrl: j.links?.find((l) => l.rel === 'payer-action' || l.rel === 'approve')?.href };
  }
  /** Authenticity: PayPal verifies its own signature (verify-webhook-signature) with our webhook id. */
  async parseWebhook(raw: string, h: Record<string, string | undefined>): Promise<WebhookEvent> {
    const webhookId = process.env.PAYPAL_WEBHOOK_ID; if (!webhookId) throw new Error('PAYPAL_WEBHOOK_ID is not set');
    const e = JSON.parse(raw) as { id: string; event_type: string; resource: Record<string, any> };
    const ver = await fetch(`${this.base()}/v1/notifications/verify-webhook-signature`, { method: 'POST', headers: { authorization: `Bearer ${await this.token()}`, 'content-type': 'application/json' },
      body: JSON.stringify({ auth_algo: h['paypal-auth-algo'], cert_url: h['paypal-cert-url'], transmission_id: h['paypal-transmission-id'], transmission_sig: h['paypal-transmission-sig'], transmission_time: h['paypal-transmission-time'], webhook_id: webhookId, webhook_event: e }) });
    if (!ver.ok || ((await ver.json()) as { verification_status?: string }).verification_status !== 'SUCCESS') throw new Error('invalid PayPal signature');
    const amount = (a: any) => (a?.value && a?.currency_code ? toMinor(Number(a.value), String(a.currency_code)) : undefined);
    if (e.event_type === 'CHECKOUT.ORDER.APPROVED') {   // capture once approved (PayPal-Request-Id makes the capture itself idempotent)
      const cap = await fetch(`${this.base()}/v2/checkout/orders/${encodeURIComponent(e.resource.id)}/capture`, { method: 'POST', headers: { authorization: `Bearer ${await this.token()}`, 'content-type': 'application/json', 'paypal-request-id': `capture:${e.resource.id}` }, body: '{}' });
      if (!cap.ok) return { eventId: e.id, providerRef: e.resource.id, status: 'failed' };
      const c = (await cap.json()) as { status: string; purchase_units?: { payments?: { captures?: { amount?: unknown }[] } }[] };
      const a = c.purchase_units?.[0]?.payments?.captures?.[0]?.amount;
      return { eventId: e.id, providerRef: e.resource.id, status: c.status === 'COMPLETED' ? 'succeeded' : 'failed', amountMinor: amount(a) };
    }
    if (e.event_type === 'PAYMENT.CAPTURE.DENIED' || e.event_type === 'PAYMENT.CAPTURE.DECLINED') return { eventId: e.id, providerRef: String(e.resource?.supplementary_data?.related_ids?.order_id ?? ''), status: 'failed' };
    throw new IgnoredWebhook(`event ${e.event_type} needs no action`);
  }
}

/** Providers by country configuration code. PAYMENT_MODE=live uses the real ones; anything else (default) the sandbox. */
@Injectable()
export class PaymentProviders {
  private cache = new Map<string, PaymentProvider>();
  get(code: string): PaymentProvider {
    const live = process.env.PAYMENT_MODE === 'live';
    const key = `${code}:${live}`;
    if (!this.cache.has(key)) {
      const p = !live ? new SandboxProvider(code, code === 'paypal' ? paypalCurrencies() : undefined) : code === 'stripe' ? new StripeProvider() : code === 'airtel_money' ? new AirtelMoneyProvider() : code === 'moov_money' ? new MoovMoneyProvider() : code === 'orange_money' ? new OrangeMoneyProvider() : code === 'wave' ? new WaveProvider() : code === 'mtn_momo' ? new MtnMomoProvider() : code === 'paypal' ? new PaypalProvider() : null;
      if (!p) throw new Error(`no live provider for ${code}`);
      this.cache.set(key, p);
    }
    return this.cache.get(key)!;
  }
}
