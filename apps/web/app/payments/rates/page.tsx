'use client';
import { useCallback, useEffect, useState } from 'react';
import Shell from '../../../components/Shell';
import { api } from '../../../lib/api';
import { msgOf } from '../../../lib/profile';
import { useLang } from '../../../lib/useLang';

interface Rate { base: string; quote: string; rate: number }

/** Exchange rates used to charge an invoice in a currency a payment method accepts (e.g. XAF invoice paid by card in EUR). Editing is reserved to country administrators. */
export default function RatesPage() {
  const { t } = useLang();
  const [rates, setRates] = useState<Rate[]>([]); const [err, setErr] = useState(''); const [msg, setMsg] = useState('');
  const [f, setF] = useState({ base: '', quote: '', rate: '' });
  const load = useCallback(async () => { const r = await api<Rate[]>('/payments/rates'); if (!r.ok) { setErr(msgOf(r)); return; } setRates(r.data ?? []); }, []);
  useEffect(() => { void load(); }, [load]);
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setMsg('');
    const r = await api('/payments/rates', { method: 'PUT', online: true, body: { base: f.base.toUpperCase(), quote: f.quote.toUpperCase(), rate: Number(f.rate) } });
    if (!r.ok) { setErr(msgOf(r)); return; } setMsg(t('Taux enregistré.', 'Rate saved.')); setF({ base: '', quote: '', rate: '' }); await load();
  };
  return (
    <Shell>
      <div className="page-head"><div><h1>{t('Taux de change', 'Exchange rates')}</h1><small>{t('1 unité de la devise de départ vaut ce montant dans la devise d’arrivée.', '1 unit of the base currency equals this amount in the quote currency.')}</small></div></div>
      {err && <p role="alert">{err}</p>}{msg && <p role="status">{msg}</p>}
      <table><caption className="sr-only">{t('Taux de change configurés', 'Configured exchange rates')}</caption>
        <thead><tr><th scope="col">{t('De', 'From')}</th><th scope="col">{t('Vers', 'To')}</th><th scope="col">{t('Taux', 'Rate')}</th></tr></thead>
        <tbody>{rates.length === 0 ? <tr><td colSpan={3}>{t('Aucun taux configuré.', 'No rate configured.')}</td></tr> : rates.map((r) => <tr key={`${r.base}${r.quote}`}><td>{r.base}</td><td>{r.quote}</td><td>{r.rate}</td></tr>)}</tbody></table>
      <form className="form-grid" onSubmit={save}>
        <label>{t('Devise de départ', 'Base currency')}<input required pattern="[A-Za-z]{3}" maxLength={3} placeholder="XAF" value={f.base} onChange={(e) => setF({ ...f, base: e.target.value })} /></label>
        <label>{t('Devise d’arrivée', 'Quote currency')}<input required pattern="[A-Za-z]{3}" maxLength={3} placeholder="EUR" value={f.quote} onChange={(e) => setF({ ...f, quote: e.target.value })} /></label>
        <label>{t('Taux', 'Rate')}<input required type="number" step="any" min="0" value={f.rate} onChange={(e) => setF({ ...f, rate: e.target.value })} /></label>
        <button type="submit">{t('Enregistrer', 'Save')}</button>
      </form>
    </Shell>
  );
}
