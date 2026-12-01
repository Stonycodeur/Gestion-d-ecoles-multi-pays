'use client';
import { useCallback, useEffect, useState } from 'react';
import Shell from './Shell';
import { api } from '../lib/api';
import { msgOf } from '../lib/profile';
import { useLang } from '../lib/useLang';
import { applyBrand } from './BrandTheme';

const RULES = [
  ['online_enrolment', 'Inscription en ligne ouverte', 'Online enrolment open'],
  ['public_directory', 'Visible dans l’annuaire public', 'Listed in the public directory'],
  ['student_ranking', 'Classement des élèves affiché', 'Student ranking shown'],
  ['parent_messaging', 'Parents autorisés à écrire aux enseignants', 'Parents may write to teachers'],
] as const;

/** White label: the school chooses its name, colour and logo, and its own rules within the limits set by its group of schools. */
export function BrandingScreen() {
  const { t, fr } = useLang();
  const [d, setD] = useState<any>(null); const [err, setErr] = useState(''); const [msg, setMsg] = useState('');
  const [f, setF] = useState({ display_name: '', tagline: '', primary_color: '#1d4ed8', support_email: '', website: '', footer_text: '', hide_platform_name: false, logo_data: '' });
  const load = useCallback(async () => {
    const r = await api<any>('/branding'); if (!r.ok) { setErr(msgOf(r)); return; }
    setD(r.data); const b = r.data.branding; setF({ display_name: b.display_name ?? '', tagline: b.tagline ?? '', primary_color: b.primary_color, support_email: b.support_email ?? '', website: b.website ?? '', footer_text: b.footer_text ?? '', hide_platform_name: !!b.hide_platform_name, logo_data: b.logo_data ?? '' });
  }, []);
  useEffect(() => { void load(); }, [load]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setMsg('');
    const body: Record<string, unknown> = { ...f }; for (const k of ['tagline', 'support_email', 'website', 'footer_text', 'logo_data']) if (!body[k]) delete body[k];
    const r = await api<any>('/branding', { method: 'PUT', online: true, body }); if (!r.ok) { setErr(msgOf(r)); return; }
    setMsg(t('Image de marque enregistrée.', 'Brand saved.')); setD(r.data); applyBrand(r.data.branding);
  };
  const pickLogo = (file?: File) => {
    if (!file) return; if (file.size > 100_000) { setErr(t('Logo trop lourd (100 Ko maximum, PNG, JPEG ou WebP).', 'Logo too large (100 KB max, PNG, JPEG or WebP).')); return; }
    const rd = new FileReader(); rd.onload = () => setF((x) => ({ ...x, logo_data: String(rd.result) })); rd.readAsDataURL(file);
  };
  const setRule = async (k: string, v: boolean) => {
    setErr(''); setMsg('');
    const flags = { ...(d?.school_rules?.flags ?? {}), [k]: v };
    const r = await api<any>('/branding/rules', { method: 'PUT', online: true, body: { flags } }); if (!r.ok) { setErr(msgOf(r)); return; }
    setD(r.data);
  };
  const locked: string[] = d?.locked ?? [];

  return (
    <Shell>
      <div className="page-head"><div><h1>{t('Image de marque et règles', 'Brand and rules')}</h1><small>{d?.group ? t(`Groupe : ${d.group.name}`, `Group: ${d.group.name}`) : t('Ces réglages s’appliquent à votre école.', 'These settings apply to your school.')}{d?.custom_domain ? ` · ${d.custom_domain}` : ''}</small></div></div>
      {err && <p role="alert">{err}</p>}{msg && <p role="status">{msg}</p>}
      {d && <form className="form-grid" onSubmit={save}>
        <label>{t('Nom affiché', 'Display name')}<input maxLength={120} value={f.display_name} onChange={(e) => setF({ ...f, display_name: e.target.value })} /></label>
        <label>{t('Slogan', 'Tagline')}<input maxLength={160} value={f.tagline} onChange={(e) => setF({ ...f, tagline: e.target.value })} /></label>
        <label>{t('Couleur principale', 'Primary colour')}<input type="color" value={f.primary_color} onChange={(e) => setF({ ...f, primary_color: e.target.value })} /></label>
        <label>{t('E-mail d’assistance', 'Support email')}<input type="email" value={f.support_email} onChange={(e) => setF({ ...f, support_email: e.target.value })} /></label>
        <label>{t('Site web (https)', 'Website (https)')}<input type="url" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} /></label>
        <label>{t('Pied de page', 'Footer text')}<input maxLength={200} value={f.footer_text} onChange={(e) => setF({ ...f, footer_text: e.target.value })} /></label>
        <label>{t('Logo (PNG, JPEG ou WebP)', 'Logo (PNG, JPEG or WebP)')}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => pickLogo(e.target.files?.[0])} /></label>
        {f.logo_data && <p><img src={f.logo_data} alt={t('Aperçu du logo', 'Logo preview')} style={{ maxHeight: 64 }} /> <button type="button" onClick={() => setF({ ...f, logo_data: '' })}>{t('Retirer', 'Remove')}</button></p>}
        <label><input type="checkbox" checked={f.hide_platform_name} onChange={(e) => setF({ ...f, hide_platform_name: e.target.checked })} /> {t('Masquer le nom de la plateforme', 'Hide the platform name')}</label>
        <button type="submit">{t('Enregistrer', 'Save')}</button>
      </form>}
      {d && <section aria-labelledby="rules-h"><h2 id="rules-h">{t('Règles de l’école', 'School rules')}</h2>
        <ul>{RULES.map(([k, frl, enl]) => <li key={k}><label><input type="checkbox" disabled={locked.includes(k)} checked={!!d.rules[k]} onChange={(e) => void setRule(k, e.target.checked)} /> {fr ? frl : enl}{locked.includes(k) ? ` — ${t('imposé par le groupe', 'set by the group')}` : ''}</label></li>)}</ul>
      </section>}
    </Shell>
  );
}
