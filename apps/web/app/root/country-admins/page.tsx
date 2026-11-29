'use client';
import { useCallback, useEffect, useState } from 'react';
import Shell from '../../../components/Shell';
import { api } from '../../../lib/api';
import { useLang } from '../../../lib/useLang';

const msgOf = (r: { error?: string }) => { try { const e = JSON.parse(r.error ?? '""'); return typeof e === 'string' ? e : Array.isArray(e) ? e.join(', ') : JSON.stringify(e); } catch { return r.error ?? 'error'; } };

/** Root console: appoint the country super-admins (one per country or several), who then manage every school of their country. */
export default function CountryAdmins() {
  const { t, l } = useLang();
  const [rows, setRows] = useState<any[]>([]); const [countries, setCountries] = useState<any[]>([]);
  const [f, setF] = useState({ email: '', country_code: '', password: '' }); const [msg, setMsg] = useState(''); const [err, setErr] = useState(''); const [temp, setTemp] = useState('');
  const load = useCallback(async () => { const r = await api('/admin/country-admins'); setRows(r.data ?? []); const c = await api('/admin/countries'); setCountries(Array.isArray(c.data) ? c.data : []); }, []);
  useEffect(() => { void load(); }, [load]);
  const create = async () => {
    setErr(''); setMsg(''); setTemp('');
    const r = await api('/admin/country-admins', { method: 'POST', online: true, body: { email: f.email, country_code: f.country_code, password: f.password || undefined } });
    if (!r.ok) { setErr(msgOf(r)); return; }
    setMsg(t(`Super-Admin du pays créé : ${r.data.email} (${r.data.country_code}).`, `Country super-admin created: ${r.data.email} (${r.data.country_code}).`)); setTemp(r.data.temporary_password ?? '');
    setF({ email: '', country_code: f.country_code, password: '' }); await load();
  };
  return (
    <Shell>
      <div className="hero"><h1>{t('Super-admins de pays', 'Country super-admins')}</h1>
        <p>{t('Un super-admin de pays gère toutes les écoles de son pays ainsi que les rôles et permissions de ce pays. Il ne voit aucune école d’un autre pays.', 'A country super-admin manages every school of their country and that country’s roles and permissions. They see no school of another country.')}</p></div>
      {msg && <p role="status">{msg}</p>}{err && <p role="alert">{err}</p>}
      {temp && <p role="status">{t('Mot de passe provisoire (à transmettre une seule fois) :', 'Temporary password (hand it over once):')} <code>{temp}</code></p>}
      <section aria-labelledby="h-new">
        <h2 id="h-new">{t('Nommer un super-admin de pays', 'Appoint a country super-admin')}</h2>
        <div className="form-grid">
          <label>{t('Adresse e-mail', 'Email address')}<input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
          <label>{t('Pays', 'Country')}<select value={f.country_code} onChange={(e) => setF({ ...f, country_code: e.target.value })}><option value="">—</option>{countries.map((c: any) => <option key={c.code} value={c.code}>{c.name_fr ?? c.code}{c.name_en && c.name_en !== c.name_fr ? ` / ${c.name_en}` : ''}</option>)}</select></label>
          <label>{t('Mot de passe (facultatif : généré sinon)', 'Password (optional: generated otherwise)')}<input type="text" autoComplete="off" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></label>
        </div>
        <p style={{ marginTop: 14 }}><button onClick={create} disabled={!f.email || !f.country_code}>{t('Créer le compte', 'Create the account')}</button></p>
      </section>
      <h2>{t('Super-admins nommés', 'Appointed super-admins')}</h2>
      {rows.length === 0 ? <p className="empty">{t('Aucun super-admin de pays pour le moment.', 'No country super-admin yet.')}</p> : (
        <table><thead><tr><th>{t('E-mail', 'Email')}</th><th>{t('Pays', 'Country')}</th><th>{t('Depuis', 'Since')}</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.id}><td>{r.email ?? r.id}</td><td>{r.country_code}</td><td>{new Date(r.created_at).toLocaleDateString(l)}</td></tr>)}</tbody></table>
      )}
    </Shell>
  );
}
