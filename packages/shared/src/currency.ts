import { minorDigits } from './payment.ts';

/** Exchange rates: `rate` is the number of `quote` units for 1 `base` unit (e.g. base EUR, quote XAF, rate 655.957). Rates are data set by the platform, never code. */
export interface FxRate { base: string; quote: string; rate: number }

/** Currencies PayPal accepts for a standard checkout (list kept as data of the adapter, extended by PAYPAL_CURRENCIES). */
export const PAYPAL_DEFAULT_CURRENCIES = ['AUD', 'BRL', 'CAD', 'CHF', 'CZK', 'DKK', 'EUR', 'GBP', 'HKD', 'HUF', 'ILS', 'JPY', 'MXN', 'MYR', 'NOK', 'NZD', 'PHP', 'PLN', 'SEK', 'SGD', 'THB', 'TWD', 'USD'] as const;

/** Rate from `from` to `to` (units of `to` for 1 unit of `from`): direct, inverse, or through one pivot currency. Null when unknown. */
export function rateBetween(rates: FxRate[], from: string, to: string): number | null {
  if (from === to) return 1;
  const direct = rates.find((r) => r.base === from && r.quote === to); if (direct) return direct.rate;
  const inverse = rates.find((r) => r.base === to && r.quote === from); if (inverse) return 1 / inverse.rate;
  for (const a of rates) {   // pivot: from -> pivot -> to
    const pivot = a.base === from ? a.quote : a.quote === from ? a.base : null; if (!pivot || pivot === to) continue;
    const first = a.base === from ? a.rate : 1 / a.rate;
    const b = rates.find((r) => (r.base === pivot && r.quote === to) || (r.base === to && r.quote === pivot));
    if (b) return first * (b.base === pivot ? b.rate : 1 / b.rate);
  }
  return null;
}

/** Converts an amount in minor units. The result is rounded UP to the minor unit of the target currency so that the school never receives less than the invoice. */
export function convertMinor(amountMinor: number, from: string, to: string, rate: number): number {
  if (!Number.isInteger(amountMinor) || amountMinor < 0) throw new RangeError('amount must be a non-negative integer (minor units)');
  if (!(rate > 0) || !Number.isFinite(rate)) throw new RangeError('rate must be a positive number');
  const major = (amountMinor / 10 ** minorDigits(from)) * rate;
  return Math.ceil(Math.round(major * 10 ** minorDigits(to) * 1e6) / 1e6);
}

/** Picks the currency to charge: the invoice currency when the gateway supports it, else the preferred currency (then the other supported ones) for which a rate exists. */
export function chooseCharge(rates: FxRate[], invoiceCurrency: string, amountMinor: number, supported: readonly string[] | undefined, preferred: string[] = []):
  { currency: string; amountMinor: number; rate: number } | null {
  if (!supported || supported.includes(invoiceCurrency)) return { currency: invoiceCurrency, amountMinor, rate: 1 };
  for (const c of [...preferred, ...supported]) {
    if (!supported.includes(c)) continue;
    const r = rateBetween(rates, invoiceCurrency, c);
    if (r) return { currency: c, amountMinor: convertMinor(amountMinor, invoiceCurrency, c, r), rate: r };
  }
  return null;
}
