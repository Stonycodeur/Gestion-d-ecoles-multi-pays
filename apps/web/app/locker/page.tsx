'use client';
import { useEffect, useState } from 'react';
import Shell from '../../components/Shell';
import { api, openFile } from '../../lib/api';

const KINDS = [['report_card', 'Bulletin', 'Report card'], ['certificate', 'Attestation', 'Certificate'], ['enrolment', 'Dossier d’inscription', 'Enrolment file'], ['medical', 'Document médical', 'Medical document'], ['other', 'Autre', 'Other']];
const MAX = 5 * 1024 * 1024;

const toBase64 = (buf: ArrayBuffer): string => { let s = ''; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };

export default function LockerPage() {
  const [students, setStudents] = useState<any[]>([]); const [sid, setSid] = useState(''); const [docs, setDocs] = useState<any[]>([]);
  const [canWrite, setCanWrite] = useState(false); const [msg, setMsg] = useState('');
  const [kind, setKind] = useState('certificate'); const [title, setTitle] = useState(''); const [days, setDays] = useState(1825); const [file, setFile] = useState<File | null>(null);
  useEffect(() => {
    void (async () => {
      const ab = await api<any>('/me/abilities'); setCanWrite(!!ab.data?.locker_write);
      const r = await api<any[]>(ab.data?.locker_write ? '/students?limit=500' : '/me/students');
      const list: any[] = Array.isArray(r.data) ? r.data : (r.data as any)?.data ?? [];
      setStudents(list); if (list[0]) setSid(list[0].id); else if (!r.ok) setMsg('Casier indisponible. Réessayez plus tard.');
    })();
  }, []);
  const load = async (id = sid, keepMsg = false) => { if (!id) { setDocs([]); return; } const r = await api<any[]>(`/students/${id}/locker`); if (r.ok) { setDocs(r.data ?? []); if (!keepMsg) setMsg(''); } else setMsg(r.status === 403 ? 'Vous n’avez pas accès à ce casier.' : 'Casier indisponible. Réessayez plus tard.'); };
  useEffect(() => { void load(); }, [sid]);   // eslint-disable-line react-hooks/exhaustive-deps
  const upload = async () => {
    if (!file || !sid) return;
    if (file.size > MAX) { setMsg('Fichier trop volumineux (5 Mo maximum).'); return; }
    const r = await api('/locker', { method: 'POST', online: true, body: { student_id: sid, kind, title, retention_days: days, content_type: file.type || 'application/pdf', content_base64: toBase64(await file.arrayBuffer()) } });
    setMsg(r.ok ? 'Document déposé.' : `Refusé : ${r.error}`);
    if (r.ok) { setTitle(''); setFile(null); await load(sid, true); }
  };
  return (
    <Shell>
      <h1>Casier numérique</h1><p role="status">{msg}</p>
      <p>Documents officiels de l’élève. Chaque document est conservé pour la durée indiquée, puis supprimé automatiquement.</p>
      {students.length > 1 && <label>Élève <select value={sid} onChange={(e) => setSid(e.target.value)}>{students.map((s) => <option key={s.id} value={s.id}>{s.first_name} {s.last_name}</option>)}</select></label>}
      {students.length === 1 && <p><strong>{students[0].first_name} {students[0].last_name}</strong></p>}
      {docs.length === 0 && !msg && <p>Aucun document dans ce casier.</p>}
      <ul>{docs.map((d) => <li key={d.id}><strong>{d.title}</strong> — {KINDS.find((k) => k[0] === d.kind)?.[1] ?? d.kind} — conservé jusqu’au {String(d.expires_at).slice(0, 10)} {' '}
        <button onClick={async () => { if (!(await openFile(`/locker/${d.id}/download`))) setMsg('Téléchargement impossible : connexion requise.'); }}>Ouvrir</button></li>)}</ul>
      {canWrite && <form onSubmit={(e) => { e.preventDefault(); void upload(); }} aria-label="Déposer un document">
        <fieldset><legend>Déposer un document officiel</legend>
          <label>Titre <input required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} /></label>{' '}
          <label>Type <select value={kind} onChange={(e) => setKind(e.target.value)}>{KINDS.map((k) => <option key={k[0]} value={k[0]}>{k[1]}</option>)}</select></label>{' '}
          <label>Conservation (jours) <input type="number" min={1} max={36500} value={days} onChange={(e) => setDays(Number(e.target.value))} /></label>{' '}
          <label>Fichier (5 Mo max) <input type="file" required onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>{' '}
          <button type="submit" disabled={!file || !title || !sid}>Déposer</button>
        </fieldset></form>}
    </Shell>
  );
}
