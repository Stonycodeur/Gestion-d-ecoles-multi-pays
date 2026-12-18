'use client';
import { useEffect, useState } from 'react';
import Shell from '../../components/Shell';
import { api } from '../../lib/api';

const fmt = (d: string) => { try { return new Date(d).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }); } catch { return d; } };

export default function NewsPage() {
  const [canWrite, setCanWrite] = useState(false); const [note, setNote] = useState('');
  const [news, setNews] = useState<any[]>([]); const [title, setTitle] = useState(''); const [body, setBody] = useState(''); const [audience, setAudience] = useState('all');
  const [surveys, setSurveys] = useState<any[]>([]); const [results, setResults] = useState<Record<string, { label: string; votes: number }[]>>({});
  const [question, setQuestion] = useState(''); const [options, setOptions] = useState('Oui\nNon'); const [closes, setCloses] = useState('');
  const [events, setEvents] = useState<any[]>([]); const [ev, setEv] = useState({ title: '', starts_at: '', location: '', description: '' });
  const load = async () => {
    const n = await api('/news'); setNews(n.data ?? []);
    const s = await api('/surveys'); setSurveys(s.data ?? []);
    const e = await api('/events'); setEvents(e.data ?? []);
  };
  useEffect(() => { void api<any>('/me/abilities').then((r) => setCanWrite(!!r.data?.news_write)); void load(); }, []);
  const refuse = (r: { status: number; error?: string }) => (r.status === 403 ? 'Action réservée à la direction.' : `Refusé : ${r.error}`);
  const publish = async () => { const r = await api('/news', { method: 'POST', online: true, body: { title, body, audience } }); setNote(r.ok ? 'Publié' : refuse(r)); if (r.ok) { setTitle(''); setBody(''); await load(); } };
  const createSurvey = async () => {
    const opts = options.split('\n').map((o) => o.trim()).filter(Boolean);
    const r = await api('/surveys', { method: 'POST', online: true, body: { question, options: opts, closes_at: closes ? new Date(closes).toISOString() : undefined } });
    setNote(r.ok ? 'Sondage créé' : refuse(r)); if (r.ok) { setQuestion(''); setCloses(''); await load(); }
  };
  const vote = async (id: string, i: number) => {
    const r = await api(`/surveys/${id}/vote`, { method: 'POST', online: true, body: { option_index: i } });
    setNote(r.ok ? 'Vote enregistré' : r.status === 409 ? 'Vous avez déjà voté à ce sondage.' : r.status === 400 ? 'Ce sondage est clos.' : refuse(r)); await load(); if (r.ok || r.status === 409) await showResults(id);
  };
  const showResults = async (id: string) => { const r = await api<any>(`/surveys/${id}/results`); if (r.ok) setResults((x) => ({ ...x, [id]: r.data.options })); };
  const createEvent = async () => {
    const r = await api('/events', { method: 'POST', online: true, body: { title: ev.title, starts_at: new Date(ev.starts_at).toISOString(), location: ev.location || undefined, description: ev.description || undefined } });
    setNote(r.ok ? 'Événement ajouté' : refuse(r)); if (r.ok) { setEv({ title: '', starts_at: '', location: '', description: '' }); await load(); }
  };
  const newsletter = async () => { const r = await api<any>('/newsletter/send', { method: 'POST', online: true, body: {} }); setNote(r.ok ? `Newsletter envoyée à ${r.data?.sent ?? 0} adresse(s)` : refuse(r)); };
  const closed = (s: any) => !!s.closes_at && new Date(s.closes_at) < new Date();
  return (
    <Shell>
      <h1>Actualités, sondages et événements</h1>
      <p role="status">{note}</p>

      <h2>Actualités</h2>
      {canWrite && <section aria-label="publier">
        <input aria-label="titre" placeholder="Titre" value={title} onChange={(e) => setTitle(e.target.value)} />{' '}
        <input aria-label="texte" placeholder="Texte" value={body} onChange={(e) => setBody(e.target.value)} />{' '}
        <select aria-label="public" value={audience} onChange={(e) => setAudience(e.target.value)}><option value="all">Tous</option><option value="staff">Personnel</option><option value="students">Élèves</option><option value="guardians">Parents</option></select>{' '}
        <button disabled={!title || !body} onClick={publish}>Publier</button>{' '}
        <button onClick={newsletter}>Envoyer la newsletter (30 derniers jours)</button>
      </section>}
      {news.length === 0 && <p>Aucune actualité.</p>}
      {news.map((n) => <article key={n.id}><h3>{n.title}</h3><p>{n.body}</p></article>)}

      <h2>Sondages</h2>
      {canWrite && <form aria-label="nouveau sondage" onSubmit={(e) => { e.preventDefault(); void createSurvey(); }}>
        <label>Question <input required maxLength={300} value={question} onChange={(e) => setQuestion(e.target.value)} /></label>{' '}
        <label>Choix (un par ligne, 2 à 10) <textarea rows={3} value={options} onChange={(e) => setOptions(e.target.value)} /></label>{' '}
        <label>Clôture (facultatif) <input type="datetime-local" value={closes} onChange={(e) => setCloses(e.target.value)} /></label>{' '}
        <button type="submit">Créer le sondage</button>
      </form>}
      {surveys.length === 0 && <p>Aucun sondage.</p>}
      {surveys.map((s) => <section key={s.id} aria-label={`sondage ${s.question}`}>
        <h3>{s.question}{closed(s) ? ' (clos)' : ''}</h3>
        <ul>{(s.options as string[]).map((o, i) => <li key={i}>{o}{s.my_vote === i ? ' ✔ (votre vote)' : ''} {s.my_vote == null && !closed(s) && <button onClick={() => vote(s.id, i)}>Voter « {o} »</button>}
          {results[s.id] && <strong> — {results[s.id][i]?.votes ?? 0} vote(s)</strong>}</li>)}</ul>
        <button onClick={() => showResults(s.id)}>Voir les résultats</button>
      </section>)}

      <h2>Événements</h2>
      {canWrite && <form aria-label="nouvel événement" onSubmit={(e) => { e.preventDefault(); void createEvent(); }}>
        <label>Titre de l’événement <input required maxLength={200} value={ev.title} onChange={(e) => setEv({ ...ev, title: e.target.value })} /></label>{' '}
        <label>Début <input required type="datetime-local" value={ev.starts_at} onChange={(e) => setEv({ ...ev, starts_at: e.target.value })} /></label>{' '}
        <label>Lieu <input maxLength={200} value={ev.location} onChange={(e) => setEv({ ...ev, location: e.target.value })} /></label>{' '}
        <button type="submit">Ajouter l’événement</button>
      </form>}
      {events.length === 0 && <p>Aucun événement à venir.</p>}
      <ul>{events.map((x) => <li key={x.id}><strong>{x.title}</strong> — {fmt(x.starts_at)}{x.location ? ` — ${x.location}` : ''}</li>)}</ul>
    </Shell>
  );
}
