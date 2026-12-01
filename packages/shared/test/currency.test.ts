import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rateBetween, convertMinor, chooseCharge, PAYPAL_DEFAULT_CURRENCIES, type FxRate } from '../src/index.ts';

const rates: FxRate[] = [{ base: 'EUR', quote: 'XAF', rate: 655.957 }, { base: 'EUR', quote: 'XOF', rate: 655.957 }, { base: 'EUR', quote: 'USD', rate: 1.1 }];

test('rates: direct, inverse and through a pivot', () => {
  assert.equal(rateBetween(rates, 'EUR', 'XAF'), 655.957);
  assert.ok(Math.abs(rateBetween(rates, 'XAF', 'EUR')! - 1 / 655.957) < 1e-12);
  assert.ok(Math.abs(rateBetween(rates, 'XAF', 'USD')! - 1.1 / 655.957) < 1e-12);
  assert.equal(rateBetween(rates, 'XAF', 'XAF'), 1);
  assert.equal(rateBetween(rates, 'XAF', 'JPY'), null);
});
test('conversion handles currencies without decimals and rounds up', () => {
  assert.equal(convertMinor(655957, 'XAF', 'EUR', 1 / 655.957), 100000);        // 655 957 XAF = 1 000.00 EUR = 100 000 cents
  assert.equal(convertMinor(100000, 'XAF', 'EUR', 1 / 655.957), 15245);         // 152.45 EUR, rounded up (152.4496...)
  assert.equal(convertMinor(100, 'EUR', 'XAF', 655.957), 656);                  // 1.00 EUR = 655.957 XAF -> 656
  assert.throws(() => convertMinor(1.5, 'EUR', 'USD', 1.1));
  assert.throws(() => convertMinor(100, 'EUR', 'USD', 0));
});
test('charge currency: invoice currency when supported, otherwise a supported one with a known rate', () => {
  assert.deepEqual(chooseCharge(rates, 'EUR', 5000, PAYPAL_DEFAULT_CURRENCIES), { currency: 'EUR', amountMinor: 5000, rate: 1 });
  assert.deepEqual(chooseCharge(rates, 'XAF', 655957, PAYPAL_DEFAULT_CURRENCIES, ['EUR']), { currency: 'EUR', amountMinor: 100000, rate: 1 / 655.957 });
  assert.equal(chooseCharge(rates, 'XAF', 1000, ['JPY']), null);
  assert.deepEqual(chooseCharge(rates, 'XAF', 1000, undefined), { currency: 'XAF', amountMinor: 1000, rate: 1 });
});
