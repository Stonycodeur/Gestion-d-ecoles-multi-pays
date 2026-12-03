'use client';
import { useEffect, useState } from 'react';
import Shell from '../../components/Shell';
import { api } from '../../lib/api';

const EMPTY = { code: '', title: '', level: '', duration_months: '', description: '', tuition: '', currency: '', seats: '', start_date: '', is_open: true };

export default function FormationsPage() {
  const [list, setList] = useState<any[]>([]); const [reqs, setReqs] = useState<any[]>([]); const [f, setF] = useState<any>(EMPTY); const [edit, setEdit] = useState<string | null>(null); const [msg, setMsg] = useState('');
  const load = async () => {
    const a = await api('/formations'); if (a.ok) setList(a.data as any[]); else setMsg(`Accès refusé : ${a.error}`);
    const r = await api('/formations/info-requests?status=new'); if (r.ok) setReqs(r.data as any[]);
  };
  useEffect(() => { void load(); }, []);
  const num = (v: string) => (v === '' ? undefined : Number(v));
  const body = () => ({ code: f.code, title: f.title, level: f.level || undefined, duration_months: num(f.duration_months), description: f.description || undefined, tuition_minor: f.tuition === '' ? undefined : Math.round(Number(f.tuition) * 100), currency: f.currency || undefined, seats: num(f.seats), start_date: f.start_date || undefined, is_open: f.is_open });
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = edit ? await api(`/formations/${edit}`, { method: 'PUT', body: body(), online: true }) : await api('/formations', { method: 'POST', body: body(), online: true });
    setMsg(r.ok ? 'Formation enregistrée' : `Refusé : ${r.error}`);
    if (r.ok) { setF(EMPTY); setEdit(null); await load(); }
  };
  const modify = (x: any) => { setEdit(x.id); setF({ code: x.code, title: x.title, level: x.level ?? '', duration_months: x.duration_months ?? '', description: x.description ?? '', tuition: x.tuition_minor == null ? '' : x.tuition_minor / 100, currency: x.currency ?? '', seats: x.seats ?? '', start_date: x.start_date ? String(x.start_date).slice(0, 10) : '', is_open: x.is_open }); };
  const remove = async (id: string) => { const r = await api(`/formations/${id}`, { method: 'DELETE', online: true }); setMsg(r.ok ? 'Formation supprimée' : `Refusé : ${r.error}`); await load(); };
  const handled = async (id: string) => { const r = await api(`/formations/info-requests/${id}/handled`, { method: 'POST', body: {}, online: true }); setMsg(r.ok ? 'Demande traitée' : `Refusé : ${r.error}`); await load(); };
  const set = (k: string, v: unknown) => setF({ ...f, [k]: v });
  return (
    <Shell>
      <h1>Formations et demandes d’information</h1><p role="status">{msg}</p>
      <form onSubmit={save} aria-label="Formation">
        <h2>{edit ? 'Modifier la formation' : 'Nouvelle formation'}</h2>
        <label>Code <input required value={f.code} onChange={(e) => set('code', e.target.value)} /></label>{' '}
        <label>Intitulé <input required value={f.title} onChange={(e) => set('title', e.target.value)} /></label>{' '}
        <label>Niveau <input value={f.level} onChange={(e) => set('level', e.target.value)} /></label>{' '}
        <label>Durée (mois) <input type="number" min={1} max={120} value={f.duration_months} onChange={(e) => set('duration_months', e.target.value)} /></label>{' '}
        <label>Frais de scolarité <input type="number" min={0} step="0.01" value={f.tuition} onChange={(e) => set('tuition', e.target.value)} /></label>{' '}
        <label>Devise <input maxLength={3} value={f.currency} onChange={(e) => set('currency', e.target.value)} /></label>{' '}
        <label>Places <input type="number" min={0} value={f.seats} onChange={(e) => set('seats', e.target.value)} /></label>{' '}
        <label>Rentrée <input type="date" value={f.start_date} onChange={(e) => set('start_date', e.target.value)} /></label>{' '}
        <label><input type="checkbox" checked={f.is_open} onChange={(e) => set('is_open', e.target.checked)} /> Ouverte aux candidatures</label><br />
        <label>Description<br /><textarea rows={3} cols={60} maxLength={2000} value={f.description} onChange={(e) => set('description', e.target.value)} /></label><br />
        <button type="submit">Enregistrer</button> {edit && <button type="button" onClick={() => { setEdit(null); setF(EMPTY); }}>Annuler</button>}
      </form>
      <h2>Catalogue</h2>
      <ul>{list.map((x) => <li key={x.id}><strong>{x.title}</strong> ({x.code}) — {x.is_open ? 'ouverte' : 'fermée'} — acceptés : {x.accepted}{x.seats != null ? ` / ${x.seats} places` : ''} <button onClick={() => modify(x)}>Modifier</button> <button onClick={() => remove(x.id)}>Supprimer</button></li>)}</ul>
      <h2>Demandes d’information à traiter</h2>
      <ul>{reqs.map((r) => <li key={r.id}>{r.name} — {r.email ?? r.phone}{r.message ? ` : ${r.message}` : ''} <button onClick={() => handled(r.id)}>Traitée</button></li>)}</ul>
    </Shell>
  );
}
