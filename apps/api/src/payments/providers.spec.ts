import { createHmac } from 'node:crypto';
import { signWebhook } from '@ecolemanager/shared';
import { IgnoredWebhook, MtnMomoProvider, OrangeMoneyProvider, PaymentProviders, WaveProvider } from './providers';

describe('live Mobile Money adapters (no network: webhook authenticity and mapping)', () => {
  const env = { ...process.env };
  afterEach(() => { process.env = { ...env }; });

  it('Wave: verifies the Wave-Signature header, maps events, ignores others, refuses stale or forged calls', () => {
    process.env.WAVE_WEBHOOK_SECRET = 'wave-secret-for-tests';
    const w = new WaveProvider(); const t = Math.floor(Date.now() / 1000);
    const body = JSON.stringify({ id: 'EV_1', type: 'checkout.session.completed', data: { id: 'cos-1', amount: '15000', currency: 'XOF' } });
    const sig = (ts: number, b: string) => `t=${ts},v1=${createHmac('sha256', 'wave-secret-for-tests').update(`${ts}${b}`).digest('hex')}`;
    expect(w.parseWebhook(body, { 'wave-signature': sig(t, body) })).toEqual({ eventId: 'EV_1', providerRef: 'cos-1', status: 'succeeded', amountMinor: 15000 });
    const failed = JSON.stringify({ id: 'EV_2', type: 'checkout.session.payment_failed', data: { id: 'cos-1' } });
    expect(w.parseWebhook(failed, { 'wave-signature': sig(t, failed) }).status).toBe('failed');
    const other = JSON.stringify({ id: 'EV_3', type: 'merchant.payment_received', data: { id: 'x' } });
    expect(() => w.parseWebhook(other, { 'wave-signature': sig(t, other) })).toThrow(IgnoredWebhook);
    expect(() => w.parseWebhook(body, { 'wave-signature': sig(t, body + ' ') })).toThrow('invalid callback signature');
    expect(() => w.parseWebhook(body, { 'wave-signature': sig(t - 3600, body) })).toThrow('stale');
    expect(() => w.parseWebhook(body, {})).toThrow();
    expect(w.supportedCurrencies).toEqual(['XOF']);
  });

  it('Orange Money and MTN MoMo: HMAC-signed callbacks are mapped, forged ones refused', () => {
    process.env.ORANGE_CALLBACK_SECRET = 'orange-secret-for-tests'; process.env.MTN_CALLBACK_SECRET = 'mtn-secret-for-tests';
    const t = Math.floor(Date.now() / 1000);
    const o = JSON.stringify({ pay_token: 'PT1', status: 'SUCCESS', txnid: 'MP123' });
    const oh = { 'x-webhook-timestamp': String(t), 'x-webhook-signature': signWebhook('orange-secret-for-tests', t, o) };
    expect(new OrangeMoneyProvider().parseWebhook(o, oh)).toEqual({ eventId: 'MP123', providerRef: 'PT1', status: 'succeeded' });
    expect(() => new OrangeMoneyProvider().parseWebhook(o, { ...oh, 'x-webhook-signature': signWebhook('wrong', t, o) })).toThrow('invalid callback signature');
    const m = JSON.stringify({ referenceId: 'ref-1', status: 'FAILED' });
    const mh = { 'x-webhook-timestamp': String(t), 'x-webhook-signature': signWebhook('mtn-secret-for-tests', t, m) };
    expect(new MtnMomoProvider().parseWebhook(m, mh)).toMatchObject({ providerRef: 'ref-1', status: 'failed' });
    const pend = JSON.stringify({ referenceId: 'ref-1', status: 'PENDING' });
    expect(() => new MtnMomoProvider().parseWebhook(pend, { ...mh, 'x-webhook-signature': signWebhook('mtn-secret-for-tests', t, pend) })).toThrow(IgnoredWebhook);
  });

  it('the factory returns the sandbox by default and the live adapters when PAYMENT_MODE=live', () => {
    const f = new PaymentProviders();
    for (const c of ['orange_money', 'wave', 'mtn_momo']) expect(f.get(c).mode).toBe('sandbox');
    process.env.PAYMENT_MODE = 'live'; process.env.WAVE_WEBHOOK_SECRET = 'x'.repeat(20);
    const live = new PaymentProviders();
    expect(live.get('orange_money')).toBeInstanceOf(OrangeMoneyProvider); expect(live.get('wave')).toBeInstanceOf(WaveProvider); expect(live.get('mtn_momo')).toBeInstanceOf(MtnMomoProvider);
  });
});
