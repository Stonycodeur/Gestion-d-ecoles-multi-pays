import { reportPdf } from '../pedagogy/pdf';
import { receiptPdf } from '../payments/receipt-pdf';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

describe('letterhead on bulletins and receipts', () => {
  it('draws the school logo and colour on a bulletin and on a receipt, and still works without a logo or with a broken one', async () => {
    const report = { school: 'École Test', student: 'A B', className: '6e A', period: 'T1', year: '2026-2027', locale: 'fr', lines: [{ subject: 'Maths', coefficient: 2, average: '14/20' }], general: '14/20', rank: 1, classSize: 20 };
    const receipt = { school: 'École Test', number: 'R-1', date: '2026-12-03', student: 'A B', invoice: 'F-1', method: 'cash', amount: '100 XAF', balance: '0 XAF', locale: 'fr' };
    const plainReport = await reportPdf(report);
    const brandedReport = await reportPdf({ ...report, logo: PNG, color: '#0b5ed7' });
    const brokenReport = await reportPdf({ ...report, logo: Buffer.from('not an image') });
    const plainReceipt = await receiptPdf(receipt);
    const brandedReceipt = await receiptPdf({ ...receipt, logo: PNG, color: '#0b5ed7' });
    for (const b of [plainReport, brandedReport, brokenReport, plainReceipt, brandedReceipt]) expect(b.subarray(0, 4).toString()).toBe('%PDF');
    expect(brandedReport.length).toBeGreaterThan(plainReport.length);
    expect(brandedReceipt.length).toBeGreaterThan(plainReceipt.length);
  });
});
