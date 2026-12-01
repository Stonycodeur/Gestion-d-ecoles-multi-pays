'use client';
import { useCallback, useEffect, useState } from 'react';
import Shell from './Shell';
import { api, openPdf } from '../lib/api';
import { msgOf } from '../lib/profile';
import { useLang } from '../lib/useLang';

const KINDS = [['diploma', 'Diplôme', 'Diploma'], ['certificate', 'Certificat', 'Certificate'], ['attestation', 'Attestation', 'Attestation']] as const;

/** Diplomas, certificates and attestations: staff issue and cancel them, students and guardians download theirs. Each one carries a QR code that opens the public verification page. */
export function DiplomasScreen() {
  const { t, fr } = useLang();
  const [rows, setRows] = useState<any[]>([]); const [students, setStudents] = useState<any[]>([]); const [err, setErr] = useState(''); const [msg, setMsg] = useState('');
  const [f, setF] = useState({ student_id: '', kind: 'diploma', title: '', mention: '', school_year: '' }); const [staff, setStaff] = useState(false);
  const load = useCallback(async () => { const r = await api<any[]>('/diplomas'); if (!r.ok) { setErr(msgOf(r)); return; } setRows(r.data ?? []); }, []);
  useEffect(() => { void load(); void api<any>('/students?limit=500').then((r) => { if (r.ok) { setStaff(true); const d = r.data; setStudents(Array.isArray(d) ? d : d?.data ?? []); } }); }, [load]);

  const issue = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setMsg('');
    const r = await api<any>('/diplomas', { method: 'POST', online: true, body: { ...f, mention: f.mention || undefined, school_year: f.school_year || undefined } });
    if (!r.ok) { setErr(msgOf(r)); return; }
    setMsg(t(`Document ${r.data.serial} délivré.`, `Document ${r.data.serial} issued.`)); setF({ ...f, title: '', mention: '' }); await load();
  };
  const revoke = async (d: any) => {
    const reason = window.prompt(t('Motif de l’annulation', 'Reason for cancelling')); if (!reason) return;
    const r = await api(`/diplomas/${d.id}/revoke`, { method: 'POST', online: true, body: { reason } }); if (!r.ok) { setErr(msgOf(r)); return; } await load();
  };
  const kindLabel = (k: string) => { const x = KINDS.find((y) => y[0] === k); return x ? (fr ? x[1] : x[2]) : k; };

  return (
    <Shell>
      <div className="page-head"><div><h1>{t('Diplômes et attestations', 'Diplomas and certificates')}</h1><small>{t('Chaque document porte un numéro de série et un QR code qui ouvre une page publique de vérification.', 'Each document has a serial number and a QR code that opens a public verification page.')}</small></div></div>
      {err && <p role="alert">{err}</p>}{msg && <p role="status">{msg}</p>}
      {staff && <form className="form-grid" onSubmit={issue}>
        <label>{t('Élève', 'Student')}<select required value={f.student_id} onChange={(e) => setF({ ...f, student_id: e.target.value })}><option value="">—</option>{students.map((s) => <option key={s.id} value={s.id}>{s.last_name} {s.first_name}</option>)}</select></label>
        <label>{t('Type', 'Type')}<select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{KINDS.map((k) => <option key={k[0]} value={k[0]}>{fr ? k[1] : k[2]}</option>)}</select></label>
        <label>{t('Intitulé', 'Title')}<input required minLength={3} maxLength={200} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
        <label>{t('Mention', 'Distinction')}<input maxLength={60} value={f.mention} onChange={(e) => setF({ ...f, mention: e.target.value })} /></label>
        <label>{t('Année scolaire', 'School year')}<input maxLength={20} value={f.school_year} onChange={(e) => setF({ ...f, school_year: e.target.value })} /></label>
        <button type="submit">{t('Délivrer', 'Issue')}</button>
      </form>}
      <div className="table-wrap"><table><thead><tr><th scope="col">{t('N°', 'No.')}</th><th scope="col">{t('Élève', 'Student')}</th><th scope="col">{t('Document', 'Document')}</th><th scope="col">{t('Statut', 'Status')}</th><th scope="col" /></tr></thead>
        <tbody>{rows.map((d) => <tr key={d.id}><td>{d.serial}</td><td>{d.last_name} {d.first_name}</td><td>{kindLabel(d.kind)} — {d.title}{d.mention ? ` (${d.mention})` : ''}</td>
          <td>{d.status === 'active' ? t('Valide', 'Valid') : `${t('Annulé', 'Cancelled')}${d.revoked_reason ? ` : ${d.revoked_reason}` : ''}`}</td>
          <td><button type="button" className="btn-sec" onClick={() => openPdf(`/diplomas/${d.id}/pdf?locale=${fr ? 'fr' : 'en'}`)}>PDF</button>{' '}
            {staff && d.status === 'active' && <button type="button" className="btn-sec" onClick={() => revoke(d)}>{t('Annuler', 'Cancel')}</button>}</td></tr>)}</tbody></table></div>
    </Shell>
  );
}
