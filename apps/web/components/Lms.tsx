'use client';
import { useCallback, useEffect, useState } from 'react';
import Shell from './Shell';
import { api } from '../lib/api';
import { msgOf } from '../lib/profile';
import { useLang } from '../lib/useLang';

/** Rights and the class list, shared by the four online-learning screens. */
function useLms() {
  const [rights, setRights] = useState<string[]>([]); const [classes, setClasses] = useState<Record<string, string>>({});
  useEffect(() => {
    void api('/me/navigation').then((n) => setRights((n.data?.rights ?? []) as string[]));
    void api('/classes').then((r) => { const d = Array.isArray(r.data) ? r.data : r.data?.data ?? []; setClasses(Object.fromEntries(d.map((c: any) => [c.id, c.name]))); });
  }, []);
  return { write: rights.includes('lms:write'), learn: rights.includes('lms:learn'), classes };
}
const when = (v: string, fr: boolean) => new Date(v).toLocaleString(fr ? 'fr-FR' : 'en-GB');
const ClassSelect = ({ classes, value, onChange, label }: { classes: Record<string, string>; value: string; onChange: (v: string) => void; label: string }) => (
  <label>{label}<select value={value} onChange={(e) => onChange(e.target.value)}><option value="">—</option>{Object.entries(classes).map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>);
function Notes({ err, msg }: { err: string; msg: string }) { return <>{err && <p role="alert">{err}</p>}{msg && <p role="status">{msg}</p>}</>; }

// ------------------------------------------------------------------ courses
export function CoursesScreen() {
  const { t, fr } = useLang(); const { write, learn, classes } = useLms();
  const [rows, setRows] = useState<any[] | null>(null); const [open, setOpen] = useState<any>(null); const [stu, setStu] = useState<any[]>([]); const [err, setErr] = useState(''); const [msg, setMsg] = useState('');
  const [f, setF] = useState({ title: '', subject: '', class_id: '', published: false }); const [it, setIt] = useState({ title: '', kind: 'lesson', section: '', content: '', url: '' });
  const load = useCallback(async () => { const r = await api<any[]>('/lms/courses'); if (!r.ok) setErr(msgOf(r)); setRows(r.data ?? []); }, []);
  useEffect(() => { void load(); }, [load]);
  const show = async (id: string) => { setErr(''); const r = await api<any>(`/lms/courses/${id}`); if (!r.ok) { setErr(msgOf(r)); return; } setOpen(r.data); setStu([]); if (write) { const s = await api<any[]>(`/lms/courses/${id}/students`); if (s.ok) setStu(s.data ?? []); } };
  const create = async () => { setErr(''); const r = await api('/lms/courses', { method: 'POST', online: true, body: { ...f, class_id: f.class_id || undefined } }); if (!r.ok) { setErr(msgOf(r)); return; } setF({ title: '', subject: '', class_id: '', published: false }); setMsg(t('Cours créé.', 'Course created.')); await load(); };
  const addItem = async () => { const r = await api(`/lms/courses/${open.id}/items`, { method: 'POST', online: true, body: { ...it, section: it.section || undefined, content: it.content || undefined, url: it.url || undefined } }); if (!r.ok) { setErr(msgOf(r)); return; } setIt({ title: '', kind: 'lesson', section: '', content: '', url: '' }); await show(open.id); };
  const done = async (id: string) => { const r = await api(`/lms/items/${id}/complete`, { method: 'POST', online: true }); if (!r.ok) { setErr(msgOf(r)); return; } await show(open.id); await load(); };
  const publish = async (c: any) => { const r = await api(`/lms/courses/${c.id}`, { method: 'PATCH', online: true, body: { published: !c.published } }); if (!r.ok) setErr(msgOf(r)); await load(); };
  const remove = async (id: string) => { const r = await api(`/lms/courses/${id}`, { method: 'DELETE', online: true }); if (!r.ok) setErr(msgOf(r)); setOpen(null); await load(); };
  const sections = open ? [...new Set<string>(open.items.map((i: any) => i.section))] : [];
  return (
    <Shell>
      <div className="page-head"><div><h1>{t('Cours en ligne', 'Online courses')}</h1><small>{t('Cours structurés par sections, avec suivi de la progression.', 'Courses organised in sections, with progress tracking.')}</small></div></div>
      <Notes err={err} msg={msg} />
      {write && <details className="card" style={{ margin: '12px 0' }}><summary>{t('Nouveau cours', 'New course')}</summary><div className="form-grid">
        <label>{t('Titre', 'Title')} *<input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
        <label>{t('Matière', 'Subject')}<input value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} /></label>
        <ClassSelect classes={classes} value={f.class_id} onChange={(v) => setF({ ...f, class_id: v })} label={t('Classe', 'Class')} />
        <label><input type="checkbox" checked={f.published} onChange={(e) => setF({ ...f, published: e.target.checked })} /> {t('Publié aux élèves', 'Published to students')}</label>
        <button type="button" onClick={create}>{t('Créer', 'Create')}</button></div></details>}
      {rows === null ? <p aria-busy="true">{t('Chargement…', 'Loading…')}</p> : rows.length === 0 ? <div className="empty-state">{t('Aucun cours.', 'No courses.')}</div> :
        <div className="table-wrap"><table><thead><tr><th scope="col">{t('Cours', 'Course')}</th><th scope="col">{t('Matière', 'Subject')}</th><th scope="col">{t('Classe', 'Class')}</th><th scope="col">{t('Contenus', 'Items')}</th>{learn && <th scope="col">{t('Progression', 'Progress')}</th>}{write && <th scope="col">{t('Statut', 'Status')}</th>}<th scope="col" /></tr></thead>
          <tbody>{rows.map((c) => <tr key={c.id}><td>{c.title}</td><td>{c.subject ?? '—'}</td><td>{c.class_id ? classes[c.class_id] ?? '' : t('Toutes', 'All')}</td><td>{c.items_count}</td>
            {learn && <td><progress value={c.progress} max={100} aria-label={`${c.progress}%`} /> {c.progress}%</td>}{write && <td>{c.published ? t('Publié', 'Published') : t('Brouillon', 'Draft')}</td>}
            <td className="row-actions"><button type="button" className="btn-sec" onClick={() => show(c.id)}>{t('Ouvrir', 'Open')}</button>
              {write && <><button type="button" className="btn-sec" onClick={() => publish(c)}>{c.published ? t('Dépublier', 'Unpublish') : t('Publier', 'Publish')}</button><button type="button" className="btn-sec" onClick={() => remove(c.id)}>{t('Supprimer', 'Delete')}</button></>}</td></tr>)}</tbody></table></div>}
      {open && <section className="card" style={{ marginTop: 16 }}><h2>{open.title}</h2><p>{open.description}</p>
        {sections.map((s) => <div key={s}><h3>{s}</h3><ul>{open.items.filter((i: any) => i.section === s).map((i: any) => <li key={i.id}>
          <strong>{i.title}</strong> <small>({i.kind})</small>{i.content && <p>{i.content}</p>}{i.url && <p><a href={i.url} target="_blank" rel="noopener noreferrer">{i.url}</a></p>}
          {learn && (i.done ? <span role="status">✓ {t('Terminé', 'Done')}</span> : <button type="button" className="btn-sec" onClick={() => done(i.id)}>{t('Marquer comme terminé', 'Mark as done')}</button>)}</li>)}</ul></div>)}
        {write && <details><summary>{t('Ajouter un contenu', 'Add content')}</summary><div className="form-grid">
          <label>{t('Titre', 'Title')} *<input value={it.title} onChange={(e) => setIt({ ...it, title: e.target.value })} /></label>
          <label>{t('Type', 'Type')}<select value={it.kind} onChange={(e) => setIt({ ...it, kind: e.target.value })}>{['lesson', 'video', 'file', 'link', 'quiz'].map((k) => <option key={k} value={k}>{k}</option>)}</select></label>
          <label>{t('Section', 'Section')}<input value={it.section} onChange={(e) => setIt({ ...it, section: e.target.value })} /></label>
          <label>{t('Texte', 'Text')}<textarea value={it.content} onChange={(e) => setIt({ ...it, content: e.target.value })} /></label>
          <label>URL<input value={it.url} onChange={(e) => setIt({ ...it, url: e.target.value })} /></label><button type="button" onClick={addItem}>{t('Ajouter', 'Add')}</button></div></details>}
        {write && stu.length > 0 && <><h3>{t('Progression des élèves', 'Student progress')}</h3><table><tbody>{stu.map((s) => <tr key={s.student_id}><td>{s.name}</td><td><progress value={s.progress} max={100} /> {s.progress}% ({s.done}/{s.total})</td></tr>)}</tbody></table></>}
      </section>}
    </Shell>);
}

// ------------------------------------------------------------ virtual classes
export function VirtualScreen() {
  const { t, fr } = useLang(); const { write, classes } = useLms();
  const [rows, setRows] = useState<any[] | null>(null); const [err, setErr] = useState(''); const [f, setF] = useState({ class_id: '', title: '', starts_at: '', duration_min: '60' });
  const load = useCallback(async () => { const r = await api<any[]>('/lms/virtual-classes'); if (!r.ok) setErr(msgOf(r)); setRows(r.data ?? []); }, []);
  useEffect(() => { void load(); }, [load]);
  const create = async () => { setErr(''); const r = await api('/lms/virtual-classes', { method: 'POST', online: true, body: { class_id: f.class_id, title: f.title, starts_at: f.starts_at ? new Date(f.starts_at).toISOString() : '', duration_min: Number(f.duration_min) } }); if (!r.ok) { setErr(msgOf(r)); return; } setF({ ...f, title: '' }); await load(); };
  const remove = async (id: string) => { const r = await api(`/lms/virtual-classes/${id}`, { method: 'DELETE', online: true }); if (!r.ok) setErr(msgOf(r)); await load(); };
  return (
    <Shell>
      <div className="page-head"><div><h1>{t('Classes virtuelles', 'Virtual classes')}</h1><small>{t('Séances en visioconférence : le lien est créé automatiquement.', 'Video sessions: the link is created automatically.')}</small></div></div>
      <Notes err={err} msg="" />
      {write && <details className="card" style={{ margin: '12px 0' }}><summary>{t('Planifier une séance', 'Schedule a session')}</summary><div className="form-grid">
        <ClassSelect classes={classes} value={f.class_id} onChange={(v) => setF({ ...f, class_id: v })} label={t('Classe', 'Class')} />
        <label>{t('Titre', 'Title')} *<input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
        <label>{t('Début', 'Start')} *<input type="datetime-local" value={f.starts_at} onChange={(e) => setF({ ...f, starts_at: e.target.value })} /></label>
        <label>{t('Durée (min)', 'Duration (min)')}<input type="number" min={5} max={480} value={f.duration_min} onChange={(e) => setF({ ...f, duration_min: e.target.value })} /></label>
        <button type="button" onClick={create}>{t('Planifier', 'Schedule')}</button></div></details>}
      {rows === null ? <p aria-busy="true">{t('Chargement…', 'Loading…')}</p> : rows.length === 0 ? <div className="empty-state">{t('Aucune séance.', 'No sessions.')}</div> :
        <div className="table-wrap"><table><thead><tr><th scope="col">{t('Séance', 'Session')}</th><th scope="col">{t('Classe', 'Class')}</th><th scope="col">{t('Début', 'Start')}</th><th scope="col">{t('Durée', 'Duration')}</th><th scope="col" /></tr></thead>
          <tbody>{rows.map((v) => <tr key={v.id}><td>{v.title}</td><td>{v.class_name}</td><td>{when(v.starts_at, fr)}</td><td>{v.duration_min} min</td>
            <td className="row-actions"><a className="btn" href={v.room_url} target="_blank" rel="noopener noreferrer">{t('Rejoindre', 'Join')}</a>{write && <button type="button" className="btn-sec" onClick={() => remove(v.id)}>{t('Supprimer', 'Delete')}</button>}</td></tr>)}</tbody></table></div>}
    </Shell>);
}

// -------------------------------------------------------------- assignments
export function AssignmentsScreen() {
  const { t, fr } = useLang(); const { write, learn, classes } = useLms();
  const [rows, setRows] = useState<any[] | null>(null); const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [subs, setSubs] = useState<{ id: string; list: any[] } | null>(null);
  const [text, setText] = useState<Record<string, string>>({}); const [score, setScore] = useState<Record<string, string>>({});
  const [f, setF] = useState({ class_id: '', title: '', instructions: '', due_at: '', max_score: '20' });
  const load = useCallback(async () => { const r = await api<any[]>('/lms/assignments'); if (!r.ok) setErr(msgOf(r)); setRows(r.data ?? []); }, []);
  useEffect(() => { void load(); }, [load]);
  const create = async () => { setErr(''); const r = await api('/lms/assignments', { method: 'POST', online: true, body: { class_id: f.class_id, title: f.title, instructions: f.instructions || undefined, due_at: f.due_at ? new Date(f.due_at).toISOString() : '', max_score: Number(f.max_score) } }); if (!r.ok) { setErr(msgOf(r)); return; } setF({ ...f, title: '', instructions: '' }); setMsg(t('Devoir créé.', 'Homework created.')); await load(); };
  const submit = async (id: string) => { setErr(''); const r = await api(`/lms/assignments/${id}/submit`, { method: 'POST', online: true, body: { content: text[id] ?? '' } }); if (!r.ok) { setErr(msgOf(r)); return; } setMsg(t('Devoir rendu.', 'Homework handed in.')); await load(); };
  const view = async (id: string) => { const r = await api<any[]>(`/lms/assignments/${id}/submissions`); if (!r.ok) { setErr(msgOf(r)); return; } setSubs({ id, list: r.data ?? [] }); };
  const grade = async (sid: string) => { setErr(''); const r = await api(`/lms/submissions/${sid}/grade`, { method: 'PATCH', online: true, body: { score: Number(score[sid]) } }); if (!r.ok) { setErr(msgOf(r)); return; } setMsg(t('Note enregistrée.', 'Grade saved.')); if (subs) await view(subs.id); };
  const remove = async (id: string) => { const r = await api(`/lms/assignments/${id}`, { method: 'DELETE', online: true }); if (!r.ok) setErr(msgOf(r)); setSubs(null); await load(); };
  const level = (n: number | null) => n === null || n === undefined ? '—' : n >= 70 ? t('Élevé', 'High') : n >= 40 ? t('Moyen', 'Medium') : t('Faible', 'Low');
  return (
    <Shell>
      <div className="page-head"><div><h1>{t('Devoirs', 'Homework')}</h1><small>{t('Remise en ligne. Le contrôle de similarité aide l’enseignant, il ne sanctionne jamais seul.', 'Online hand-in. The similarity check helps the teacher; it never sanctions by itself.')}</small></div></div>
      <Notes err={err} msg={msg} />
      {write && <details className="card" style={{ margin: '12px 0' }}><summary>{t('Nouveau devoir', 'New homework')}</summary><div className="form-grid">
        <ClassSelect classes={classes} value={f.class_id} onChange={(v) => setF({ ...f, class_id: v })} label={t('Classe', 'Class')} />
        <label>{t('Titre', 'Title')} *<input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
        <label>{t('Consignes', 'Instructions')}<textarea value={f.instructions} onChange={(e) => setF({ ...f, instructions: e.target.value })} /></label>
        <label>{t('À rendre avant', 'Due')} *<input type="datetime-local" value={f.due_at} onChange={(e) => setF({ ...f, due_at: e.target.value })} /></label>
        <label>{t('Note maximale', 'Max score')}<input type="number" min={1} value={f.max_score} onChange={(e) => setF({ ...f, max_score: e.target.value })} /></label>
        <button type="button" onClick={create}>{t('Créer', 'Create')}</button></div></details>}
      {rows === null ? <p aria-busy="true">{t('Chargement…', 'Loading…')}</p> : rows.length === 0 ? <div className="empty-state">{t('Aucun devoir.', 'No homework.')}</div> : rows.map((a) => (
        <article key={a.id} className="card" style={{ margin: '12px 0' }}><h2>{a.title}</h2><small>{a.class_name} · {t('à rendre avant', 'due')} {when(a.due_at, fr)}</small><p>{a.instructions}</p>
          {learn && (a.submission_id ? <p role="status">{t('Rendu le', 'Handed in')} {when(a.submitted_at, fr)}{a.late ? ` (${t('en retard', 'late')})` : ''}{a.score !== null && a.score !== undefined ? ` — ${t('Note', 'Grade')} : ${a.score}/${a.max_score}${a.feedback ? ` — ${a.feedback}` : ''}` : ''}</p> : null)}
          {learn && (a.score === null || a.score === undefined) && <div><label>{t('Votre devoir', 'Your work')}<textarea rows={5} value={text[a.id] ?? ''} onChange={(e) => setText({ ...text, [a.id]: e.target.value })} /></label><button type="button" onClick={() => submit(a.id)}>{a.submission_id ? t('Remplacer mon rendu', 'Replace my submission') : t('Rendre', 'Hand in')}</button></div>}
          {write && <p><strong>{a.submissions_count}</strong> {t('rendu(s)', 'submission(s)')}{a.flagged_count > 0 && <> — <strong role="status">{a.flagged_count} {t('à vérifier (similarité élevée)', 'to check (high similarity)')}</strong></>}</p>}
          {write && <p className="row-actions"><button type="button" className="btn-sec" onClick={() => view(a.id)}>{t('Voir les rendus', 'View submissions')}</button><button type="button" className="btn-sec" onClick={() => remove(a.id)}>{t('Supprimer', 'Delete')}</button></p>}
          {write && subs && subs.id === a.id && <table><thead><tr><th scope="col">{t('Élève', 'Student')}</th><th scope="col">{t('Similarité', 'Similarity')}</th><th scope="col">{t('Texte', 'Text')}</th><th scope="col">{t('Note', 'Grade')} /{a.max_score}</th></tr></thead>
            <tbody>{subs.list.map((s) => <tr key={s.id}><td>{s.last_name} {s.first_name}{s.late ? ` (${t('retard', 'late')})` : ''}</td><td>{s.plagiarism_score ?? '—'}% ({level(s.plagiarism_score)})</td><td><details><summary>{t('Lire', 'Read')}</summary>{s.content}</details></td>
              <td><input type="number" step="0.25" min={0} max={a.max_score} style={{ width: 80 }} value={score[s.id] ?? (s.score ?? '')} onChange={(e) => setScore({ ...score, [s.id]: e.target.value })} aria-label={t('Note', 'Grade')} /> <button type="button" className="btn-sec" onClick={() => grade(s.id)}>OK</button></td></tr>)}</tbody></table>}
        </article>))}
    </Shell>);
}

// -------------------------------------------------------------------- exams
const EVENT_OF: Record<string, string> = { visibilitychange: 'tab_hidden', blur: 'window_blur', copy: 'copy', paste: 'paste', contextmenu: 'context_menu' };

export function ExamsScreen() {
  const { t, fr } = useLang(); const { write, learn, classes } = useLms();
  const [tab, setTab] = useState<'exams' | 'bank'>('exams'); const [exams, setExams] = useState<any[] | null>(null); const [bank, setBank] = useState<any[]>([]); const [err, setErr] = useState(''); const [msg, setMsg] = useState('');
  const [res, setRes] = useState<any>(null); const [run, setRun] = useState<any>(null); const [ans, setAns] = useState<Record<string, unknown>>({}); const [left, setLeft] = useState(0);
  const [q, setQ] = useState({ subject: '', kind: 'mcq', prompt: '', options: '', answer: '', points: '1' }); const [e, setE] = useState({ class_id: '', title: '', starts_at: '', duration_min: '60', ids: [] as string[] });
  const load = useCallback(async () => { const r = await api<any[]>('/lms/exams'); if (!r.ok) setErr(msgOf(r)); setExams(r.data ?? []); if (write) { const b = await api<any[]>('/lms/questions'); if (b.ok) setBank(b.data ?? []); } }, [write]);
  useEffect(() => { void load(); }, [load]);
  const addQ = async () => {
    setErr(''); const opts = q.options.split('\n').map((x) => x.trim()).filter(Boolean);
    const answer = q.kind === 'mcq' ? q.answer.split(',').map((x) => Number(x.trim()) - 1) : q.kind === 'truefalse' ? q.answer === 'true' : q.answer.split('|').map((x) => x.trim()).filter(Boolean);
    const r = await api('/lms/questions', { method: 'POST', online: true, body: { subject: q.subject, kind: q.kind, prompt: q.prompt, options: q.kind === 'mcq' ? opts : undefined, answer: q.kind === 'mcq' && (answer as number[]).length === 1 ? (answer as number[])[0] : answer, points: Number(q.points) } });
    if (!r.ok) { setErr(msgOf(r)); return; } setQ({ ...q, prompt: '', options: '', answer: '' }); setMsg(t('Question ajoutée.', 'Question added.')); await load();
  };
  const addE = async () => { setErr(''); const r = await api('/lms/exams', { method: 'POST', online: true, body: { class_id: e.class_id, title: e.title, starts_at: e.starts_at ? new Date(e.starts_at).toISOString() : '', duration_min: Number(e.duration_min), question_ids: e.ids } }); if (!r.ok) { setErr(msgOf(r)); return; } setMsg(t('Examen créé (brouillon).', 'Exam created (draft).')); await load(); };
  const act = async (id: string, what: 'publish' | 'close') => { const r = await api(`/lms/exams/${id}/${what}`, { method: 'POST', online: true }); if (!r.ok) setErr(msgOf(r)); await load(); };
  const results = async (id: string) => { const r = await api<any>(`/lms/exams/${id}/results`); if (!r.ok) { setErr(msgOf(r)); return; } setRes(r.data); };
  const start = async (id: string) => { setErr(''); const r = await api<any>(`/lms/exams/${id}/start`, { method: 'POST', online: true }); if (!r.ok) { setErr(msgOf(r)); return; } setRun(r.data); setAns(r.data.answers ?? {}); };
  const finish = useCallback(async (auto: boolean) => {
    if (!run) return; const r = await api<any>(`/lms/attempts/${run.attempt_id}/finish`, { method: 'POST', online: true, body: { answers: ans } });
    if (!r.ok) { setErr(msgOf(r)); return; } setRun(null); setMsg(`${auto ? t('Temps écoulé. ', 'Time is up. ') : ''}${t('Examen rendu. Résultat', 'Exam handed in. Result')} : ${r.data.score}/${r.data.max}`); await load();
  }, [run, ans, load, t]);
  // e-proctoring: the browser reports tab changes, focus loss, copy/paste and right clicks; the teacher sees the summary, nothing is cancelled automatically.
  useEffect(() => {
    if (!run) return; const send = (kind: string) => { void api(`/lms/attempts/${run.attempt_id}/events`, { method: 'POST', online: true, body: { kind } }); };
    const h = (ev: Event) => { if (ev.type === 'visibilitychange' && document.visibilityState !== 'hidden') return; send(EVENT_OF[ev.type]); };
    const types = Object.keys(EVENT_OF); types.forEach((x) => (x === 'blur' ? window : document).addEventListener(x, h));
    const fs = () => { if (!document.fullscreenElement) send('fullscreen_exit'); }; document.addEventListener('fullscreenchange', fs);
    return () => { types.forEach((x) => (x === 'blur' ? window : document).removeEventListener(x, h)); document.removeEventListener('fullscreenchange', fs); };
  }, [run]);
  useEffect(() => {
    if (!run) return; const end = new Date(run.deadline).getTime(); const tick = () => { const s = Math.max(0, Math.round((end - Date.now()) / 1000)); setLeft(s); if (s === 0) void finish(true); };
    tick(); const id = setInterval(tick, 1000); return () => clearInterval(id);
  }, [run, finish]);

  if (run) return (
    <Shell><div className="page-head"><div><h1>{run.title}</h1><small role="timer" aria-live="off">{t('Temps restant', 'Time left')} : {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}{run.proctoring ? ` — ${t('examen surveillé : changements d’onglet, copier-coller et perte de focus sont signalés à l’enseignant', 'proctored exam: tab changes, copy-paste and focus loss are reported to the teacher')}` : ''}</small></div></div>
      <Notes err={err} msg="" />
      {run.questions.map((x: any, i: number) => (
        <fieldset key={x.id} className="card" style={{ margin: '12px 0' }}><legend>{i + 1}. {x.prompt} <small>({x.points} pt)</small></legend>
          {x.kind === 'mcq' && x.options.map((o: string, k: number) => <label key={k} style={{ display: 'block' }}><input type="checkbox" checked={Array.isArray(ans[x.id]) ? (ans[x.id] as number[]).includes(k) : ans[x.id] === k} onChange={(ev) => { const cur = Array.isArray(ans[x.id]) ? (ans[x.id] as number[]) : ans[x.id] === undefined ? [] : [ans[x.id] as number]; setAns({ ...ans, [x.id]: ev.target.checked ? [...cur, k] : cur.filter((v) => v !== k) }); }} /> {o}</label>)}
          {x.kind === 'truefalse' && [true, false].map((v) => <label key={String(v)} style={{ display: 'block' }}><input type="radio" name={x.id} checked={ans[x.id] === v} onChange={() => setAns({ ...ans, [x.id]: v })} /> {v ? t('Vrai', 'True') : t('Faux', 'False')}</label>)}
          {x.kind === 'short' && <input value={(ans[x.id] as string) ?? ''} onChange={(ev) => setAns({ ...ans, [x.id]: ev.target.value })} aria-label={x.prompt} />}
        </fieldset>))}
      <button type="button" onClick={() => finish(false)}>{t('Rendre l’examen', 'Hand in the exam')}</button></Shell>);

  return (
    <Shell>
      <div className="page-head"><div><h1>{t('Examens en ligne', 'Online exams')}</h1><small>{t('Banque de questions, correction automatique, surveillance de l’intégrité.', 'Question bank, automatic grading, integrity monitoring.')}</small></div></div>
      {write && <div className="toolbar" role="tablist"><button type="button" role="tab" aria-selected={tab === 'exams'} className={tab === 'exams' ? '' : 'btn-sec'} onClick={() => setTab('exams')}>{t('Examens', 'Exams')}</button><button type="button" role="tab" aria-selected={tab === 'bank'} className={tab === 'bank' ? '' : 'btn-sec'} onClick={() => setTab('bank')}>{t('Banque de questions', 'Question bank')}</button></div>}
      <Notes err={err} msg={msg} />
      {write && tab === 'bank' && <>
        <details className="card" open style={{ margin: '12px 0' }}><summary>{t('Nouvelle question', 'New question')}</summary><div className="form-grid">
          <label>{t('Matière', 'Subject')} *<input value={q.subject} onChange={(x) => setQ({ ...q, subject: x.target.value })} /></label>
          <label>{t('Type', 'Type')}<select value={q.kind} onChange={(x) => setQ({ ...q, kind: x.target.value, answer: '' })}><option value="mcq">QCM</option><option value="truefalse">{t('Vrai / faux', 'True / false')}</option><option value="short">{t('Réponse courte', 'Short answer')}</option></select></label>
          <label>{t('Énoncé', 'Question')} *<textarea value={q.prompt} onChange={(x) => setQ({ ...q, prompt: x.target.value })} /></label>
          {q.kind === 'mcq' && <label>{t('Choix (un par ligne)', 'Choices (one per line)')}<textarea value={q.options} onChange={(x) => setQ({ ...q, options: x.target.value })} /></label>}
          <label>{q.kind === 'mcq' ? t('Bonne(s) réponse(s) : numéros séparés par des virgules (1 = premier choix)', 'Correct answer number(s), comma-separated (1 = first choice)') : q.kind === 'truefalse' ? t('Bonne réponse (true ou false)', 'Correct answer (true or false)') : t('Réponses acceptées, séparées par |', 'Accepted answers, separated by |')} *
            <input value={q.answer} onChange={(x) => setQ({ ...q, answer: x.target.value })} /></label>
          <label>{t('Points', 'Points')}<input type="number" step="0.25" min={0.25} value={q.points} onChange={(x) => setQ({ ...q, points: x.target.value })} /></label>
          <button type="button" onClick={addQ}>{t('Ajouter', 'Add')}</button></div></details>
        <div className="table-wrap"><table><thead><tr><th scope="col">{t('Matière', 'Subject')}</th><th scope="col">{t('Type', 'Type')}</th><th scope="col">{t('Énoncé', 'Question')}</th><th scope="col">Pts</th></tr></thead><tbody>{bank.map((x) => <tr key={x.id}><td>{x.subject}</td><td>{x.kind}</td><td>{x.prompt}</td><td>{x.points}</td></tr>)}</tbody></table></div></>}
      {(!write || tab === 'exams') && <>
        {write && <details className="card" style={{ margin: '12px 0' }}><summary>{t('Nouvel examen', 'New exam')}</summary><div className="form-grid">
          <ClassSelect classes={classes} value={e.class_id} onChange={(v) => setE({ ...e, class_id: v })} label={t('Classe', 'Class')} />
          <label>{t('Titre', 'Title')} *<input value={e.title} onChange={(x) => setE({ ...e, title: x.target.value })} /></label>
          <label>{t('Début', 'Start')} *<input type="datetime-local" value={e.starts_at} onChange={(x) => setE({ ...e, starts_at: x.target.value })} /></label>
          <label>{t('Durée (min)', 'Duration (min)')}<input type="number" min={5} max={480} value={e.duration_min} onChange={(x) => setE({ ...e, duration_min: x.target.value })} /></label>
          <fieldset><legend>{t('Questions', 'Questions')}</legend>{bank.map((x) => <label key={x.id} style={{ display: 'block' }}><input type="checkbox" checked={e.ids.includes(x.id)} onChange={(ev) => setE({ ...e, ids: ev.target.checked ? [...e.ids, x.id] : e.ids.filter((i) => i !== x.id) })} /> {x.prompt}</label>)}</fieldset>
          <button type="button" onClick={addE}>{t('Créer', 'Create')}</button></div></details>}
        {exams === null ? <p aria-busy="true">{t('Chargement…', 'Loading…')}</p> : exams.length === 0 ? <div className="empty-state">{t('Aucun examen.', 'No exams.')}</div> :
          <div className="table-wrap"><table><thead><tr><th scope="col">{t('Examen', 'Exam')}</th><th scope="col">{t('Début', 'Start')}</th><th scope="col">{t('Durée', 'Duration')}</th><th scope="col">{t('Questions', 'Questions')}</th><th scope="col">{t('Statut', 'Status')}</th><th scope="col" /></tr></thead>
            <tbody>{exams.map((x) => <tr key={x.id}><td>{x.title}</td><td>{when(x.starts_at, fr)}</td><td>{x.duration_min} min</td><td>{x.questions}</td>
              <td>{x.submitted_at ? `${x.score}/${x.max_score}` : x.status}</td>
              <td className="row-actions">{learn && x.status === 'published' && !x.submitted_at && <button type="button" onClick={() => start(x.id)}>{x.attempt_id ? t('Reprendre', 'Resume') : t('Commencer', 'Start')}</button>}
                {write && x.status === 'draft' && <button type="button" className="btn-sec" onClick={() => act(x.id, 'publish')}>{t('Publier', 'Publish')}</button>}
                {write && x.status === 'published' && <button type="button" className="btn-sec" onClick={() => act(x.id, 'close')}>{t('Clôturer', 'Close')}</button>}
                {write && <button type="button" className="btn-sec" onClick={() => results(x.id)}>{t('Résultats', 'Results')}</button>}</td></tr>)}</tbody></table></div>}
        {res && <section className="card"><h2>{res.title}</h2><table><thead><tr><th scope="col">{t('Élève', 'Student')}</th><th scope="col">{t('Note', 'Score')}</th><th scope="col">%</th><th scope="col">{t('Surveillance', 'Proctoring')}</th></tr></thead>
          <tbody>{res.results.map((r: any) => <tr key={r.id}><td>{r.name}</td><td>{r.submitted_at ? `${r.score}/${r.max_score}` : t('en cours', 'in progress')}</td><td>{r.percent ?? '—'}</td><td>{r.proctoring ? `${r.proctoring.level} (${Object.entries(r.proctoring.counts).map(([k, v]) => `${k}×${v}`).join(', ') || '—'})` : '—'}</td></tr>)}</tbody></table></section>}
      </>}
    </Shell>);
}
