'use client';
import { useCallback, useEffect, useState } from 'react';
import Shell from '../../components/Shell';
import { api, getSession, setContext } from '../../lib/api';
import { decodeClaims } from '../../lib/pkce';
import { useLang } from '../../lib/useLang';

const TYPES: [string, string, string][] = [['primary', 'Primaire', 'Primary'], ['college', 'Collège', 'Lower secondary'], ['lycee', 'Lycée', 'Upper secondary'], ['university', 'Université / Supérieur', 'University']];
const slugify = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
const msgOf = (r: { error?: string }) => { try { const e = JSON.parse(r.error ?? '""'); return typeof e === 'string' ? e : Array.isArray(e) ? e.join(', ') : JSON.stringify(e); } catch { return r.error ?? 'error'; } };

/** Country console: a country super-admin sees and manages only the schools of his own country. */
export default function CountryConsole() {
  const { fr, t } = useLang();
  const [country, setCountry] = useState('');
  const [schools, setSchools] = useState<any[]>([]); const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const [f, setF] = useState({ name: '', slug: '', school_type: 'lycee', region: '', city: '', school_year: '' }); const [touched, setTouched] = useState(false);

  const load = useCallback(async () => { const s = await api('/tenants'); setSchools(s.data ?? []); }, []);
  useEffect(() => { const s = getSession(); if (s) { const c = decodeClaims(s.token).country; setCountry(typeof c === 'string' ? c.toUpperCase() : ''); } void load(); }, [load]);

  const create = async () => {
    setErr(''); setMsg('');
    const r = await api('/tenants', { method: 'POST', online: true, body: { slug: f.slug, name: f.name, school_type: f.school_type, country_code: country, region: f.region || undefined, city: f.city || undefined, school_year: f.school_year || undefined, with_default_modules: true } });
    if (!r.ok) { setErr(msgOf(r)); return; }
    setMsg(t(`École « ${f.name} » créée avec son espace de données isolé.`, `School “${f.name}” created with its own isolated data space.`));
    setF({ ...f, name: '', slug: '', region: '', city: '' }); setTouched(false); await load();
  };
  const toggle = async (s: any) => { const r = await api(`/tenants/${s.slug}`, { method: 'PATCH', online: true, body: { active: !s.active } }); setErr(r.ok ? '' : msgOf(r)); await load(); };
  const open = (slug: string) => { setContext(slug); window.location.assign('/'); };

  return (
    <Shell>
      <div className="hero"><h1>{t('Écoles de mon pays', 'Schools of my country')} {country && <small>({country})</small>}</h1>
        <p>{t('Vous gérez toutes les écoles de votre pays : créez-les, ouvrez-les pour agir à l’intérieur et gérez leurs administrateurs. Les écoles des autres pays ne vous sont pas accessibles.', 'You manage every school of your country: create them, open them to act inside and manage their administrators. Schools of other countries are out of your reach.')}</p></div>
      {schools.length === 0 ? <p className="empty">{t('Aucune école dans votre pays pour le moment : créez la première ci-dessous.', 'No school in your country yet: create the first one below.')}</p> : (
        <table>
          <thead><tr><th>{t('École', 'School')}</th><th>{t('Type', 'Type')}</th><th>{t('Ville', 'City')}</th><th>{t('Statut', 'Status')}</th><th>{t('Actions', 'Actions')}</th></tr></thead>
          <tbody>{schools.map((s) => (
            <tr key={s.id}>
              <td><strong>{s.name}</strong><br /><small>{s.slug}</small></td>
              <td>{TYPES.find((x) => x[0] === s.school_type)?.[fr ? 1 : 2] ?? s.school_type}</td>
              <td>{s.city ?? '—'}</td>
              <td><span className={`badge ${s.active ? 'ok' : 'off'}`}>{s.active ? t('Active', 'Active') : t('Désactivée', 'Inactive')}</span></td>
              <td><div className="actions"><button onClick={() => open(s.slug)}>{t('Ouvrir', 'Open')}</button><button onClick={() => toggle(s)}>{s.active ? t('Désactiver', 'Deactivate') : t('Activer', 'Activate')}</button></div></td>
            </tr>))}</tbody>
        </table>
      )}
      <section aria-labelledby="h-new">
        <h2 id="h-new">{t('Créer une école dans mon pays', 'Create a school in my country')}</h2>
        {msg && <p role="status">{msg}</p>}{err && <p role="alert">{err}</p>}
        <div className="form-grid">
          <label>{t('Nom de l’établissement', 'School name')}<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value, slug: touched ? f.slug : slugify(e.target.value) })} /></label>
          <label>{t('Identifiant (sous-domaine)', 'Identifier (subdomain)')}<input value={f.slug} onChange={(e) => { setTouched(true); setF({ ...f, slug: slugify(e.target.value) }); }} /></label>
          <label>{t('Type', 'Type')}<select value={f.school_type} onChange={(e) => setF({ ...f, school_type: e.target.value })}>{TYPES.map((x) => <option key={x[0]} value={x[0]}>{fr ? x[1] : x[2]}</option>)}</select></label>
          <label>{t('Province / région', 'Province / region')}<input value={f.region} onChange={(e) => setF({ ...f, region: e.target.value })} /></label>
          <label>{t('Ville', 'City')}<input value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></label>
          <label>{t('Année scolaire de départ (facultatif)', 'Starting school year (optional)')}<input placeholder={t('ex. 2026-2027 — vide : année par défaut du pays', 'e.g. 2026-2027 — empty: the country’s default year')} value={f.school_year} onChange={(e) => setF({ ...f, school_year: e.target.value.trim() })} /></label>
        </div>
        <p style={{ marginTop: 14 }}><button onClick={create} disabled={!f.name || f.slug.length < 2 || !country}>{t('Créer l’établissement', 'Create the school')}</button></p>
      </section>
    </Shell>
  );
}
