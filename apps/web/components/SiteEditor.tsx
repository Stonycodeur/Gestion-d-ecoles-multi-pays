'use client';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, API_BASE, authHeadersRaw } from '../lib/api';
import { pub } from '../lib/public';
import { useLang } from '../lib/useLang';
import { useNavigation } from '../lib/navigation';

/** Where a block may be placed on the public site (page and corner). Shared with the public renderer. */
export const BLOCK_PAGES: [string, string, string][] = [['presentation', 'Accueil / Présentation', 'Home / About'], ['programs', 'Programmes', 'Programmes'], ['results', 'Résultats', 'Results'], ['news', 'Actualités', 'News'], ['contact', 'Contact', 'Contact'], ['tour', 'Visite virtuelle', 'Virtual tour']];
export const BLOCK_SLOTS: [string, string, string][] = [['top', 'En haut de la page', 'Top of the page'], ['bottom', 'En bas de la page', 'Bottom of the page'], ['left', 'Colonne de gauche', 'Left column'], ['right', 'Colonne de droite', 'Right column']];
export const BLOCK_STYLES: [string, string, string][] = [['card', 'Carte', 'Card'], ['highlight', 'Mise en avant (couleur)', 'Highlight (colour)'], ['quote', 'Citation', 'Quote']];

type Tab = 'hero' | 'about' | 'programs' | 'pages' | 'contact' | 'tour' | 'blocks' | 'prefs';
const TAB_KEYS: Record<Tab, string[]> = { hero: ['hero'], about: ['history', 'values', 'facilities', 'faculty'], programs: ['programs'], pages: ['levels', 'results', 'news', 'enrol'], contact: ['contact_info'], tour: ['tour360', 'tour'], blocks: ['blocks'], prefs: ['prefs'] };
const PAGE_INTROS: [string, string, string, string, string][] = [['levels', 'Niveaux', 'Levels', '/school/classes', 'Gérer les classes et niveaux →'], ['results', 'Résultats', 'Results', '/school/settings', ''], ['news', 'Actualités', 'News', '/news', 'Publier une actualité →'], ['enrol', 'Inscription', 'Enrolment', '/visitor', '']];
const TEXT_FIELDS: [string, string, string, string][] = [
  ['history', 'Histoire de l’établissement', 'History of the school', 'Racontez comment l’établissement est né et ses grandes étapes.'],
  ['values', 'Valeurs et projet pédagogique', 'Values and teaching project', 'Les valeurs, la méthode et l’ambition de l’établissement.'],
  ['facilities', 'Infrastructures et équipements', 'Facilities', 'Salles, laboratoires, bibliothèque, cantine, terrains de sport…'],
  ['faculty', 'Équipe pédagogique', 'Teaching team', 'Présentez la direction et les enseignants.'],
];

/** Shrinks a chosen picture in the browser so it can be stored with the page (the school needs no image hosting). */
async function shrink(file: File, maxWidth: number, maxBytes: number): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('image')); i.src = url; });
    let w = Math.min(maxWidth, img.width); let q = 0.82;
    for (let n = 0; n < 8; n++) {
      const c = document.createElement('canvas'); c.width = w; c.height = Math.round((img.height * w) / img.width);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      const d = c.toDataURL('image/jpeg', q);
      if (d.length * 0.75 <= maxBytes) return d;
      q = Math.max(0.5, q - 0.1); w = Math.round(w * 0.85);
    }
    throw new Error('too big');
  } finally { URL.revokeObjectURL(url); }
}

/** Sends a picture or video from this device to the school's storage (any size the server allows) and reports progress. */
function MediaUpload({ accept, label, file, onDone }: { accept: string; label: string; file: string; onDone: (f: string, name: string) => void }) {
  const { t } = useLang(); const [pct, setPct] = useState<number | null>(null); const [err, setErr] = useState(''); const ref = useRef<HTMLInputElement>(null);
  const send = (f?: File) => {
    if (!f) return; setErr(''); setPct(0);
    const x = new XMLHttpRequest(); x.open('POST', `${API_BASE}/visitor/site/media`);
    const h = authHeadersRaw(); for (const [k, v] of Object.entries(h)) x.setRequestHeader(k, v);
    x.setRequestHeader('content-type', f.type || 'application/octet-stream');
    x.upload.onprogress = (ev) => { if (ev.lengthComputable) setPct(Math.round((ev.loaded / ev.total) * 100)); };
    x.onload = () => { setPct(null); if (ref.current) ref.current.value = ''; let d: any; try { d = JSON.parse(x.responseText); } catch { /* not JSON */ }
      if (x.status >= 200 && x.status < 300 && d?.file) onDone(d.file, f.name);
      else setErr(x.status === 413 ? t('Fichier trop lourd pour ce serveur (limite réglable par l’hébergeur : SITE_MEDIA_MAX).', 'File too large for this server (the host can raise SITE_MEDIA_MAX).') : `${t('Envoi refusé', 'Upload refused')} : ${d?.message ?? x.status}`); };
    x.onerror = () => { setPct(null); setErr(t('Envoi impossible : vérifiez la connexion.', 'Upload failed: check the connection.')); };
    x.send(f);
  };
  return (
    <div className="img-field"><span className="lbl">{label}</span>
      {file && <p className="hint">✔ {t('Fichier envoyé', 'File uploaded')}</p>}
      <div className="toolbar"><label className="btn-sec file-btn">{file ? t('Remplacer le fichier', 'Replace the file') : t('Choisir un fichier sur l’appareil', 'Choose a file from this device')}<input ref={ref} type="file" accept={accept} onChange={(e) => send(e.target.files?.[0])} style={{ display: 'none' }} /></label>
        {file && <button type="button" className="btn-sec" onClick={() => onDone('', '')}>{t('Retirer', 'Remove')}</button>}</div>
      {pct !== null && <progress max={100} value={pct} aria-label={t('Envoi en cours', 'Uploading')}>{pct}%</progress>}
      {err && <p role="alert" className="field-err">{err}</p>}
    </div>);
}
function ImageField({ label, value, onChange, maxBytes }: { label: string; value: string; onChange: (v: string) => void; maxBytes: number }) {
  const { t } = useLang(); const [err, setErr] = useState(''); const ref = useRef<HTMLInputElement>(null);
  const pick = async (f?: File) => { if (!f) return; setErr(''); try { onChange(await shrink(f, 1400, maxBytes)); } catch { setErr(t('Image trop lourde ou illisible : choisissez une photo plus légère.', 'Image too large or unreadable: pick a lighter photo.')); } if (ref.current) ref.current.value = ''; };
  return (
    <div className="img-field"><span className="lbl">{label}</span>
      {value ? <img src={value} alt="" className="img-thumb" /> : <div className="img-thumb empty" aria-hidden="true">🖼</div>}
      <div className="toolbar">
        <label className="btn-sec file-btn">{t('Choisir une photo', 'Choose a photo')}<input ref={ref} type="file" accept="image/*" onChange={(e) => void pick(e.target.files?.[0])} style={{ display: 'none' }} /></label>
        {value && <button type="button" className="btn-sec" onClick={() => onChange('')}>{t('Retirer', 'Remove')}</button>}
      </div>
      {err && <p role="alert" className="field-err">{err}</p>}
    </div>
  );
}

export default function SiteEditor() {
  const { t, fr } = useLang(); const { nav } = useNavigation(); const slug = nav.school?.slug ?? '';
  const [tab, setTab] = useState<Tab>('hero'); const [c, setC] = useState<Record<string, any>>({}); const [msg, setMsg] = useState(''); const [saving, setSaving] = useState(false);
  const [lang, setLang] = useState<'fr' | 'en' | 'ar'>('fr'); const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false); const [exampleKeys, setExampleKeys] = useState<string[]>([]); const [pv, setPv] = useState({ page: '', width: 'desktop', stamp: 0 }); const [showPv, setShowPv] = useState(true);
  const tRef = useRef(t); tRef.current = t;   // `t` changes on every render: the loader must not depend on it
  const load = useCallback(async () => { if (!slug) return; const r = await pub(slug, '/site'); if (r.ok) { setC(r.data?.content ?? {}); setExampleKeys(r.data?.example_keys ?? []); } else setMsg(tRef.current('Le site public de cette école n’est pas ouvert (module « espace visiteur » désactivé).', 'This school’s public site is not open (visitor space module is off).')); setLoaded(true); }, [slug]);
  useEffect(() => { void load(); }, [load]);
  const set = (key: string, patch: Record<string, unknown>) => setC((o) => ({ ...o, [key]: { ...(o[key] ?? {}), ...patch } }));
  const save = async (keys: string[]) => {
    setSaving(true); setMsg('');
    for (const k of keys) {
      const r = await api(`/visitor/site/${k}`, { method: 'PUT', body: { value: c[k] ?? {} }, online: true });
      if (!r.ok) { setMsg(`${t('Enregistrement refusé', 'Save refused')} (${k}) : ${r.error}`); setSaving(false); return; }
    }
    setExampleKeys((o) => o.filter((x) => !keys.includes(x)));
    setSaving(false); setMsg(t('Enregistré. L’aperçu est à jour.', 'Saved. The preview is up to date.')); setPv((p) => ({ ...p, stamp: p.stamp + 1 }));
  };
  const K = (k: string) => (lang === 'fr' ? k : `${k}_${lang}`);        // the French text is the base; translations live in key_en / key_ar
  const rtl = lang === 'ar' ? 'rtl' : 'ltr';
  const val = (obj: string, k: string) => String(c[obj]?.[K(k)] ?? '');
  const setVal = (obj: string, k: string, v: string) => set(obj, { [K(k)]: v });
  const fill = async () => {
    const r = await api<any>('/visitor/site/sample');
    if (!r.ok || !r.data) { setMsg(`${t('Exemple indisponible', 'Example unavailable')} : ${r.error}`); return; }
    setC((o) => ({ ...r.data, hero: { ...r.data.hero, image: o.hero?.image ?? '' }, tour360: o.tour360?.scenes?.length ? o.tour360 : r.data.tour360 }));
    setMsg(t('Exemple complet inséré (FR, EN, AR) : relisez, adaptez, puis enregistrez chaque onglet.', 'Full example inserted (FR, EN, AR): review, adapt, then save each tab.'));
  };
  /** Machine translation of the French texts of a tab into the language being edited (needs the AI assistant module; simulated mode marks its output). */
  const translate = async (items: [string, string][]) => {
    if (lang === 'fr') return; setBusy(true); setMsg('');
    for (const [obj, k] of items) {
      const src = String(c[obj]?.[k] ?? ''); if (!src.trim()) continue;
      const r = await api<any>('/ai/assist', { method: 'POST', body: { kind: 'translate', lang: 'fr', target: lang, text: src }, online: true });
      if (!r.ok) { setMsg(`${t('Traduction impossible', 'Translation failed')} : ${r.error} (${t('module « assistant pédagogique » requis', '“AI assistant” module required')})`); setBusy(false); return; }
      const out = String(r.data?.output?.text ?? ''); set(obj, { [`${k}_${lang}`]: out });
      if (r.data?.simulated) setMsg(t('Mode simulé : la traduction n’est pas réelle tant qu’aucun modèle n’est branché. Relisez-la.', 'Simulated mode: the translation is not real until a model is connected. Please review it.'));
    }
    setBusy(false);
  };
  const LangBar = ({ items }: { items: [string, string][] }) => (
    <div className="lang-bar" role="group" aria-label={t('Langue du texte modifié', 'Language of the text being edited')}>
      {(['fr', 'en', 'ar'] as const).map((x) => <button key={x} type="button" aria-pressed={lang === x} className={lang === x ? 'on' : ''} onClick={() => setLang(x)}>{x === 'fr' ? 'Français' : x === 'en' ? 'English' : 'العربية'}</button>)}
      {lang !== 'fr' && <button type="button" className="btn-sec" disabled={busy} onClick={() => void translate(items)}>{busy ? t('Traduction…', 'Translating…') : t('✨ Traduire depuis le français', '✨ Translate from French')}</button>}
      <span className="hint">{lang === 'fr' ? t('Texte de base, affiché si une traduction manque.', 'Base text, shown when a translation is missing.') : t('Laissé vide, le visiteur voit le texte français.', 'Left empty, visitors see the French text.')}</span>
    </div>);
  const blocks: any[] = useMemo(() => (Array.isArray(c.blocks?.items) ? c.blocks.items : []), [c.blocks]);
  const setBlocks = (items: any[]) => setC((o) => ({ ...o, blocks: { items } }));
  const scenes: any[] = useMemo(() => (Array.isArray(c.tour360?.scenes) ? c.tour360.scenes : []), [c.tour360]);
  const setScenes = (s: any[]) => setC((o) => ({ ...o, tour360: { ...(o.tour360 ?? {}), scenes: s } }));
  const L = (a: [string, string, string]) => (fr ? a[1] : a[2]);
  const tabs: [Tab, string, string][] = [['hero', 'Bannière d’accueil', 'Home banner'], ['about', 'Présentation', 'About'], ['programs', 'Programmes', 'Programmes'], ['pages', 'Niveaux, actualités, inscription', 'Levels, news, enrolment'], ['contact', 'Contact et carte', 'Contact and map'], ['tour', 'Visite virtuelle 360°', '360° virtual tour'], ['blocks', 'Blocs personnalisés', 'Custom blocks'], ['prefs', 'Préférences du site', 'Site preferences']];
  const lat = Number(c.contact_info?.lat), lng = Number(c.contact_info?.lng); const hasPos = Number.isFinite(lat) && Number.isFinite(lng) && c.contact_info?.lat !== '' && c.contact_info?.lat != null && c.contact_info?.lng !== '' && c.contact_info?.lng != null;
  const here = () => { if (!navigator.geolocation) { setMsg(t('La géolocalisation n’est pas disponible sur cet appareil.', 'Geolocation is not available on this device.')); return; } navigator.geolocation.getCurrentPosition((p) => { set('contact_info', { lat: Number(p.coords.latitude.toFixed(6)), lng: Number(p.coords.longitude.toFixed(6)) }); setMsg(t('Position relevée : vérifiez le repère sur la carte, puis enregistrez.', 'Position found: check the marker on the map, then save.')); }, () => setMsg(t('Position refusée ou indisponible : saisissez la latitude et la longitude à la main.', 'Position denied or unavailable: type the latitude and longitude by hand.')), { enableHighAccuracy: true, timeout: 10000 }); };
  const pvUrl = `/ecole/${slug}${pv.page ? `/${pv.page}` : ''}`;

  if (!slug) return <p className="hint">{t('Choisissez d’abord une école (menu en haut) pour modifier son site public.', 'First choose a school (menu at the top) to edit its public site.')}</p>;
  return (
    <section aria-labelledby="se-h" className="site-editor">
      <h2 id="se-h">{t('Site public de l’établissement', 'Public site of the school')}</h2>
      <p className="hint">{t('Écrivez ici exactement ce qui doit s’afficher sur le site public. Rien à coder : chaque zone correspond à une partie du site.', 'Write here exactly what should appear on the public site. No code: every area matches a part of the site.')}</p>
      <div className="toolbar">
        <a className="btn-link primary" href={`/ecole/${slug}`} target="_blank" rel="noopener noreferrer">{t('Ouvrir le site public ↗', 'Open the public site ↗')}</a>
        <button type="button" className="btn-sec" onClick={() => void fill()}>{t('✨ Remplir avec un exemple complet', '✨ Fill with a full example')}</button>
        <button type="button" className="btn-sec" aria-pressed={showPv} onClick={() => setShowPv(!showPv)}>{showPv ? t('Masquer l’aperçu', 'Hide preview') : t('Afficher l’aperçu', 'Show preview')}</button>
      </div>
      <div role="tablist" aria-label={t('Parties du site', 'Parts of the site')} className="tabs">
        {tabs.map(([k, a, b]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => { setTab(k); setMsg(''); setPv((p) => ({ ...p, page: k === 'programs' ? 'programs' : k === 'contact' ? 'contact' : k === 'tour' ? 'tour' : '' })); }}>{fr ? a : b}</button>)}
      </div>
      <div className={`editor-grid${showPv ? ' with-preview' : ''}`}>
        <div role="tabpanel" className="editor-pane">
          {!loaded && <p aria-busy="true">{t('Chargement…', 'Loading…')}</p>}
          {TAB_KEYS[tab].some((k) => exampleKeys.includes(k)) && <p className="example-note">{t('✨ Cette partie affiche pour l’instant un texte d’exemple sur le site public. Modifiez-le à votre convenance puis enregistrez pour le faire vôtre.', '✨ This part currently shows an example text on the public site. Edit it as you like, then save to make it yours.')}</p>}
          {tab === 'hero' && <>
            <p className="hint">{t('Le grand bandeau en haut de la page d’accueil.', 'The large banner at the top of the home page.')}</p>
            <LangBar items={[['hero', 'title'], ['hero', 'subtitle'], ['hero', 'cta']]} />
            <label>{t('Titre principal', 'Main title')}<input dir={rtl} maxLength={160} value={val('hero', 'title')} onChange={(e) => setVal('hero', 'title', e.target.value)} placeholder={t('Par défaut : le nom de l’établissement', 'Default: the school name')} /></label>
            <label>{t('Phrase d’accroche', 'Tagline')}<textarea dir={rtl} maxLength={300} rows={3} value={val('hero', 'subtitle')} onChange={(e) => setVal('hero', 'subtitle', e.target.value)} /></label>
            <label>{t('Texte du bouton d’inscription', 'Enrolment button text')}<input dir={rtl} maxLength={40} value={val('hero', 'cta')} onChange={(e) => setVal('hero', 'cta', e.target.value)} placeholder={t('S’inscrire', 'Enrol')} /></label>
            <ImageField label={t('Photo de fond (bandeau)', 'Background photo (banner)')} value={c.hero?.image ?? ''} onChange={(v) => set('hero', { image: v })} maxBytes={220_000} />
            <button type="button" disabled={saving} onClick={() => void save(['hero'])}>{t('Enregistrer la bannière', 'Save the banner')}</button>
          </>}
          {tab === 'about' && <>
            <p className="hint">{t('Ces textes apparaissent sur la page « Présentation », chacun dans sa propre section.', 'These texts appear on the “About” page, each in its own section.')}</p>
            <LangBar items={TEXT_FIELDS.map((x) => [x[0], 'text'] as [string, string])} />
            {TEXT_FIELDS.map(([k, a, b, h]) => <label key={k}>{fr ? a : b}<textarea dir={rtl} rows={5} maxLength={6000} value={val(k, 'text')} onChange={(e) => setVal(k, 'text', e.target.value)} placeholder={h} /></label>)}
            <button type="button" disabled={saving} onClick={() => void save(TEXT_FIELDS.map((x) => x[0]))}>{t('Enregistrer la présentation', 'Save the about page')}</button>
          </>}
          {tab === 'programs' && <>
            <p className="hint">{t('Écrivez ici le texte d’introduction. La liste des formations (titre, durée, frais, places, rentrée) se gère dans le menu « Formations » et s’affiche automatiquement dessous.', 'Write the introduction here. The list of programmes (title, duration, fees, seats, start date) is managed in the “Programmes” menu and shows below automatically.')}</p>
            <LangBar items={[['programs', 'text']]} />
            <label>{t('Texte d’introduction des programmes', 'Programmes introduction')}<textarea dir={rtl} rows={7} maxLength={6000} value={val('programs', 'text')} onChange={(e) => setVal('programs', 'text', e.target.value)} /></label>
            <div className="toolbar"><button type="button" disabled={saving} onClick={() => void save(['programs'])}>{t('Enregistrer', 'Save')}</button><Link className="btn-link" href="/formations">{t('Gérer les formations →', 'Manage programmes →')}</Link></div>
          </>}
          {tab === 'pages' && <>
            <p className="hint">{t('Le texte d’introduction de chaque page publique. Les listes (niveaux, actualités) viennent des données de l’école et se gèrent depuis leurs propres menus.', 'The introduction text of each public page. The lists (levels, news) come from the school’s data and are managed from their own menus.')}</p>
            <LangBar items={[['levels', 'text'], ['results', 'text'], ['news', 'text'], ['enrol', 'text'], ['enrol', 'steps']]} />
            {PAGE_INTROS.map(([k, a, b, href, label]) => (
              <label key={k}>{fr ? a : b}<textarea dir={rtl} rows={3} maxLength={1500} value={val(k, 'text')} onChange={(e) => setVal(k, 'text', e.target.value)} />
                {href && label && <Link className="btn-link" href={href}>{label}</Link>}</label>))}
            <label>{t('Étapes d’inscription (une par ligne)', 'Enrolment steps (one per line)')}<textarea dir={rtl} rows={5} maxLength={1500} value={val('enrol', 'steps')} onChange={(e) => setVal('enrol', 'steps', e.target.value)} /></label>
            <button type="button" disabled={saving} onClick={() => void save(['levels', 'results', 'news', 'enrol'])}>{t('Enregistrer ces pages', 'Save these pages')}</button>
          </>}
          {tab === 'contact' && <>
            <p className="hint">{t('Ces informations apparaissent sur la page « Contact », avec la carte de localisation de l’établissement.', 'This information appears on the “Contact” page, with the school’s location map.')}</p>
            <LangBar items={[['contact_info', 'text'], ['contact_info', 'address'], ['contact_info', 'hours']]} />
            <label>{t('Texte d’accueil', 'Welcome text')}<textarea dir={rtl} rows={3} maxLength={1500} value={val('contact_info', 'text')} onChange={(e) => setVal('contact_info', 'text', e.target.value)} /></label>
            <div className="form-grid">
              <label>{t('Adresse', 'Address')}<input dir={rtl} maxLength={200} value={val('contact_info', 'address')} onChange={(e) => setVal('contact_info', 'address', e.target.value)} /></label>
              <label>{t('Téléphone', 'Phone')}<input type="tel" maxLength={40} value={c.contact_info?.phone ?? ''} onChange={(e) => set('contact_info', { phone: e.target.value })} /></label>
              <label>{t('E-mail public', 'Public email')}<input type="email" maxLength={120} value={c.contact_info?.email ?? ''} onChange={(e) => set('contact_info', { email: e.target.value })} /></label>
              <label>{t('Horaires d’ouverture', 'Opening hours')}<input dir={rtl} maxLength={200} value={val('contact_info', 'hours')} onChange={(e) => setVal('contact_info', 'hours', e.target.value)} placeholder={t('Lun–Ven 7h30–16h30', 'Mon–Fri 7:30–16:30')} /></label>
            </div>
            <fieldset><legend>{t('Localisation de l’établissement', 'School location')}</legend>
              <div className="form-grid">
                <label>{t('Latitude', 'Latitude')}<input inputMode="decimal" value={c.contact_info?.lat ?? ''} onChange={(e) => set('contact_info', { lat: e.target.value })} placeholder="0.4162" /></label>
                <label>{t('Longitude', 'Longitude')}<input inputMode="decimal" value={c.contact_info?.lng ?? ''} onChange={(e) => set('contact_info', { lng: e.target.value })} placeholder="9.4673" /></label>
              </div>
              <div className="toolbar">
                <button type="button" className="btn-sec" onClick={here}>{t('📍 Utiliser ma position actuelle', '📍 Use my current position')}</button>
                {(c.contact_info?.address ?? '') && <a className="btn-link" target="_blank" rel="noopener noreferrer" href={`https://www.openstreetmap.org/search?query=${encodeURIComponent(c.contact_info.address)}`}>{t('Chercher l’adresse sur la carte ↗', 'Look up the address on the map ↗')}</a>}
              </div>
              <p className="hint">{t('Astuce : sur openstreetmap.org, faites un clic droit sur l’établissement puis « Afficher l’adresse » pour lire ses coordonnées.', 'Tip: on openstreetmap.org, right-click the school then “Show address” to read its coordinates.')}</p>
              {hasPos && <iframe title={t('Carte de l’établissement', 'School map')} className="map-frame" loading="lazy" src={`https://www.openstreetmap.org/export/embed.html?bbox=${lng - 0.006}%2C${lat - 0.004}%2C${lng + 0.006}%2C${lat + 0.004}&layer=mapnik&marker=${lat}%2C${lng}`} />}
            </fieldset>
            <button type="button" disabled={saving} onClick={() => void save(['contact_info'])}>{t('Enregistrer le contact', 'Save contact')}</button>
          </>}
          {tab === 'prefs' && <>
            <p className="hint">{t('Personnalisez l’apparence du site public de cet établissement : couleur, police, coins, mode jour/nuit par défaut. Chaque visiteur peut aussi basculer lui-même entre jour et nuit.', 'Customise how this school’s public site looks: colour, font, corners, default day/night mode. Each visitor can also switch between day and night.')}</p>
            <label>{t('Couleur principale', 'Main colour')}<input type="color" value={/^#[0-9a-f]{6}$/i.test(c.prefs?.accent ?? '') ? c.prefs.accent : '#1d4ed8'} onChange={(e) => set('prefs', { accent: e.target.value })} /></label>
            <label>{t('Mode par défaut', 'Default mode')}<select value={c.prefs?.theme ?? 'auto'} onChange={(e) => set('prefs', { theme: e.target.value })}><option value="auto">{t('Automatique (appareil du visiteur)', 'Automatic (visitor’s device)')}</option><option value="light">{t('Jour', 'Day')}</option><option value="dark">{t('Nuit', 'Night')}</option></select></label>
            <label>{t('Police', 'Font')}<select value={c.prefs?.font ?? 'sans'} onChange={(e) => set('prefs', { font: e.target.value })}><option value="sans">{t('Moderne (sans empattement)', 'Modern (sans-serif)')}</option><option value="serif">{t('Classique (avec empattement)', 'Classic (serif)')}</option><option value="rounded">{t('Arrondie, conviviale', 'Rounded, friendly')}</option></select></label>
            <label>{t('Forme des coins', 'Corner shape')}<select value={c.prefs?.radius ?? 'normal'} onChange={(e) => set('prefs', { radius: e.target.value })}><option value="sharp">{t('Droits', 'Sharp')}</option><option value="normal">{t('Normaux', 'Normal')}</option><option value="round">{t('Très arrondis', 'Very round')}</option></select></label>
            <label className="check"><input type="checkbox" checked={c.prefs?.show_toggle !== false} onChange={(e) => set('prefs', { show_toggle: e.target.checked })} /> {t('Afficher le bouton jour/nuit aux visiteurs', 'Show the day/night button to visitors')}</label>
            <div className="toolbar"><button type="button" className="btn-sec" onClick={() => set('prefs', { accent: '', theme: 'auto', font: 'sans', radius: 'normal', show_toggle: true })}>{t('Rétablir les valeurs par défaut', 'Restore defaults')}</button>
              <button type="button" disabled={saving} onClick={() => void save(['prefs'])}>{t('Enregistrer les préférences', 'Save preferences')}</button></div>
          </>}
          {tab === 'tour' && <>
            <LangBar items={[['tour', 'text']]} />
            <label>{t('Texte d’introduction de la visite', 'Tour introduction')}<textarea dir={rtl} rows={2} maxLength={1500} value={val('tour', 'text')} onChange={(e) => setVal('tour', 'text', e.target.value)} /></label>
            <p className="hint">{t('Ajoutez un lieu par étape de la visite (cour, salle de classe, bibliothèque…). Pour chaque lieu, choisissez : une photo ou une vidéo (envoyée depuis votre appareil, ou lien https) ou un lien vers une visite 360° existante. Les contenus 360° sont reconnus automatiquement et affichés en sphère.', 'Add one place per step of the tour (yard, classroom, library…). For each place choose: a photo or video (uploaded from your device, or an https link) or a link to an existing 360° tour. 360° content is detected automatically and shown on a sphere.')}</p>
            {scenes.map((s, i) => { const up = (patch: Record<string, unknown>) => setScenes(scenes.map((x, j) => (j === i ? { ...x, ...patch, id: x.id || `s${i + 1}` } : x))); const kind = s.kind ?? 'image'; return (
              <fieldset key={i} className="row-card"><legend>{t('Lieu', 'Place')} {i + 1}</legend>
                <label>{t('Nom du lieu', 'Place name')}<input dir={rtl} maxLength={80} value={String(s[K('title')] ?? '')} onChange={(e) => up({ [K('title')]: e.target.value })} /></label>
                <label>{t('Type de contenu', 'Content type')}<select value={kind} onChange={(e) => up({ kind: e.target.value })}>
                  <option value="image">{t('Photo ou image', 'Photo or picture')}</option><option value="video">{t('Vidéo', 'Video')}</option><option value="link">{t('Lien vers une visite 360°', 'Link to a 360° tour')}</option></select></label>
                {(kind === 'image' || kind === 'video') && <MediaUpload accept={kind === 'image' ? 'image/*' : 'video/*'} label={kind === 'image' ? t('Photo ou image (depuis votre appareil)', 'Photo or picture (from your device)') : t('Vidéo (depuis votre appareil, tout format lisible par le navigateur)', 'Video (from your device, any format the browser can play)')} file={s.file ?? ''} onDone={(f) => up({ file: f })} />}
                {kind === 'image' && <label>{t('… ou lien https de l’image', '… or https link of the picture')}<input type="url" maxLength={500} value={String(s.image_url ?? '').startsWith('data:') ? '' : (s.image_url ?? '')} onChange={(e) => up({ image_url: e.target.value })} placeholder="https://…" /></label>}
                {kind === 'video' && <label>{t('… ou lien https de la vidéo (YouTube, Vimeo, fichier .mp4…)', '… or https link of the video (YouTube, Vimeo, .mp4 file…)')}<input type="url" maxLength={500} value={s.video_url ?? ''} onChange={(e) => up({ video_url: e.target.value })} placeholder="https://www.youtube.com/watch?v=…" /></label>}
                {kind === 'link' && <label>{t('Lien https de la visite 360° ou de la page à afficher', 'https link of the 360° tour or page to show')}<input type="url" maxLength={500} value={s.link_url ?? ''} onChange={(e) => up({ link_url: e.target.value })} placeholder="https://…" /></label>}
                {kind !== 'link' && <label>{t('Affichage 360°', '360° display')}<select value={s.projection ?? 'auto'} onChange={(e) => up({ projection: e.target.value })}><option value="auto">{t('Automatique (360° détecté d’après les proportions 2:1)', 'Automatic (360° detected from the 2:1 proportions)')}</option><option value="360">{t('Toujours en 360° (sphère)', 'Always 360° (sphere)')}</option><option value="flat">{t('Image ou vidéo normale', 'Normal picture or video')}</option></select></label>}
                <button type="button" className="btn-sec" onClick={() => setScenes(scenes.filter((_, j) => j !== i))}>{t('Retirer ce lieu', 'Remove this place')}</button>
              </fieldset>); })}
            <div className="toolbar"><button type="button" className="btn-sec" onClick={() => setScenes([...scenes, { id: `s${scenes.length + 1}`, title: '', kind: 'image', image_url: '' }])}>{t('+ Ajouter un lieu', '+ Add a place')}</button>
              <button type="button" disabled={saving} onClick={() => void save(['tour360', 'tour'])}>{t('Enregistrer la visite', 'Save the tour')}</button></div>
          </>}
          {tab === 'blocks' && <>
            <p className="hint">{t('Ajoutez autant de blocs que vous voulez et choisissez pour chacun la page et l’emplacement : en haut, en bas, ou dans la colonne de gauche ou de droite.', 'Add as many blocks as you like and choose for each the page and place: top, bottom, or the left or right column.')}</p>
            <LangBar items={[]} />
            {lang !== 'fr' && blocks.length > 0 && <button type="button" className="btn-sec" disabled={busy} onClick={async () => { setBusy(true); const out = [...blocks]; for (const [i, b] of out.entries()) for (const k of ['title', 'text']) { if (!String(b[k] ?? '').trim()) continue; const r = await api<any>('/ai/assist', { method: 'POST', body: { kind: 'translate', lang: 'fr', target: lang, text: b[k] }, online: true }); if (!r.ok) { setMsg(`${t('Traduction impossible', 'Translation failed')} : ${r.error}`); setBusy(false); return; } out[i] = { ...out[i], [`${k}_${lang}`]: String(r.data?.output?.text ?? '') }; } setBlocks(out); setBusy(false); }}>{busy ? t('Traduction…', 'Translating…') : t('✨ Traduire tous les blocs depuis le français', '✨ Translate all blocks from French')}</button>}
            {blocks.map((b, i) => {
              const up = (p: Record<string, unknown>) => setBlocks(blocks.map((x, j) => (j === i ? { ...x, ...p } : x)));
              return (
                <fieldset key={i} className="row-card"><legend>{t('Bloc', 'Block')} {i + 1}{b.title ? ` — ${b.title}` : ''}</legend>
                  <label>{t('Titre', 'Title')}<input dir={rtl} maxLength={120} value={String(b[K('title')] ?? '')} onChange={(e) => up({ [K('title')]: e.target.value })} /></label>
                  <label>{t('Texte', 'Text')}<textarea dir={rtl} rows={4} maxLength={3000} value={String(b[K('text')] ?? '')} onChange={(e) => up({ [K('text')]: e.target.value })} /></label>
                  <div className="form-grid">
                    <label>{t('Page d’affichage', 'Page')}<select value={b.page ?? 'presentation'} onChange={(e) => up({ page: e.target.value })}>{BLOCK_PAGES.map((x) => <option key={x[0]} value={x[0]}>{L(x)}</option>)}</select></label>
                    <label>{t('Emplacement', 'Place')}<select value={b.slot ?? 'top'} onChange={(e) => up({ slot: e.target.value })}>{BLOCK_SLOTS.map((x) => <option key={x[0]} value={x[0]}>{L(x)}</option>)}</select></label>
                    <label>{t('Style', 'Style')}<select value={b.style ?? 'card'} onChange={(e) => up({ style: e.target.value })}>{BLOCK_STYLES.map((x) => <option key={x[0]} value={x[0]}>{L(x)}</option>)}</select></label>
                  </div>
                  <ImageField label={t('Image (facultative)', 'Image (optional)')} value={b.image ?? ''} onChange={(v) => up({ image: v })} maxBytes={90_000} />
                  <div className="toolbar">
                    <button type="button" className="btn-sec" disabled={i === 0} onClick={() => { const a = [...blocks]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; setBlocks(a); }}>↑</button>
                    <button type="button" className="btn-sec" disabled={i === blocks.length - 1} onClick={() => { const a = [...blocks]; [a[i + 1], a[i]] = [a[i], a[i + 1]]; setBlocks(a); }}>↓</button>
                    <button type="button" className="btn-sec" onClick={() => setBlocks(blocks.filter((_, j) => j !== i))}>{t('Supprimer ce bloc', 'Delete this block')}</button>
                  </div>
                </fieldset>);
            })}
            <div className="toolbar"><button type="button" className="btn-sec" disabled={blocks.length >= 30} onClick={() => setBlocks([...blocks, { title: '', text: '', page: 'presentation', slot: 'top', style: 'card' }])}>{t('+ Ajouter un bloc', '+ Add a block')}</button>
              <button type="button" disabled={saving || blocks.some((b) => !String(b.title ?? '').trim())} onClick={() => void save(['blocks'])}>{t('Enregistrer les blocs', 'Save the blocks')}</button></div>
            {blocks.some((b) => !String(b.title ?? '').trim()) && <p className="hint">{t('Chaque bloc doit avoir un titre pour être enregistré.', 'Every block needs a title before saving.')}</p>}
          </>}
          <p aria-live="polite" className="save-msg">{msg}</p>
        </div>
        {showPv && (
          <aside className="preview-pane" aria-label={t('Aperçu du site public', 'Public site preview')}>
            <div className="toolbar">
              <label>{t('Page', 'Page')}<select value={pv.page} onChange={(e) => setPv({ ...pv, page: e.target.value })}><option value="">{t('Accueil', 'Home')}</option>{['levels', 'programs', 'results', 'news', 'enrol', 'tour', 'contact'].map((p) => <option key={p} value={p}>{p}</option>)}</select></label>
              <label>{t('Affichage', 'Device')}<select value={pv.width} onChange={(e) => setPv({ ...pv, width: e.target.value })}><option value="desktop">{t('Ordinateur', 'Desktop')}</option><option value="tablet">{t('Tablette', 'Tablet')}</option><option value="phone">{t('Téléphone', 'Phone')}</option></select></label>
              <button type="button" className="btn-sec" onClick={() => setPv({ ...pv, stamp: pv.stamp + 1 })}>{t('Actualiser', 'Refresh')}</button>
            </div>
            <div className={`preview-frame ${pv.width}`}><iframe key={`${pvUrl}-${pv.stamp}`} title={t('Aperçu du site public', 'Public site preview')} src={`${pvUrl}?preview=${pv.stamp}`} /></div>
          </aside>)}
      </div>
    </section>
  );
}
