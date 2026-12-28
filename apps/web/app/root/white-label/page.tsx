'use client';
import { useCallback, useEffect, useState } from 'react';
import Shell from '../../../components/Shell';
import { api } from '../../../lib/api';
import { msgOf } from '../../../lib/profile';
import { useLang } from '../../../lib/useLang';

const RULES = [['online_enrolment', 'Inscription en ligne', 'Online enrolment'], ['public_directory', 'Annuaire public', 'Public directory'], ['student_ranking', 'Classement des élèves', 'Student ranking'], ['parent_messaging', 'Messagerie parents', 'Parent messaging']] as const;

/** Root console: groups of schools (shared brand and locked rules) and custom domains. */
export default function WhiteLabelRoot() {
  const { t, fr } = useLang();
  const [groups, setGroups] = useState<any[]>([]); const [schools, setSchools] = useState<any[]>([]);
  const [err, setErr] = useState(''); const [msg, setMsg] = useState('');
  const [g, setG] = useState({ slug: '', name: '', primary_color: '#1d4ed8', tagline: '' }); const [locks, setLocks] = useState<Record<string, boolean | undefined>>({});
  const [dom, setDom] = useState<Record<string, string>>({}); const [pick, setPick] = useState<Record<string, string>>({});
  const load = useCallback(async () => {
    const [a, b] = await Promise.all([api<any[]>('/school-groups'), api<any[]>('/tenants')]);
    if (!a.ok) { setErr(msgOf(a)); return; } setGroups(a.data ?? []); setSchools(b.data ?? []);
  }, []);
  useEffect(() => { void load(); }, [load]);
  const done = async (r: { ok: boolean; error?: string }, ok: string) => { if (!r.ok) { setErr(msgOf(r)); return; } setErr(''); setMsg(ok); await load(); };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    const flags: Record<string, boolean> = {}; const locked: string[] = [];
    for (const [k] of RULES) if (locks[k] !== undefined) { flags[k] = locks[k] as boolean; locked.push(k); }
    const body = { slug: g.slug, name: g.name, branding: { primary_color: g.primary_color, ...(g.tagline ? { tagline: g.tagline } : {}) }, rules: { flags, locked } };
    await done(await api('/school-groups', { method: 'POST', online: true, body }), t('Groupe créé.', 'Group created.'));
  };

  return (
    <Shell>
      <div className="page-head"><div><h1>{t('Marque blanche : groupes et domaines', 'White label: groups and domains')}</h1></div></div>
      {err && <p role="alert">{err}</p>}{msg && <p role="status">{msg}</p>}
      <section aria-labelledby="g-h"><h2 id="g-h">{t('Nouveau groupe d’écoles', 'New school group')}</h2>
        <form className="form-grid" onSubmit={create}>
          <label>{t('Code', 'Code')}<input required pattern="[a-z0-9_]{2,40}" value={g.slug} onChange={(e) => setG({ ...g, slug: e.target.value })} /></label>
          <label>{t('Nom', 'Name')}<input required maxLength={120} value={g.name} onChange={(e) => setG({ ...g, name: e.target.value })} /></label>
          <label>{t('Couleur', 'Colour')}<input type="color" value={g.primary_color} onChange={(e) => setG({ ...g, primary_color: e.target.value })} /></label>
          <label>{t('Slogan', 'Tagline')}<input maxLength={160} value={g.tagline} onChange={(e) => setG({ ...g, tagline: e.target.value })} /></label>
          <fieldset><legend>{t('Règles imposées aux écoles du groupe', 'Rules imposed on the group’s schools')}</legend>
            {RULES.map(([k, a, b]) => <label key={k}>{fr ? a : b} <select value={locks[k] === undefined ? '' : String(locks[k])} onChange={(e) => setLocks({ ...locks, [k]: e.target.value === '' ? undefined : e.target.value === 'true' })}>
              <option value="">{t('Libre', 'Free')}</option><option value="true">{t('Imposé : activé', 'Locked: on')}</option><option value="false">{t('Imposé : désactivé', 'Locked: off')}</option></select></label>)}
          </fieldset>
          <button type="submit">{t('Créer', 'Create')}</button>
        </form></section>
      <section aria-labelledby="l-h"><h2 id="l-h">{t('Groupes', 'Groups')}</h2>
        {groups.length === 0 ? <p>{t('Aucun groupe.', 'No groups.')}</p> : <ul>{groups.map((x) => <li key={x.slug}><strong>{x.name}</strong> ({x.slug}) — {x.schools} {t('école(s)', 'school(s)')}
          {' '}<select aria-label={t('Ajouter une école', 'Add a school')} value={pick[x.slug] ?? ''} onChange={(e) => setPick({ ...pick, [x.slug]: e.target.value })}><option value="">{t('Ajouter une école…', 'Add a school…')}</option>{schools.map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}</select>
          <button type="button" disabled={!pick[x.slug]} onClick={() => void (async () => done(await api(`/school-groups/${x.slug}/members/${pick[x.slug]}`, { method: 'PUT', online: true }), t('École ajoutée.', 'School added.')))()}>{t('Ajouter', 'Add')}</button></li>)}</ul>}
      </section>
      <section aria-labelledby="d-h"><h2 id="d-h">{t('Domaine personnalisé par école', 'Custom domain per school')}</h2>
        <p className="hint">{t('Enregistrer le domaine ici ne suffit pas : chez votre registraire, créez un enregistrement CNAME du domaine vers l’adresse de l’application web (par exemple ecolemanager-web.onrender.com), puis ajoutez ce même domaine dans les « Custom Domains » du service web chez l’hébergeur pour qu’il émette le certificat HTTPS. Une fois le DNS propagé, le domaine ouvre le site public de l’école.', 'Saving the domain here is not enough: at your registrar create a CNAME record from the domain to the web application address (for example ecolemanager-web.onrender.com), then add the same domain under “Custom Domains” of the web service at your host so it issues the HTTPS certificate. Once DNS has propagated, the domain opens the school’s public site.')}</p>
        <ul>{schools.map((s) => <li key={s.slug}>{s.name}{' '}
          <input aria-label={`${t('Domaine de', 'Domain of')} ${s.name}`} placeholder="ecole.example.com" value={dom[s.slug] ?? s.custom_domain ?? ''} onChange={(e) => setDom({ ...dom, [s.slug]: e.target.value })} />
          <button type="button" onClick={() => void (async () => done(await api(`/tenants/${s.slug}/domain`, { method: 'PUT', online: true, body: { domain: (dom[s.slug] ?? s.custom_domain ?? '') || null } }), t('Domaine enregistré.', 'Domain saved.')))()}>{t('Enregistrer', 'Save')}</button></li>)}</ul>
      </section>
    </Shell>
  );
}
