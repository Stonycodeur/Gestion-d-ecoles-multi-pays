import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';

export interface DiplomaPdfData { school: string; student: string; kind: 'diploma' | 'certificate' | 'attestation'; title: string; mention: string | null; schoolYear: string | null; issuedOn: string;
  serial: string; url: string; revoked: boolean; locale: string; logo?: Buffer | null; color?: string; }
const L = {
  fr: { kind: { diploma: 'DIPLÔME', certificate: 'CERTIFICAT', attestation: 'ATTESTATION' }, awarded: 'est délivré à', mention: 'Mention', year: 'Année scolaire', on: 'Délivré le', serial: 'N°', scan: 'Vérifier l’authenticité : scannez le QR code', revoked: 'ANNULÉ' },
  en: { kind: { diploma: 'DIPLOMA', certificate: 'CERTIFICATE', attestation: 'ATTESTATION' }, awarded: 'is awarded to', mention: 'Distinction', year: 'School year', on: 'Issued on', serial: 'No.', scan: 'Check authenticity: scan the QR code', revoked: 'CANCELLED' },
};
export async function diplomaPdf(d: DiplomaPdfData): Promise<Buffer> {
  const t = d.locale.startsWith('en') ? L.en : L.fr;
  const qr = await QRCode.toBuffer(d.url, { type: 'png', margin: 1, width: 220, errorCorrectionLevel: 'M' });
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 56 }); const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c)); doc.on('end', () => resolve(Buffer.concat(chunks))); doc.on('error', reject);
    doc.rect(28, 28, doc.page.width - 56, doc.page.height - 56).lineWidth(2).stroke('#444');
    if (d.logo) { try { doc.image(d.logo, 56, 44, { fit: [64, 64] }); } catch { /* unreadable logo: the letterhead falls back to text */ } }
    doc.fillColor(d.color ?? '#000000').fontSize(20).text(d.school, { align: 'center' }).fillColor('#000000').moveDown(0.6);
    doc.fontSize(30).text(t.kind[d.kind], { align: 'center' }).moveDown(0.3).fontSize(16).text(d.title, { align: 'center' }).moveDown(0.8);
    doc.fontSize(12).text(t.awarded, { align: 'center' }).moveDown(0.3).fontSize(24).text(d.student, { align: 'center' }).moveDown(0.6).fontSize(12);
    if (d.mention) doc.text(`${t.mention} : ${d.mention}`, { align: 'center' });
    if (d.schoolYear) doc.text(`${t.year} : ${d.schoolYear}`, { align: 'center' });
    doc.text(`${t.on} ${d.issuedOn}`, { align: 'center' });
    doc.image(qr, 56, doc.page.height - 56 - 110, { width: 90 });
    doc.fontSize(9).text(`${t.serial} ${d.serial}`, 160, doc.page.height - 56 - 70, { width: 400 }).text(t.scan, 160, doc.page.height - 56 - 56, { width: 400 });
    if (d.revoked) doc.save().rotate(-20, { origin: [doc.page.width / 2, doc.page.height / 2] }).fontSize(90).fillColor('red').opacity(0.25).text(t.revoked, 120, doc.page.height / 2 - 50, { align: 'center', width: doc.page.width - 240 }).restore();
    doc.end();
  });
}
