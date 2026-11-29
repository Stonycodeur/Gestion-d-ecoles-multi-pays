'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Shell from '../../../components/Shell';
import Confirm from '../../../components/Confirm';
import Icon from '../../../components/Icon';
import { api, isCountrySession } from '../../../lib/api';
import { msgOf } from '../../../lib/profile';
import { useLang } from '../../../lib/useLang';

interface Role { code: string; label_fr: string; label_en: string; scope: string; editable: boolean; permissions: string[]; changed: boolean; custom?: boolean; base_role?: string }
interface Matrix { country: string; roles: Role[]; permissions: { code: string; group: string; label_fr: string; label_en: string; group_fr: string; group_en: string }[] }

const BASES = ['admin', 'head', 'teacher', 'education_assistant', 'accountant', 'student', 'guardian', 'inspector'];

/** Roles and permissions: which role may do what. The root edits the rules of every country (or one country); a country super-admin edits those of his own country and creates custom roles. */
export default function RolesPage() {
  const { t, fr } = useLang();
  const own = isCountrySession();   // a country super-admin: his country is fixed by the server
  const [country, setCountry] = useState(''); const [countries, setCountries] = useState<{ code: string; name_fr?: string; name_en?: string; name?: string }[]>([]);
  const [nf, setNf] = useState({ label_fr: '', label_en: '', base_role: 'teacher' }); const [del, setDel] = useState(false);
  const qs = !own && country ? `?country=${country}` : '';
  const [m, setM] = useState<Matrix | null>(null); const [code, setCode] = useState('');
  const [draft, setDraft] = useState<Set<string>>(new Set()); const [q, setQ] = useState('');
  const [msg, setMsg] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [reset, setReset] = useState(false);

  const load = useCallback(async (keep?: string, c = country) => {
    const r = await api<Matrix>(`/roles/matrix${!own && c ? `?country=${c}` : ''}`);
    if (!r.ok || !r.data) { setErr(msgOf(r)); return; }
    setM(r.data);
    const pick = r.data.roles.find((x) => x.code === (keep ?? code)) ?? r.data.roles.find((x) => x.editable) ?? r.data.roles[0];
    setCode(pick.code); setDraft(new Set(pick.permissions));
  }, [code, country, own]);
  useEffect(() => { void load(); if (!own) void api<any[]>('/admin/countries').then((c) => setCountries(Array.isArray(c.data) ? c.data : [])); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  const pickCountry = (c: string) => { setCountry(c); setMsg(''); setErr(''); void load(undefined, c); };

  const role = m?.roles.find((r) => r.code === code);
  const groups = useMemo(() => {
    const g = new Map<string, string[]>();
    for (const p of m?.permissions ?? []) if (!q || p.code.includes(q.toLowerCase()) || p.label_fr.toLowerCase().includes(q.toLowerCase()) || p.label_en.toLowerCase().includes(q.toLowerCase())) g.set(p.group, [...(g.get(p.group) ?? []), p.code]);
    return [...g.entries()];
  }, [m, q]);
  const permOf = (c: string) => m?.permissions.find((x) => x.code === c);
  const plabel = (c: string) => { const x = permOf(c); return x ? (fr ? x.label_fr : x.label_en) : c; };
  const glabel = (g: string) => { const x = m?.permissions.find((y) => y.group === g); return x ? (fr ? x.group_fr : x.group_en) : g; };
  const dirty = !!role && (draft.size !== role.permissions.length || role.permissions.some((p) => !draft.has(p)));
  const label = (r: Role) => (fr ? r.label_fr : r.label_en);
  const toggle = (p: string) => { const n = new Set(draft); if (n.has(p)) n.delete(p); else n.add(p); setDraft(n); setMsg(''); };
  const toggleGroup = (ps: string[], on: boolean) => { const n = new Set(draft); for (const p of ps) { if (on) n.add(p); else n.delete(p); } setDraft(n); setMsg(''); };
  const pickRole = (c: string) => { const r = m!.roles.find((x) => x.code === c)!; setCode(c); setDraft(new Set(r.permissions)); setMsg(''); setErr(''); };

  const save = async () => {
    if (!role) return; setBusy(true); setErr('');
    const r = await api(role.custom ? `/roles/custom/${role.code}/permissions${qs}` : `/roles/${role.code}/permissions${qs}`, { method: 'PUT', online: true, body: { permissions: [...draft] } });
    setBusy(false);
    if (!r.ok) { setErr(msgOf(r)); return; }
    setMsg(t('Permissions enregistrées. Elles s’appliquent à tous les comptes de ce rôle.', 'Permissions saved. They apply to every account with this role.')); await load(role.code);
  };
  const doReset = async () => {
    if (!role) return; const r = await api(`/roles/${role.code}/reset${qs}`, { method: 'POST', online: true });
    setReset(false); if (!r.ok) { setErr(msgOf(r)); return; }
    setMsg(t('Permissions d’origine rétablies.', 'Default permissions restored.')); await load(role.code);
  };

  const createCustom = async () => {
    setBusy(true); setErr(''); const r = await api<Role>(`/roles/custom${qs}`, { method: 'POST', online: true, body: nf }); setBusy(false);
    if (!r.ok || !r.data) { setErr(msgOf(r)); return; }
    setNf({ label_fr: '', label_en: '', base_role: 'teacher' }); setMsg(t('Rôle créé. Cochez ses permissions puis enregistrez.', 'Role created. Tick its permissions, then save.')); await load(r.data.code);
  };
  const doDelete = async () => {
    if (!role) return; const r = await api(`/roles/custom/${role.code}${qs}`, { method: 'DELETE', online: true });
    setDel(false); if (!r.ok) { setErr(msgOf(r)); return; }
    setMsg(t('Rôle supprimé.', 'Role deleted.')); await load('teacher');
  };

  return (
    <Shell>
      <div className="page-head"><div><h1>{t('Rôles et permissions', 'Roles and permissions')}</h1><small>{t('Ce que chaque rôle peut faire dans la plateforme', 'What each role may do on the platform')}</small></div></div>
      <p className="muted">{t('Choisissez un rôle, cochez ce qu’il peut faire, puis enregistrez. Le Super-Admin racine (immuable) et le Visiteur ne sont pas modifiables. ', 'Pick a role, tick what it may do, then save. The root Super-Admin (immutable) and the Visitor are not editable. ')}
        {own ? t('Les changements valent pour toutes les écoles de votre pays.', 'Changes apply to every school of your country.') : t('Sans pays choisi, les changements valent pour tous les pays ; un pays choisi les ajuste pour lui seul.', 'With no country chosen, changes apply to every country; a chosen country adjusts them for itself only.')}</p>
      {!own && <label>{t('Pays', 'Country')} <select value={country} onChange={(e) => pickCountry(e.target.value)}><option value="">{t('Tous les pays (règles de base)', 'All countries (base rules)')}</option>
        {countries.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.name_fr ?? c.name ?? c.name_en ?? ''}</option>)}</select></label>}
      {(own || country) && (
        <details className="card" style={{ margin: '12px 0' }}><summary>{t('Créer un rôle personnalisé pour ce pays', 'Create a custom role for this country')}</summary>
          <div className="form-grid">
            <label>{t('Nom (français)', 'Name (French)')}<input value={nf.label_fr} onChange={(e) => setNf({ ...nf, label_fr: e.target.value })} maxLength={80} /></label>
            <label>{t('Nom (anglais)', 'Name (English)')}<input value={nf.label_en} onChange={(e) => setNf({ ...nf, label_en: e.target.value })} maxLength={80} /></label>
            <label>{t('Basé sur le rôle', 'Based on role')}<select value={nf.base_role} onChange={(e) => setNf({ ...nf, base_role: e.target.value })}>{BASES.map((b) => { const r = m?.roles.find((x) => x.code === b); return <option key={b} value={b}>{r ? label(r) : b}</option>; })}</select></label>
            <button type="button" disabled={busy || nf.label_fr.trim().length < 2} onClick={createCustom}>{t('Créer le rôle', 'Create role')}</button>
          </div>
          <small className="muted">{t('Le rôle garde les règles de portée du rôle de base (un professeur ne voit que ses classes, un parent que ses enfants…).', 'The role keeps the scope rules of its base role (a teacher sees only their classes, a parent only their children…).')}</small>
        </details>)}

      {err && <p role="alert">{err}</p>}{msg && <p role="status">{msg}</p>}
      {!m ? <p>{t('Chargement…', 'Loading…')}</p> : (
        <div className="matrix-layout">
          <nav aria-label={t('Rôles', 'Roles')}>
            <ul className="list-pick">{m.roles.map((r) => (
              <li key={r.code}><button type="button" aria-pressed={r.code === code} onClick={() => pickRole(r.code)}>
                <span>{label(r)}{r.custom && <> <span className="badge">{t('perso', 'custom')}</span></>}{r.changed && <> <span className="badge">{t('modifié', 'changed')}</span></>}</span>
                <span>{r.editable ? r.permissions.length : <Icon name="lock" />}</span></button></li>))}</ul>
          </nav>
          {role && (
            <section aria-labelledby="h-role">
              <div className="page-head"><h2 id="h-role" style={{ margin: 0 }}>{label(role)}</h2>
                {role.editable && <div className="row-actions">
                  {role.custom ? <button type="button" className="btn-sec" onClick={() => setDel(true)}><Icon name="trash" /> {t('Supprimer le rôle', 'Delete role')}</button> : <button type="button" className="btn-sec" disabled={!role.changed} onClick={() => setReset(true)}><Icon name="restore" /> {t('Rétablir les valeurs d’origine', 'Restore defaults')}</button>}
                  <button type="button" disabled={!dirty || busy} onClick={save}>{t('Enregistrer', 'Save')}</button></div>}</div>
              {!role.editable && <p role="note"><Icon name="lock" /> {t('Ce rôle est fixe et ne peut pas être modifié.', 'This role is fixed and cannot be changed.')}</p>}
              <label className="grow"><span className="sr-only">{t('Filtrer', 'Filter')}</span><input type="search" placeholder={t('Filtrer les permissions…', 'Filter permissions…')} value={q} onChange={(e) => setQ(e.target.value)} /></label>
              {groups.map(([g, ps]) => {
                const on = ps.filter((p) => draft.has(p)).length;
                return (
                  <fieldset key={g} className="perm-group">
                    <legend>{glabel(g)} <small>({on}/{ps.length})</small></legend>
                    {role.editable && <div className="row-actions"><button type="button" className="btn-sec" onClick={() => toggleGroup(ps, true)}>{t('Tout cocher', 'Select all')}</button><button type="button" className="btn-sec" onClick={() => toggleGroup(ps, false)}>{t('Tout décocher', 'Clear all')}</button></div>}
                    <div className="perm-grid">{ps.map((p) => (
                      <label key={p} className="check"><input type="checkbox" checked={draft.has(p)} disabled={!role.editable} onChange={() => toggle(p)} /> {plabel(p)} <small className="muted"><code>{p}</code></small></label>))}</div>
                  </fieldset>);
              })}
              {groups.length === 0 && <div className="empty-state"><Icon name="search" />{t('Aucune permission ne correspond.', 'No permission matches.')}</div>}
            </section>)}
        </div>)}
      {del && role && <Confirm title={t('Supprimer ce rôle ?', 'Delete this role?')} body={t(`Le rôle « ${label(role)} » sera supprimé et retiré à ses titulaires.`, `The “${label(role)}” role will be deleted and removed from its holders.`)} label={t('Supprimer', 'Delete')} onConfirm={doDelete} onClose={() => setDel(false)} />}
      {reset && role && <Confirm title={t('Rétablir les valeurs d’origine ?', 'Restore defaults?')} body={t(`Les permissions du rôle « ${label(role)} » reviendront à leur réglage d’origine.`, `The “${label(role)}” role’s permissions go back to their defaults.`)} label={t('Rétablir', 'Restore')} danger={false} onConfirm={doReset} onClose={() => setReset(false)} />}
    </Shell>
  );
}
