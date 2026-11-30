/** Money is always integer MINOR units (centimes). The number of decimals of a currency comes from ICU (XAF/XOF: 0, EUR/USD: 2),
 *  never from a hard-coded country rule. */
export declare function minorDigits(currency: string): number;
export declare function toMinor(amount: number, currency: string): number;
export declare function fromMinor(minor: number, currency: string): number;
export declare function formatMoney(minor: number, currency: string, locale?: string): string;
export interface Discount {
    type: 'percent' | 'fixed';
    value: number;
    label?: string;
}
export declare function applyDiscounts(baseMinor: number, discounts: Discount[]): {
    discountMinor: number;
    netMinor: number;
};
export interface Installment {
    seq: number;
    due_on: string;
    amount_minor: number;
    paid_minor?: number;
}
/** Splits a total into `count` installments, monthly by default. The sum is exact: the remainder goes to the first installments. */
export declare function splitInstallments(totalMinor: number, count: number, firstDue: string, everyMonths?: number): Installment[];
/** Allocates a payment to the oldest unpaid installments first. */
export declare function allocatePayment(installments: Installment[], amountMinor: number): {
    allocations: {
        seq: number;
        amount_minor: number;
    }[];
    unallocated: number;
};
export type InvoiceStatus = 'open' | 'partial' | 'paid' | 'overdue' | 'cancelled';
export declare function invoiceStatus(installments: Installment[], today: string, cancelled?: boolean): InvoiceStatus;
export interface ReminderRule {
    daysBefore: number[];
    daysAfter: number[];
}
export declare const DEFAULT_REMINDER_RULE: ReminderRule;
/** Reminders due TODAY for unpaid installments (exact day offsets, so a daily job never sends the same one twice). */
export declare function remindersDue(installments: Installment[], today: string, rule?: ReminderRule): {
    seq: number;
    kind: 'before' | 'after';
    days: number;
    open_minor: number;
}[];
/** Signed outgoing/incoming webhooks: HMAC-SHA256 over `${timestamp}.${body}`. */
export declare function signWebhook(secret: string, timestamp: number, body: string): string;
export declare function verifyWebhook(secret: string, timestamp: number, body: string, signature: string, nowSec?: number, toleranceSec?: number): boolean;
export interface BankLine {
    ref: string;
    amount_minor: number;
}
export interface BookedPayment {
    provider_ref: string;
    amount_minor: number;
    status: string;
}
/** Bank statement vs recorded payments. Only `succeeded` payments are expected on the statement. */
export declare function reconcile(bank: BankLine[], booked: BookedPayment[]): {
    matched: string[];
    amountMismatch: {
        ref: string;
        bank: number;
        booked: number;
    }[];
    missingInBooks: string[];
    missingInBank: string[];
};
export interface InvoiceSummary {
    net_minor: number;
    paid_minor: number;
    status: InvoiceStatus;
}
export declare function recoveryStats(invoices: InvoiceSummary[]): {
    billed: number;
    collected: number;
    outstanding: number;
    rate: number;
    overdue_count: number;
};
