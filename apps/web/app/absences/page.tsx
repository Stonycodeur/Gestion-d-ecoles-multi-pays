'use client';
import { useCallback, useEffect, useState } from 'react';
import Shell from '../../components/Shell';
import { api } from '../../lib/api';

const STATUS: Record<string, string> = { unjustified: 'Non justifiée', pending: 'Justificatif en attente', justified: 'Justifiée', rejected: 'Justificatif refusé' };

/** Staff record absences and decide on justifications; students and parents see their own record and send justifications. */
export default function AbsencesPage() {
  const [ab, setAb] = useState<{ absences_write?: boolean; absences_justify?: boolean } | null>(null);
  useEffect(() => { void api<any>('/me/abilities').then((r) => setAb(r.ok ? r.data : {})); }, []);
  return (
    <Shell>
      <h1>Absences</h1>
      {ab === null ? <p>Chargement…</p> : ab.absences_write ? <><Staff /><Pending /></> : <Family canJustify={!!ab.absences_justify} />}
    </Shell>
  );
}

function Staff() {
  const [classes, setClasses] = useState<any[]>([]); const [cls, setCls] = useState(''); const [students, setStudents] = useState<any[]>([]);
  const [sid, setSid] = useState(''); const [date, setDate] = useState(new Date().toISOString().slice(0, 10)); const [kind, setKind] = useState('absence');
  const [stats, setStats] = useState<any>(null); const [msg, setMsg] = useState('');
  useEffect(() => { api('/classes').then((r) => setClasses(r.data ?? [])); }, []);
  useEffect(() => { if (cls) api(`/students?class_id=${cls}`).then((r) => setStudents(r.data ?? [])); }, [cls]);
  const refresh = async (id = sid) => { const r = await api(`/students/${id}/attendance`); setStats(r.ok ? r.data : null); };
  const record = async () => {
    const r = await api('/absences', { method: 'POST', body: { student_id: sid, on_date: date, kind, period_index: 0, minutes_late: kind === 'late' ? 10 : undefined } });
    setMsg(r.queued ? 'Hors ligne : pointage mis en file' : r.ok ? 'Enregistré' : `Refusé : ${r.error}`); if (r.ok && !r.queued) await refresh();
  };
  return (
    <section aria-labelledby="roll">
      <h2 id="roll">Pointage</h2>
      <select aria-label="classe" value={cls} onChange={(e) => setCls(e.target.value)}><option value="">Classe…</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>{' '}
      <select aria-label="élève" value={sid} onChange={(e) => { setSid(e.target.value); if (e.target.value) void refresh(e.target.value); }}><option value="">Élève…</option>{students.map((s) => <option key={s.id} value={s.id}>{s.last_name} {s.first_name}</option>)}</select>{' '}
      <input aria-label="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />{' '}
      <select aria-label="type" value={kind} onChange={(e) => setKind(e.target.value)}><option value="absence">Absence</option><option value="late">Retard</option></select>{' '}
      <button disabled={!sid} onClick={record}>Pointer</button>
      {msg && <p role="status">{msg}</p>}
      {stats && <p>Absences {stats.stats.absences} (non justifiées {stats.stats.unjustified}, justifiées {stats.stats.justified}), retards {stats.stats.lates} — alerte : <strong>{stats.alert}</strong></p>}
    </section>
  );
}

/** Justifications waiting for a decision: shown to those who may validate (the direction); hidden for everyone else. */
function Pending() {
  const [rows, setRows] = useState<any[] | null>(null); const [msg, setMsg] = useState('');
  const load = useCallback(async () => { const r = await api('/justifications'); setRows(r.ok ? r.data : null); }, []);
  useEffect(() => { void load(); }, [load]);
  if (rows === null) return null;
  const decide = async (id: string, decision: 'accepted' | 'rejected') => {
    const r = await api(`/justifications/${id}/decide`, { method: 'POST', online: true, body: { decision } });
    setMsg(r.ok ? (decision === 'accepted' ? 'Justificatif accepté' : 'Justificatif refusé') : `Refusé : ${r.error}`); if (r.ok) await load();
  };
  return (
    <section aria-labelledby="pend">
      <h2 id="pend">Justificatifs à traiter</h2>
      {msg && <p role="status">{msg}</p>}
      {rows.length === 0 ? <p>Aucun justificatif en attente.</p> : (
        <ul className="plain">{rows.map((j) => (
          <li key={j.id}><strong>{j.last_name} {j.first_name}</strong> — {j.kind === 'late' ? 'retard' : 'absence'} du {String(j.on_date).slice(0, 10)} : « {j.reason} »{' '}
            <button type="button" onClick={() => decide(j.id, 'accepted')} aria-label={`Accepter le justificatif de ${j.last_name} ${j.first_name}`}>Accepter</button>{' '}
            <button type="button" className="btn-sec" onClick={() => decide(j.id, 'rejected')} aria-label={`Refuser le justificatif de ${j.last_name} ${j.first_name}`}>Refuser</button></li>))}</ul>)}
    </section>
  );
}

function Family({ canJustify }: { canJustify: boolean }) {
  const [kids, setKids] = useState<any[] | null>(null); const [sid, setSid] = useState('');
  const [stats, setStats] = useState<any>(null); const [rows, setRows] = useState<any[]>([]); const [open, setOpen] = useState(''); const [reason, setReason] = useState(''); const [msg, setMsg] = useState('');
  useEffect(() => { void api<any>('/me/students').then((r) => { const k = r.ok ? r.data : []; setKids(k); if (k[0]) setSid(k[0].id); }); }, []);
  const load = useCallback(async (id: string) => {
    const [a, l] = await Promise.all([api(`/students/${id}/attendance`), api(`/students/${id}/absences`)]);
    setStats(a.ok ? a.data : null); setRows(l.ok ? l.data : []);
    if (!(a.ok && l.ok)) setMsg(`Impossible de charger l’assiduité : ${a.ok ? l.error : a.error}`);
  }, []);
  useEffect(() => { if (sid) void load(sid); }, [sid, load]);
  const send = async (id: string) => {
    const r = await api(`/absences/${id}/justify`, { method: 'POST', online: true, body: { reason } });
    setMsg(r.ok ? 'Justificatif envoyé' : `Refusé : ${r.error}`); if (r.ok) { setOpen(''); setReason(''); await load(sid); }
  };
  if (kids === null) return <p>Chargement…</p>;
  if (kids.length === 0) return <p>Aucun élève n’est rattaché à ce compte.</p>;
  return (
    <section aria-labelledby="mine">
      <h2 id="mine">Assiduité</h2>
      {kids.length > 1 && <select aria-label="élève" value={sid} onChange={(e) => setSid(e.target.value)}>{kids.map((s) => <option key={s.id} value={s.id}>{s.last_name} {s.first_name}</option>)}</select>}
      {stats && <p>Absences {stats.stats.absences} (non justifiées {stats.stats.unjustified}, justifiées {stats.stats.justified}), retards {stats.stats.lates} — alerte : <strong>{stats.alert}</strong></p>}
      {msg && <p role="status">{msg}</p>}
      {rows.length === 0 ? <p>Aucune absence ni retard enregistré.</p> : (
        <ul className="plain">{rows.map((a) => (
          <li key={a.id}><strong>{a.kind === 'late' ? 'Retard' : 'Absence'}</strong> du {String(a.on_date).slice(0, 10)} — {STATUS[a.status] ?? a.status}{a.reason ? ` (« ${a.reason} »)` : ''}
            {canJustify && (a.status === 'unjustified' || a.status === 'rejected') && (open === a.id
              ? <form onSubmit={(e) => { e.preventDefault(); void send(a.id); }} style={{ display: 'inline' }}>{' '}
                  <input aria-label="motif" value={reason} onChange={(e) => setReason(e.target.value)} required maxLength={1000} />{' '}
                  <button type="submit">Envoyer</button> <button type="button" className="btn-sec" onClick={() => setOpen('')}>Annuler</button></form>
              : <> <button type="button" className="btn-sec" onClick={() => { setOpen(a.id); setMsg(''); }}>Justifier</button></>)}
          </li>))}</ul>)}
    </section>
  );
}
