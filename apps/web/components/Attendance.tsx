'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Shell from './Shell';
import { api } from '../lib/api';
import { msgOf } from '../lib/profile';
import { useLang } from '../lib/useLang';

const today = () => new Date().toISOString().slice(0, 10);

/** Attendance by badge: scan (camera, RFID reader or typed code), live roll, close the roll, print student QR badges. */
export function AttendanceScreen() {
  const { t, fr } = useLang();
  const [classes, setClasses] = useState<any[]>([]); const [cls, setCls] = useState(''); const [roll, setRoll] = useState<any[]>([]);
  const [code, setCode] = useState(''); const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [qr, setQr] = useState<{ name: string; svg: string; code: string } | null>(null);
  const [cam, setCam] = useState(false); const video = useRef<HTMLVideoElement>(null);
  const canCamera = typeof window !== 'undefined' && 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia;

  useEffect(() => { void api('/classes').then((r) => setClasses(Array.isArray(r.data) ? r.data : r.data?.data ?? [])); }, []);
  const load = useCallback(async () => { if (!cls) { setRoll([]); return; } const r = await api<any[]>(`/attendance/roll?class_id=${cls}&date=${today()}`); if (!r.ok) setErr(msgOf(r)); setRoll(r.data ?? []); }, [cls]);
  useEffect(() => { void load(); }, [load]);

  const scan = useCallback(async (value: string) => {
    const c = value.trim(); if (!c) return; setErr(''); setMsg('');
    const r = await api<any>('/attendance/scan', { method: 'POST', online: true, body: { code: c } });
    if (!r.ok) { setErr(msgOf(r)); return; }
    const d = r.data; setMsg(d.duplicate ? t(`${d.student} : déjà pointé`, `${d.student}: already scanned`) : `${d.student} : ${d.status === 'late' ? t(`retard ${d.minutes_late} min`, `late ${d.minutes_late} min`) : t('présent', 'present')}`);
    setCode(''); await load();
  }, [load, t]);

  // Camera scanning where the browser supports it (BarcodeDetector); other browsers use a reader or the typed code.
  useEffect(() => {
    if (!cam) return;
    let stop = false; let stream: MediaStream | null = null; let last = '';
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (video.current) { video.current.srcObject = stream; await video.current.play(); }
        const Det = (window as any).BarcodeDetector; const det = new Det({ formats: ['qr_code'] });
        const tick = async () => {
          if (stop) return;
          try { const found = video.current ? await det.detect(video.current) : []; const v = found[0]?.rawValue as string | undefined; if (v && v !== last) { last = v; await scan(v); setTimeout(() => { last = ''; }, 3000); } } catch { /* frame not ready */ }
          setTimeout(tick, 400);
        };
        void tick();
      } catch { setErr(t('Caméra indisponible ou refusée.', 'Camera unavailable or refused.')); setCam(false); }
    })();
    return () => { stop = true; stream?.getTracks().forEach((x) => x.stop()); };
  }, [cam, scan, t]);

  const close = async () => { setErr(''); const r = await api<any>('/attendance/close', { method: 'POST', online: true, body: { class_id: cls, on_date: today() } }); if (!r.ok) { setErr(msgOf(r)); return; } setMsg(t(`${r.data.absent} absence(s) enregistrée(s)`, `${r.data.absent} absence(s) recorded`)); await load(); };
  const badge = async (s: any) => {
    setErr(''); const b = await api<any>('/attendance/badges', { method: 'POST', online: true, body: { student_id: s.student_id, kind: 'qr' } }); if (!b.ok) { setErr(msgOf(b)); return; }
    const q = await api<any>(`/attendance/badges/${b.data.id}/qr`); if (!q.ok) { setErr(msgOf(q)); return; }
    setQr({ name: `${s.last_name} ${s.first_name}`, svg: q.data.svg, code: b.data.code });
  };
  const label = (r: any) => (r.status == null ? '—' : r.status === 'late' ? t(`Retard ${r.minutes_late} min`, `Late ${r.minutes_late} min`) : t('Présent', 'Present'));

  return (
    <Shell>
      <div className="page-head"><div><h1>{t('Pointage par badge', 'Badge attendance')}</h1><small>{t('Scannez le QR code ou la carte RFID ; les retards créent une absence, la clôture de l’appel marque les absents.', 'Scan the QR code or RFID card; late arrivals create an absence, closing the roll marks the absent students.')}</small></div></div>
      {err && <p role="alert">{err}</p>}{msg && <p role="status">{msg}</p>}
      <div className="form-grid">
        <label>{t('Classe', 'Class')}<select value={cls} onChange={(e) => setCls(e.target.value)}><option value="">—</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <form onSubmit={(e) => { e.preventDefault(); void scan(code); }}>
          <label>{t('Code du badge', 'Badge code')}<input value={code} autoComplete="off" autoFocus onChange={(e) => setCode(e.target.value)} /></label>{' '}
          <button type="submit">{t('Pointer', 'Scan')}</button>{' '}
          {canCamera && <button type="button" className="btn-sec" onClick={() => setCam(!cam)}>{cam ? t('Arrêter la caméra', 'Stop camera') : t('Scanner avec la caméra', 'Scan with camera')}</button>}
        </form>
        <button type="button" disabled={!cls} onClick={close}>{t('Clôturer l’appel', 'Close the roll')}</button>
      </div>
      {cam && <video ref={video} muted playsInline aria-label={t('Aperçu de la caméra', 'Camera preview')} style={{ maxWidth: 320, margin: '12px 0' }} />}
      {cls && <div className="table-wrap"><table><thead><tr><th scope="col">{t('Élève', 'Student')}</th><th scope="col">{t('Arrivée', 'Arrival')}</th><th scope="col">{t('Badge', 'Badge')}</th></tr></thead>
        <tbody>{roll.map((r) => <tr key={r.student_id}><td>{r.last_name} {r.first_name}</td><td>{label(r)}{r.scanned_at ? ` · ${new Date(r.scanned_at).toLocaleTimeString(fr ? 'fr-FR' : 'en-GB', { hour: '2-digit', minute: '2-digit' })}` : ''}</td>
          <td><button type="button" className="btn-sec" onClick={() => badge(r)}>{t('Émettre un badge QR', 'Issue a QR badge')}</button></td></tr>)}</tbody></table></div>}
      {qr && <section className="card" style={{ marginTop: 16 }} aria-label={t('Badge QR', 'QR badge')}><h2>{qr.name}</h2>
        <div style={{ width: 200 }} dangerouslySetInnerHTML={{ __html: qr.svg }} /><p><code>{qr.code}</code></p>
        <button type="button" className="btn-sec" onClick={() => window.print()}>{t('Imprimer', 'Print')}</button> <button type="button" className="btn-sec" onClick={() => setQr(null)}>{t('Fermer', 'Close')}</button></section>}
    </Shell>
  );
}
