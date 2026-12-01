'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { API_BASE } from '../../../../lib/api';

/** Public page opened by the QR code of a diploma: no sign-in, reduced name only. */
export default function VerifyPage() {
  const { school, token } = useParams<{ school: string; token: string }>();
  const [d, setD] = useState<any>(null); const [state, setState] = useState<'loading' | 'ok' | 'unknown' | 'offline'>('loading');
  const fr = typeof navigator === 'undefined' || !navigator.language.startsWith('en');
  useEffect(() => {
    fetch(`${API_BASE}/public/${encodeURIComponent(school)}/diplomas/verify/${encodeURIComponent(token)}`)
      .then(async (r) => { if (r.ok) { setD(await r.json()); setState('ok'); } else setState('unknown'); })
      .catch(() => setState('offline'));
  }, [school, token]);
  return (
    <main style={{ maxWidth: 560, margin: '48px auto', padding: 16 }}>
      <h1>{fr ? 'Vérification d’un document' : 'Document verification'}</h1>
      {state === 'loading' && <p role="status">…</p>}
      {state === 'offline' && <p role="alert">{fr ? 'Vérification impossible sans connexion.' : 'Cannot verify while offline.'}</p>}
      {state === 'unknown' && <p role="alert"><strong>{fr ? 'Document introuvable : il n’a pas été délivré par cet établissement.' : 'Document not found: it was not issued by this school.'}</strong></p>}
      {state === 'ok' && d && <section aria-live="polite">
        <p role="status" style={{ fontWeight: 700, color: d.valid ? '#116611' : '#aa1111' }}>{d.valid ? (fr ? '✔ Document authentique et valide' : '✔ Authentic and valid document') : (fr ? '✘ Document annulé' : '✘ Document cancelled')}</p>
        <dl><dt>{fr ? 'Établissement' : 'School'}</dt><dd>{d.school}</dd><dt>{fr ? 'Titulaire' : 'Holder'}</dt><dd>{d.holder}</dd><dt>{fr ? 'Document' : 'Document'}</dt><dd>{d.title}{d.mention ? ` — ${d.mention}` : ''}</dd>
          <dt>{fr ? 'Délivré le' : 'Issued on'}</dt><dd>{d.issued_on}</dd><dt>{fr ? 'N° de série' : 'Serial no.'}</dt><dd>{d.serial}</dd></dl>
      </section>}
    </main>
  );
}
