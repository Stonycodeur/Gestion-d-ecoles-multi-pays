'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Shell from './Shell';
import { api, openPdf } from '../lib/api';
import { msgOf } from '../lib/profile';
import { useLang } from '../lib/useLang';

type Opt = [string, string, string];
interface Field { n: string; fr: string; en: string; kind: 'text' | 'date' | 'number' | 'select' | 'student' | 'class' | 'ref' | 'check' | 'list'; opts?: Opt[]; ref?: string; req?: boolean; def?: string }
interface Tab { key: string; fr: string; en: string; res: string; fields: Field[]; cols: string[]; actions?: ('validate' | 'return' | 'pv' | 'invoice')[]; toolbar?: 'remind' }
export type LifeMod = 'discipline' | 'council' | 'canteen' | 'transport' | 'library' | 'infirmary';

const today = () => new Date().toISOString().slice(0, 10);
const KIND: Opt[] = [['incident', 'Incident', 'Incident'], ['sanction', 'Sanction', 'Sanction'], ['reward', 'Encouragement', 'Reward']];
const DECISION: Opt[] = [['passage', 'Passage en classe supérieure', 'Promotion'], ['repeat', 'Redoublement', 'Repeat the year'], ['orientation', 'Orientation', 'Guidance'], ['congratulations', 'Félicitations', 'Congratulations'], ['encouragements', 'Encouragements', 'Encouragements'],
  ['honour_roll', 'Tableau d’honneur', 'Honour roll'], ['work_warning', 'Avertissement travail', 'Work warning'], ['conduct_warning', 'Avertissement conduite', 'Conduct warning'], ['blame', 'Blâme', 'Reprimand'], ['none', 'Aucune mention', 'No mention']];
const TABS: Record<LifeMod, { fr: string; en: string; descFr: string; descEn: string; tabs: Tab[] }> = {
  discipline: { fr: 'Discipline et sanctions', en: 'Discipline and sanctions', descFr: 'Incidents, sanctions, encouragements. Les élèves et parents voient uniquement ce que la direction a validé.', descEn: 'Incidents, sanctions, rewards. Students and parents only see what the direction has validated.',
    tabs: [{ key: 'incidents', fr: 'Dossier disciplinaire', en: 'Discipline record', res: 'incidents', actions: ['validate'], cols: ['occurred_on', 'student_id', 'kind', 'category', 'description', 'status'],
      fields: [{ n: 'student_id', fr: 'Élève', en: 'Student', kind: 'student', req: true }, { n: 'kind', fr: 'Type', en: 'Type', kind: 'select', opts: KIND, def: 'incident' }, { n: 'occurred_on', fr: 'Date', en: 'Date', kind: 'date', def: today() }, { n: 'category', fr: 'Catégorie', en: 'Category', kind: 'text' },
        { n: 'description', fr: 'Description des faits', en: 'What happened', kind: 'text', req: true }, { n: 'sanction_type', fr: 'Sanction (avertissement, retenue, exclusion…)', en: 'Sanction (warning, detention, suspension…)', kind: 'text' }, { n: 'sanction_until', fr: 'Jusqu’au', en: 'Until', kind: 'date' }, { n: 'points', fr: 'Points (+/−)', en: 'Points (+/−)', kind: 'number' }] }] },
  council: { fr: 'Conseil de classe', en: 'Class council', descFr: 'Délibérations par classe et période : décisions et appréciations, validées par la direction.', descEn: 'Deliberations per class and period: decisions and comments, validated by the direction.',
    tabs: [{ key: 'councils', fr: 'Conseils', en: 'Councils', res: 'councils', actions: ['validate', 'pv'], cols: ['school_year', 'period_code', 'class_id', 'held_on', 'president', 'status'],
      fields: [{ n: 'class_id', fr: 'Classe', en: 'Class', kind: 'class', req: true }, { n: 'period_code', fr: 'Période (T1, S1…)', en: 'Period (T1, S1…)', kind: 'text', req: true }, { n: 'school_year', fr: 'Année scolaire', en: 'School year', kind: 'text', req: true }, { n: 'held_on', fr: 'Date', en: 'Date', kind: 'date' }, { n: 'president', fr: 'Président', en: 'Chair', kind: 'text' }, { n: 'notes', fr: 'Notes', en: 'Notes', kind: 'text' }] },
    { key: 'decisions', fr: 'Décisions par élève', en: 'Decisions per student', res: 'decisions', cols: ['council_id', 'student_id', 'decision', 'appreciation'],
      fields: [{ n: 'council_id', fr: 'Conseil', en: 'Council', kind: 'ref', ref: 'councils', req: true }, { n: 'student_id', fr: 'Élève', en: 'Student', kind: 'student', req: true }, { n: 'decision', fr: 'Décision', en: 'Decision', kind: 'select', opts: DECISION, req: true }, { n: 'appreciation', fr: 'Appréciation', en: 'Comment', kind: 'text' }] }] },
  canteen: { fr: 'Cantine', en: 'Canteen', descFr: 'Menus, abonnements et repas pris.', descEn: 'Menus, subscriptions and meals taken.',
    tabs: [{ key: 'menus', fr: 'Menus', en: 'Menus', res: 'menus', cols: ['on_date', 'meal', 'items', 'price'],
      fields: [{ n: 'on_date', fr: 'Date', en: 'Date', kind: 'date', def: today() }, { n: 'meal', fr: 'Repas', en: 'Meal', kind: 'select', opts: [['lunch', 'Déjeuner', 'Lunch'], ['breakfast', 'Petit-déjeuner', 'Breakfast'], ['snack', 'Goûter', 'Snack'], ['dinner', 'Dîner', 'Dinner']] }, { n: 'items', fr: 'Plats', en: 'Dishes', kind: 'text', req: true }, { n: 'price', fr: 'Prix', en: 'Price', kind: 'number' }] },
    { key: 'subs', fr: 'Abonnements', en: 'Subscriptions', res: 'canteen-subscriptions', actions: ['invoice'], cols: ['student_id', 'plan', 'active', 'starts_on', 'ends_on'],
      fields: [{ n: 'student_id', fr: 'Élève', en: 'Student', kind: 'student', req: true }, { n: 'plan', fr: 'Formule', en: 'Plan', kind: 'select', opts: [['monthly', 'Mensuelle', 'Monthly'], ['daily', 'Journalière', 'Daily'], ['weekly', 'Hebdomadaire', 'Weekly'], ['term', 'Trimestrielle', 'Per term'], ['occasional', 'Occasionnelle', 'Occasional']] }, { n: 'starts_on', fr: 'Début', en: 'Start', kind: 'date' }, { n: 'ends_on', fr: 'Fin', en: 'End', kind: 'date' }] },
    { key: 'meals', fr: 'Repas pris', en: 'Meals taken', res: 'canteen-meals', cols: ['on_date', 'student_id'], fields: [{ n: 'student_id', fr: 'Élève', en: 'Student', kind: 'student', req: true }, { n: 'on_date', fr: 'Date', en: 'Date', kind: 'date', def: today() }] }] },
  transport: { fr: 'Transport scolaire', en: 'School transport', descFr: 'Lignes, arrêts, horaires et inscriptions des élèves.', descEn: 'Routes, stops, times and student subscriptions.',
    tabs: [{ key: 'routes', fr: 'Lignes', en: 'Routes', res: 'routes', cols: ['name', 'stops', 'driver_name', 'vehicle', 'capacity', 'morning_time', 'evening_time'],
      fields: [{ n: 'name', fr: 'Nom de la ligne', en: 'Route name', kind: 'text', req: true }, { n: 'stops', fr: 'Arrêts (séparés par des virgules)', en: 'Stops (comma-separated)', kind: 'list' }, { n: 'driver_name', fr: 'Chauffeur', en: 'Driver', kind: 'text' }, { n: 'vehicle', fr: 'Véhicule', en: 'Vehicle', kind: 'text' }, { n: 'capacity', fr: 'Places', en: 'Seats', kind: 'number' }, { n: 'morning_time', fr: 'Départ matin', en: 'Morning time', kind: 'text' }, { n: 'evening_time', fr: 'Départ soir', en: 'Evening time', kind: 'text' }] },
    { key: 'subs', fr: 'Inscriptions', en: 'Subscriptions', res: 'transport-subscriptions', actions: ['invoice'], cols: ['student_id', 'route_id', 'stop_name', 'direction', 'active'],
      fields: [{ n: 'student_id', fr: 'Élève', en: 'Student', kind: 'student', req: true }, { n: 'route_id', fr: 'Ligne', en: 'Route', kind: 'ref', ref: 'routes', req: true }, { n: 'stop_name', fr: 'Arrêt', en: 'Stop', kind: 'text' }, { n: 'direction', fr: 'Trajet', en: 'Direction', kind: 'select', opts: [['both', 'Aller-retour', 'Both ways'], ['morning', 'Matin', 'Morning'], ['evening', 'Soir', 'Evening']] }] }] },
  library: { fr: 'Bibliothèque', en: 'Library', descFr: 'Catalogue, prêts et retours.', descEn: 'Catalogue, loans and returns.',
    tabs: [{ key: 'books', fr: 'Catalogue', en: 'Catalogue', res: 'books', cols: ['title', 'author', 'category', 'copies'],
      fields: [{ n: 'title', fr: 'Titre', en: 'Title', kind: 'text', req: true }, { n: 'author', fr: 'Auteur', en: 'Author', kind: 'text' }, { n: 'isbn', fr: 'ISBN', en: 'ISBN', kind: 'text' }, { n: 'category', fr: 'Catégorie', en: 'Category', kind: 'text' }, { n: 'copies', fr: 'Exemplaires', en: 'Copies', kind: 'number', def: '1' }] },
    { key: 'loans', fr: 'Prêts', en: 'Loans', res: 'loans', actions: ['return'], toolbar: 'remind', cols: ['book_id', 'student_id', 'loaned_on', 'due_on', 'returned_on'],
      fields: [{ n: 'book_id', fr: 'Livre', en: 'Book', kind: 'ref', ref: 'books', req: true }, { n: 'student_id', fr: 'Élève', en: 'Student', kind: 'student', req: true }, { n: 'due_on', fr: 'À rendre le', en: 'Due on', kind: 'date', req: true }] }] },
  infirmary: { fr: 'Infirmerie', en: 'Infirmary', descFr: 'Passages à l’infirmerie. Données de santé : accès limité à l’équipe éducative, à la direction et aux parents de l’élève.', descEn: 'Infirmary visits. Health data: only the education team, the direction and the student’s parents.',
    tabs: [{ key: 'visits', fr: 'Passages', en: 'Visits', res: 'visits', cols: ['visited_at', 'student_id', 'reason', 'care', 'outcome', 'guardian_notified'],
      fields: [{ n: 'student_id', fr: 'Élève', en: 'Student', kind: 'student', req: true }, { n: 'reason', fr: 'Motif', en: 'Reason', kind: 'text', req: true }, { n: 'care', fr: 'Soins donnés', en: 'Care given', kind: 'text' },
        { n: 'outcome', fr: 'Issue', en: 'Outcome', kind: 'select', opts: [['returned_to_class', 'Retour en classe', 'Back to class'], ['sent_home', 'Renvoyé à la maison', 'Sent home'], ['referred', 'Orienté vers un médecin', 'Referred to a doctor'], ['other', 'Autre', 'Other']] }, { n: 'guardian_notified', fr: 'Parent prévenu', en: 'Guardian informed', kind: 'check' }] }] },
};
const COLNAME: Record<string, [string, string]> = { occurred_on: ['Date', 'Date'], student_id: ['Élève', 'Student'], kind: ['Type', 'Type'], category: ['Catégorie', 'Category'], description: ['Faits', 'Facts'], status: ['Statut', 'Status'], school_year: ['Année', 'Year'], period_code: ['Période', 'Period'],
  class_id: ['Classe', 'Class'], held_on: ['Date', 'Date'], president: ['Président', 'Chair'], council_id: ['Conseil', 'Council'], decision: ['Décision', 'Decision'], appreciation: ['Appréciation', 'Comment'], on_date: ['Date', 'Date'], meal: ['Repas', 'Meal'], items: ['Plats', 'Dishes'],
  price: ['Prix', 'Price'], plan: ['Formule', 'Plan'], active: ['Actif', 'Active'], starts_on: ['Début', 'Start'], ends_on: ['Fin', 'End'], name: ['Ligne', 'Route'], stops: ['Arrêts', 'Stops'], driver_name: ['Chauffeur', 'Driver'], vehicle: ['Véhicule', 'Vehicle'], capacity: ['Places', 'Seats'],
  morning_time: ['Matin', 'Morning'], evening_time: ['Soir', 'Evening'], route_id: ['Ligne', 'Route'], stop_name: ['Arrêt', 'Stop'], direction: ['Trajet', 'Direction'], title: ['Titre', 'Title'], author: ['Auteur', 'Author'], copies: ['Exemplaires', 'Copies'], book_id: ['Livre', 'Book'],
  loaned_on: ['Prêté le', 'Loaned'], due_on: ['À rendre', 'Due'], returned_on: ['Rendu le', 'Returned'], visited_at: ['Date et heure', 'Date and time'], reason: ['Motif', 'Reason'], care: ['Soins', 'Care'], outcome: ['Issue', 'Outcome'], guardian_notified: ['Parent prévenu', 'Guardian informed'] };
const ALLOPTS: Opt[] = [...KIND, ...DECISION, ['open', 'À valider', 'To validate'], ['validated', 'Validé', 'Validated'], ['closed', 'Clos', 'Closed'], ['draft', 'Brouillon', 'Draft'], ['lunch', 'Déjeuner', 'Lunch'], ['breakfast', 'Petit-déjeuner', 'Breakfast'], ['snack', 'Goûter', 'Snack'], ['dinner', 'Dîner', 'Dinner'],
  ['monthly', 'Mensuelle', 'Monthly'], ['daily', 'Journalière', 'Daily'], ['weekly', 'Hebdomadaire', 'Weekly'], ['term', 'Trimestrielle', 'Per term'], ['occasional', 'Occasionnelle', 'Occasional'], ['both', 'Aller-retour', 'Both ways'], ['morning', 'Matin', 'Morning'], ['evening', 'Soir', 'Evening'],
  ['returned_to_class', 'Retour en classe', 'Back to class'], ['sent_home', 'Renvoyé à la maison', 'Sent home'], ['referred', 'Orienté vers un médecin', 'Referred to a doctor'], ['other', 'Autre', 'Other']];

/** One school-life module: a tab per resource, a table of rows and, for the people who may write, a form. Students and parents only get the tables of their own record. */
export default function LifeScreen({ mod }: { mod: LifeMod }) {
  const { t, fr } = useLang(); const cfg = TABS[mod];
  const [tab, setTab] = useState(cfg.tabs[0].key); const cur = cfg.tabs.find((x) => x.key === tab)!;
  const [rows, setRows] = useState<any[] | null>(null); const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [canWrite, setCanWrite] = useState(false);
  const [students, setStudents] = useState<Record<string, string>>({}); const [classes, setClasses] = useState<Record<string, string>>({}); const [refs, setRefs] = useState<Record<string, Record<string, string>>>({});
  const [form, setForm] = useState<Record<string, any>>({}); const [busy, setBusy] = useState(false);
  const word = (v: any) => { const o = ALLOPTS.find((x) => x[0] === v); return o ? (fr ? o[1] : o[2]) : String(v); };
  const label = (c: string) => { const x = COLNAME[c]; return x ? (fr ? x[0] : x[1]) : c; };

  useEffect(() => {
    void api('/me/navigation').then((n) => setCanWrite(((n.data?.rights ?? []) as string[]).includes(`${mod}:write`)));
    void api('/students').then((r) => { const d = Array.isArray(r.data) ? r.data : r.data?.data ?? []; setStudents(Object.fromEntries(d.map((s: any) => [s.id, `${s.last_name} ${s.first_name}`]))); });
    void api('/classes').then((r) => { const d = Array.isArray(r.data) ? r.data : r.data?.data ?? []; setClasses(Object.fromEntries(d.map((c: any) => [c.id, c.name]))); });
  }, [mod]);
  const load = useCallback(async () => {
    setErr(''); setRows(null); const r = await api<any[]>(`/life/${cur.res}`);
    if (!r.ok) { setErr(msgOf(r)); setRows([]); return; } setRows(r.data ?? []);
    for (const f of cur.fields.filter((x) => x.kind === 'ref')) {
      const x = await api<any[]>(`/life/${f.ref}`); if (x.ok) setRefs((o) => ({ ...o, [f.ref!]: Object.fromEntries((x.data ?? []).map((i: any) => [i.id, i.title ?? i.name ?? `${i.period_code ?? ''} ${i.school_year ?? ''}`.trim() ?? i.id])) }));
    }
  }, [cur]);
  useEffect(() => { void load(); setForm(Object.fromEntries(cur.fields.filter((f) => f.def !== undefined).map((f) => [f.n, f.def]))); setMsg(''); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [tab]);

  const show = (c: string, v: any) => {
    if (v === null || v === undefined || v === '') return '—';
    if (c === 'student_id') return students[v] ?? String(v).slice(0, 8);
    if (c === 'class_id') return classes[v] ?? String(v).slice(0, 8);
    if (c === 'book_id') return refs.books?.[v] ?? String(v).slice(0, 8);
    if (c === 'route_id') return refs.routes?.[v] ?? String(v).slice(0, 8);
    if (c === 'council_id') return refs.councils?.[v] ?? String(v).slice(0, 8);
    if (typeof v === 'boolean') return v ? t('Oui', 'Yes') : t('Non', 'No');
    if (Array.isArray(v)) return v.join(', ');
    if (c === 'visited_at') return new Date(v).toLocaleString(fr ? 'fr-FR' : 'en-GB');
    if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) return v.slice(0, 10);
    return word(v);
  };
  const save = async () => {
    setBusy(true); setErr(''); setMsg('');
    const body: Record<string, any> = {};
    for (const f of cur.fields) {
      const v = form[f.n]; if (v === undefined || v === '') continue;
      body[f.n] = f.kind === 'number' ? Number(v) : f.kind === 'list' ? String(v).split(',').map((x) => x.trim()).filter(Boolean) : v;
    }
    const r = await api(`/life/${cur.res}`, { method: 'POST', online: true, body }); setBusy(false);
    if (!r.ok) { setErr(msgOf(r)); return; } setMsg(t('Enregistré.', 'Saved.')); setForm(Object.fromEntries(cur.fields.filter((f) => f.def !== undefined).map((f) => [f.n, f.def]))); await load();
  };
  const patch = async (id: string, b: object, ok: string) => { const r = await api(`/life/${cur.res}/${id}`, { method: 'PATCH', online: true, body: b }); if (!r.ok) { setErr(msgOf(r)); return; } setMsg(ok); await load(); };
  const del = async (id: string) => { const r = await api(`/life/${cur.res}/${id}`, { method: 'DELETE', online: true }); if (!r.ok) { setErr(msgOf(r)); return; } await load(); };
  const pv = async (id: string) => { setErr(''); if (!(await openPdf(`/life/councils/${id}/pv?locale=${fr ? 'fr' : 'en'}`))) setErr(t('Impossible de générer le PV.', 'Could not generate the minutes.')); };
  const remind = async () => { setErr(''); const r = await api<any>('/life/loans/remind', { method: 'POST', online: true }); if (!r.ok) { setErr(msgOf(r)); return; } setMsg(t(`${r.data.reminded} famille(s) prévenue(s) sur ${r.data.overdue} prêt(s) en retard.`, `${r.data.reminded} family(ies) reminded out of ${r.data.overdue} overdue loan(s).`)); };
  const invoice = async (id: string) => {
    const a = window.prompt(t('Montant à facturer (dans la devise du pays)', 'Amount to bill (in the country currency)')); if (!a) return;
    const due = window.prompt(t('Première échéance (AAAA-MM-JJ)', 'First due date (YYYY-MM-DD)'), today()); if (!due) return;
    const r = await api<any>(`/life/${cur.res}/${id}/invoice`, { method: 'POST', online: true, body: { amount: Number(a), first_due_on: due, installments: 1 } });
    if (!r.ok) { setErr(msgOf(r)); return; } setMsg(t(`Facture ${r.data.number} émise.`, `Invoice ${r.data.number} issued.`));
  };
  const optsFor = (f: Field) => f.kind === 'student' ? Object.entries(students) : f.kind === 'class' ? Object.entries(classes) : f.kind === 'ref' ? Object.entries(refs[f.ref!] ?? {}) : (f.opts ?? []).map((o): [string, string] => [o[0], fr ? o[1] : o[2]]);
  const cols = useMemo(() => cur.cols, [cur]);

  return (
    <Shell>
      <div className="page-head"><div><h1>{t(cfg.fr, cfg.en)}</h1><small>{t(cfg.descFr, cfg.descEn)}</small></div></div>
      {cfg.tabs.length > 1 && <div className="toolbar" role="tablist">{cfg.tabs.map((x) => <button key={x.key} type="button" role="tab" aria-selected={x.key === tab} className={x.key === tab ? '' : 'btn-sec'} onClick={() => setTab(x.key)}>{t(x.fr, x.en)}</button>)}</div>}
      {canWrite && cur.toolbar === 'remind' && <div className="toolbar"><button type="button" className="btn-sec" onClick={remind}>{t('Relancer les retards', 'Remind overdue loans')}</button></div>}
      {err && <p role="alert">{err}</p>}{msg && <p role="status">{msg}</p>}
      {canWrite && (
        <details className="card" style={{ margin: '12px 0' }}><summary>{t('Ajouter', 'Add')}</summary>
          <div className="form-grid">
            {cur.fields.map((f) => (
              <label key={f.n}>{t(f.fr, f.en)}{f.req ? ' *' : ''}
                {f.kind === 'check' ? <input type="checkbox" checked={!!form[f.n]} onChange={(e) => setForm({ ...form, [f.n]: e.target.checked })} />
                  : ['select', 'student', 'class', 'ref'].includes(f.kind) ? <select value={form[f.n] ?? ''} onChange={(e) => setForm({ ...form, [f.n]: e.target.value })}><option value="">—</option>{optsFor(f).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                  : <input type={f.kind === 'date' ? 'date' : f.kind === 'number' ? 'number' : 'text'} value={form[f.n] ?? ''} onChange={(e) => setForm({ ...form, [f.n]: e.target.value })} />}
              </label>))}
            <button type="button" disabled={busy} onClick={save}>{t('Enregistrer', 'Save')}</button>
          </div>
        </details>)}
      {rows === null ? <p aria-busy="true">{t('Chargement…', 'Loading…')}</p> : rows.length === 0 ? <div className="empty-state">{t('Aucun enregistrement.', 'No records.')}</div> : (
        <div className="table-wrap"><table>
          <thead><tr>{cols.map((c) => <th key={c} scope="col">{label(c)}</th>)}{(canWrite || cur.actions?.includes('pv')) && <th scope="col"><span className="sr-only">{t('Actions', 'Actions')}</span></th>}</tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id}>{cols.map((c) => <td key={c}>{show(c, r[c])}</td>)}
              {(canWrite || cur.actions?.includes('pv')) && <td className="row-actions">
                {cur.actions?.includes('pv') && <button type="button" className="btn-sec" onClick={() => pv(r.id)}>{t('PV (PDF)', 'Minutes (PDF)')}</button>}
                {canWrite && <>
                {cur.actions?.includes('validate') && r.status !== 'validated' && r.status !== 'closed' && <button type="button" className="btn-sec" onClick={() => patch(r.id, { status: 'validated' }, t('Validé.', 'Validated.'))}>{t('Valider', 'Validate')}</button>}
                {cur.actions?.includes('return') && !r.returned_on && <button type="button" className="btn-sec" onClick={() => patch(r.id, { returned_on: today() }, t('Retour enregistré.', 'Return recorded.'))}>{t('Retour', 'Return')}</button>}
                {cur.actions?.includes('invoice') && r.active && <button type="button" className="btn-sec" onClick={() => invoice(r.id)}>{t('Facturer', 'Bill')}</button>}
                <button type="button" className="btn-sec" onClick={() => del(r.id)}>{t('Supprimer', 'Delete')}</button></>}</td>}
            </tr>))}</tbody>
        </table></div>)}
    </Shell>
  );
}
