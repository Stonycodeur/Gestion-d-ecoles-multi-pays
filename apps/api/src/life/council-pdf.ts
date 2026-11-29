import PDFDocument from 'pdfkit';

export interface CouncilPvData { school: string; className: string; period: string; year: string; heldOn: string | null; president: string | null; notes: string | null; validated: boolean; locale: string;
  decisions: { student: string; decision: string; appreciation: string | null }[]; }
const L = {
  fr: { title: 'Procès-verbal du conseil de classe', cls: 'Classe', period: 'Période', year: 'Année scolaire', date: 'Date', pres: 'Président', draft: 'PROJET — non validé', ok: 'Validé par la direction', notes: 'Observations', none: 'Aucune décision enregistrée.',
    d: { passage: 'Passage', repeat: 'Redoublement', orientation: 'Orientation', congratulations: 'Félicitations', encouragements: 'Encouragements', honour_roll: 'Tableau d’honneur', work_warning: 'Avertissement travail', conduct_warning: 'Avertissement conduite', blame: 'Blâme', none: 'Sans décision' } },
  en: { title: 'Class council minutes', cls: 'Class', period: 'Period', year: 'School year', date: 'Date', pres: 'Chair', draft: 'DRAFT — not validated', ok: 'Validated by the management', notes: 'Remarks', none: 'No decision recorded.',
    d: { passage: 'Promotion', repeat: 'Repeat year', orientation: 'Guidance', congratulations: 'Congratulations', encouragements: 'Encouragement', honour_roll: 'Honour roll', work_warning: 'Work warning', conduct_warning: 'Conduct warning', blame: 'Reprimand', none: 'No decision' } },
};
export function councilPvPdf(d: CouncilPvData): Promise<Buffer> {
  const t = d.locale.startsWith('en') ? L.en : L.fr;
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 48 }); const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c)); doc.on('end', () => resolve(Buffer.concat(chunks))); doc.on('error', reject);
    doc.fontSize(18).text(d.school, { align: 'center' }).moveDown(0.3).fontSize(14).text(t.title, { align: 'center' }).moveDown(0.5);
    doc.fontSize(10).fillColor(d.validated ? 'green' : 'red').text(d.validated ? t.ok : t.draft, { align: 'center' }).fillColor('black').moveDown();
    doc.fontSize(11).text(`${t.cls}: ${d.className}`).text(`${t.period}: ${d.period}`).text(`${t.year}: ${d.year}`);
    if (d.heldOn) doc.text(`${t.date}: ${d.heldOn}`); if (d.president) doc.text(`${t.pres}: ${d.president}`); doc.moveDown();
    if (!d.decisions.length) doc.text(t.none);
    for (const x of d.decisions) {
      doc.font('Helvetica-Bold').text(`${x.student} — ${(t.d as Record<string, string>)[x.decision] ?? x.decision}`).font('Helvetica');
      if (x.appreciation) doc.text(x.appreciation, { indent: 12 }); doc.moveDown(0.3);
    }
    if (d.notes) doc.moveDown().font('Helvetica-Bold').text(t.notes).font('Helvetica').text(d.notes);
    doc.end();
  });
}
