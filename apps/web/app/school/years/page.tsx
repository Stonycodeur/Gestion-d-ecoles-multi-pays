'use client';
import { useCallback, useEffect, useState } from 'react';
import Shell from '../../../components/Shell';
import { api } from '../../../lib/api';
import { useLang } from '../../../lib/useLang';

const msgOf = (r: { error?: string }) => { try { const e = JSON.parse(r.error ?? '""'); return typeof e === 'string' ? e : Array.isArray(e) ? e.join(', ') : JSON.stringify(e); } catch { return r.error ?? 'error'; } };

/** School years: the current one, and the opening of a new one (fresh data; classes can be carried over and promoted). */
export default function SchoolYears() {
  const { t, l } = useLang();
  const [d, setD] = useState<{ current: any; years: any[] } | null>(null); const [err, setErr] = useState(''); const [msg, setMsg] = useState('');
  const [f, setF] = useState({ label: '', copy_classes: true, make_current: false });
  const load = useCallback(async () => { const r = await api('/school/years'); if (r.ok) setD(r.data); }, []);
  useEffect(() => { void load(); }, [load]);
  const open = async () => {
    setErr(''); setMsg('');
    const r = await api('/school/years', { method: 'POST', online: true, body: { label: f.label || undefined, copy_classes: f.copy_classes, make_current: f.make_current } });
    if (!r.ok) { setErr(msgOf(r)); return; }
    setMsg(t(`Année ${r.data.label} ouverte${r.data.copied_classes ? ` : ${r.data.copied_classes} classe(s) reprise(s).` : '.'}`, `Year ${r.data.label} opened${r.data.copied_classes ? `: ${r.data.copied_classes} class(es) carried over.` : '.'}`));
    setF({ ...f, label: '' }); await load();
  };
  const setCurrent = async (label: string) => { setErr(''); const r = await api(`/school/years/${label}/current`, { method: 'POST', online: true }); if (!r.ok) setErr(msgOf(r)); else window.location.reload(); };
  const [pm, setPm] = useState('');
  const promote = async (label: string) => {
    setErr(''); setPm(''); const r = await api<any>(`/school/years/${label}/promote`, { method: 'POST', online: true, body: {} });
    if (!r.ok || !r.data) { setErr(msgOf(r)); return; }
    const x = r.data; setPm(t(`Élèves déplacés de ${x.from} vers ${x.to} : ${x.promoted} passés au niveau supérieur, ${x.repeated} redoublants, ${x.graduated} diplômés${x.skipped ? `, ${x.skipped} à déplacer à la main` : ''}, ${x.invoices} facture(s) créée(s).`,
      `Students moved from ${x.from} to ${x.to}: ${x.promoted} promoted, ${x.repeated} repeating, ${x.graduated} graduated${x.skipped ? `, ${x.skipped} to move by hand` : ''}, ${x.invoices} invoice(s) issued.`));
  };
  const status = (s: string) => s === 'current' ? t('En cours', 'Current') : s === 'closed' ? t('Clôturée', 'Closed') : t('À venir', 'Upcoming');
  return (
    <Shell>
      <div className="hero"><h1>{t('Années scolaires', 'School years')}</h1>
        <p>{t('Chaque année scolaire repart sur des données neuves : classes, emplois du temps, notes, bulletins et frais sont rattachés à leur année. Les années passées restent consultables.', 'Every school year starts with fresh data: classes, timetables, grades, report cards and fees belong to their year. Past years stay available.')}</p></div>
      {d && <p role="status"><strong>{t('Année en cours :', 'Current year:')}</strong> {d.current.label} <small>({new Date(d.current.starts_on).toLocaleDateString(l)} → {new Date(d.current.ends_on).toLocaleDateString(l)})</small></p>}
      {msg && <p role="status">{msg}</p>}{err && <p role="alert">{err}</p>}
      {pm && <p role="status">{pm}</p>}
      <table><thead><tr><th>{t('Année', 'Year')}</th><th>{t('Début', 'Start')}</th><th>{t('Fin', 'End')}</th><th>{t('Statut', 'Status')}</th><th></th></tr></thead>
        <tbody>{(d?.years ?? []).map((y) => (
          <tr key={y.label}><td><strong>{y.label}</strong></td><td>{new Date(y.starts_on).toLocaleDateString(l)}</td><td>{new Date(y.ends_on).toLocaleDateString(l)}</td>
            <td><span className={`badge ${y.is_current ? 'ok' : 'off'}`}>{status(y.status)}</span></td>
            <td>{!y.is_current && <button onClick={() => setCurrent(y.label)}>{t('Passer à cette année', 'Switch to this year')}</button>} <button className="btn-sec" onClick={() => promote(y.label)} title={t('Déplace les élèves de l’année précédente vers cette année', 'Moves the students of the previous year into this year')}>{t('Reconduire les élèves', 'Carry students over')}</button></td></tr>))}</tbody></table>
      <section aria-labelledby="h-open">
        <h2 id="h-open">{t('Ouvrir une nouvelle année', 'Open a new year')}</h2>
        <div className="form-grid">
          <label>{t('Année (facultatif : la suivante)', 'Year (optional: the next one)')}<input placeholder="2027-2028" value={f.label} onChange={(e) => setF({ ...f, label: e.target.value.trim() })} /></label>
          <label><input type="checkbox" checked={f.copy_classes} onChange={(e) => setF({ ...f, copy_classes: e.target.checked })} /> {t('Reprendre les classes (promues au niveau suivant)', 'Carry classes over (promoted to the next level)')}</label>
          <label><input type="checkbox" checked={f.make_current} onChange={(e) => setF({ ...f, make_current: e.target.checked })} /> {t('En faire l’année en cours maintenant (clôture l’actuelle)', 'Make it the current year now (closes the current one)')}</label>
        </div>
        <p style={{ marginTop: 14 }}><button onClick={open}>{t('Ouvrir l’année', 'Open the year')}</button></p>
      </section>
    </Shell>
  );
}
