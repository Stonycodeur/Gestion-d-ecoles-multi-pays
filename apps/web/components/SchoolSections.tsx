'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import XrViewer from './XrViewer';
import Icon from './Icon';
import { SECTION_AR, SECTION_LABEL, useSchoolSite } from './SchoolFrame';
import { pub } from '../lib/public';
import { useLang } from '../lib/useLang';
import { pickText } from '../lib/site-text';
import { toEmbed } from '../lib/embed';
import { API_BASE } from '../lib/api';
import Video360 from './Video360';

const AR: Record<string, string> = { history: 'تاريخنا', values: 'قيمنا', facilities: 'مرافقنا', faculty: 'طاقمنا التربوي' };
const TEXTS: [string, string, string][] = [['history', 'Histoire', 'History'], ['values', 'Valeurs', 'Values'], ['facilities', 'Infrastructures', 'Facilities'], ['faculty', 'Corps enseignant', 'Faculty']];

/** One page of a school's public site. What it shows depends on the school's level; a page the school has not opened says so plainly. */
export function SectionView({ id, home = false }: { id: string; home?: boolean }) {
  const { school, info } = useSchoolSite(); const { t, fr, l } = useLang();
  const [site, setSite] = useState<any>(null); const [state, setState] = useState<'load' | 'ok' | 'closed'>('load');
  useEffect(() => { if (!info) return; if (!info.site_open) { setState('closed'); return; } void pub(school, '/site').then((r) => { if (r.ok) { setSite(r.data); setState('ok'); } else setState('closed'); }); }, [school, info]);
  if (!info) return null;
  const v = (k: string) => (fr ? info.vocabulary[k]?.fr : info.vocabulary[k]?.en) ?? k;
  if (!info.sections.includes(id)) return <div className="school-block"><div className="empty-state"><Icon name="search" /><h1>{t('Cette page n’existe pas pour cet établissement', 'This page does not exist for this school')}</h1><p><Link className="btn-link" href={`/ecole/${school}`}>{t('Retour à l’accueil de l’école', 'Back to the school home')}</Link></p></div></div>;
  const label = l === 'ar' ? SECTION_AR[id] : fr ? SECTION_LABEL[id]?.fr : SECTION_LABEL[id]?.en;
  const closed = (
    <div className="empty-state"><Icon name="lock" /><p>{t('Cet établissement n’a pas encore ouvert cette page. Vous pouvez le contacter directement ou revenir plus tard.', 'This school has not opened this page yet. You can contact it directly or come back later.')}</p></div>);
  return (
    <>
      {home && (() => {
        const h = site?.content?.hero ?? {};
        return (
        <section className={`school-hero${h.image ? ' has-image' : ''}`} aria-labelledby="sh-h" style={h.image ? { backgroundImage: `linear-gradient(180deg, rgba(8,15,35,.55), rgba(8,15,35,.78)), url("${h.image}")` } : undefined}>
          <p className="eyebrow rise">{fr ? info.type_label?.fr : info.type_label?.en}{info.city ? ` · ${info.city}` : ''}{info.region ? ` · ${info.region}` : ''}</p>
          <h1 id="sh-h" className="rise d1">{pickText(h, 'title', l) || info.name}</h1>
          <p className="lead rise d2">{pickText(h, 'subtitle', l) || t(`Bienvenue sur le site de l’établissement. ${v('students')}, ${v('guardian').toLowerCase()}s et ${v('teachers').toLowerCase()} retrouvent ici l’information et leur espace personnel.`, `Welcome to the school site. ${v('students')}, ${v('guardian').toLowerCase()}s and ${v('teachers').toLowerCase()} find information and their personal space here.`)}</p>
          <div className="land-cta rise d3">
            {info.sections.includes('enrol') && <Link className="btn-link primary" href={`/ecole/${school}/enrol`}>{pickText(h, 'cta', l) || t('S’inscrire', 'Enrol', 'سجّل')}</Link>}
            {info.sections.includes('admissions') && <Link className="btn-link primary" href={`/ecole/${school}/admissions`}>{pickText(h, 'cta', l) || t('Candidater', 'Apply', 'قدّم طلبك')}</Link>}
            <Link className="btn-link ghost" href={`/login?school=${encodeURIComponent(school)}`}>{t('Accéder à mon espace', 'Go to my space', 'الدخول إلى فضائي')}</Link>
          </div>
        </section>); })()}
      {home && <HomeTiles school={school} sections={info.sections} />}
      <div className="school-block">
        {!home && <h1 className="rise">{label}</h1>}
        {state === 'load' && <p>{t('Chargement…', 'Loading…')}</p>}
        {state === 'closed' && id !== 'contact' && closed}
        {(state === 'ok' || (state === 'closed' && id === 'contact')) && (
          <PageLayout site={site} page={id}>
            {state === 'ok' && id === 'presentation' && <Presentation site={site} />}
            {state === 'ok' && id === 'programs' && <Programs school={school} site={site} />}
            {state === 'ok' && id === 'levels' && <Levels school={school} />}
            {state === 'ok' && id === 'results' && <Results school={school} />}
            {state === 'ok' && id === 'news' && <News school={school} />}
            {state === 'ok' && (id === 'enrol' || id === 'admissions') && <Apply school={school} adult={info.type === 'university'} site={site} />}
            {state === 'ok' && id === 'tour' && <Tour school={school} site={site} />}
            {id === 'contact' && <Contact school={school} site={site} open={state === 'ok'} />}
          </PageLayout>)}
      </div>
    </>
  );
}

const TILE: Record<string, { icon: string; fr: string; en: string; ar: string; dfr: string; den: string; dar: string }> = {
  levels: { icon: 'school', fr: 'Niveaux', en: 'Levels', ar: 'المستويات', dfr: 'Les classes accueillies', den: 'The classes we teach', dar: 'الأقسام المتاحة' },
  programs: { icon: 'cap', fr: 'Formations', en: 'Programmes', ar: 'التكوينات', dfr: 'Parcours, durées et frais', den: 'Paths, duration and fees', dar: 'المسارات والمدة والرسوم' },
  results: { icon: 'grades', fr: 'Résultats', en: 'Results', ar: 'النتائج', dfr: 'Taux de réussite aux examens', den: 'Exam success rates', dar: 'نسب النجاح في الامتحانات' },
  news: { icon: 'news', fr: 'Actualités', en: 'News', ar: 'الأخبار', dfr: 'La vie de l’établissement', den: 'School life', dar: 'الحياة المدرسية' },
  enrol: { icon: 'users', fr: 'Inscription', en: 'Enrolment', ar: 'التسجيل', dfr: 'Inscrivez-vous en ligne', den: 'Enrol online', dar: 'سجّل عبر الإنترنت' },
  admissions: { icon: 'users', fr: 'Admissions', en: 'Admissions', ar: 'القبول', dfr: 'Déposez votre candidature', den: 'Send your application', dar: 'قدّم ترشحك' },
  tour: { icon: 'cube', fr: 'Visite virtuelle', en: 'Virtual tour', ar: 'جولة افتراضية', dfr: 'Découvrez nos locaux à 360°', den: 'See our premises in 360°', dar: 'اكتشف مرافقنا بزاوية 360°' },
  contact: { icon: 'pin', fr: 'Contact', en: 'Contact', ar: 'اتصل بنا', dfr: 'Nous trouver et nous écrire', den: 'Find us and write to us', dar: 'موقعنا وكيفية مراسلتنا' },
};
/** Home page: one animated card per open page, so a visitor sees at once what the school offers. */
function HomeTiles({ school, sections }: { school: string; sections: string[] }) {
  const { l } = useLang(); useReveal(sections.length);
  const ids = sections.filter((x) => TILE[x]);
  return (
    <nav className="home-tiles" aria-label="—">
      {ids.map((id, i) => { const x = TILE[id]; return (
        <Link key={id} href={`/ecole/${school}/${id}`} className="home-tile reveal" style={{ transitionDelay: `${i * 70}ms` }}>
          <span className="ht-ico" aria-hidden="true"><Icon name={x.icon} /></span>
          <strong>{l === 'ar' ? x.ar : l === 'fr' ? x.fr : x.en}</strong>
          <small>{l === 'ar' ? x.dar : l === 'fr' ? x.dfr : x.den}</small>
        </Link>); })}
    </nav>
  );
}

/** Fades elements in as they scroll into view (skipped when the visitor prefers reduced motion). */
function useReveal(dep: unknown) {
  useEffect(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>('.reveal:not(.in)'));
    if (!els.length) return;
    if (typeof IntersectionObserver === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { els.forEach((e) => e.classList.add('in')); return; }
    const io = new IntersectionObserver((en) => en.forEach((x) => { if (x.isIntersecting) { x.target.classList.add('in'); io.unobserve(x.target); } }), { threshold: 0.12 });
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [dep]);
}

/** A block written by the school in the admin area, shown on the page and in the corner it chose. */
function BlockList({ items }: { items: any[] }) {
  const { l } = useLang();
  return <>{items.map((b, i) => (
    <article key={i} className={`site-block style-${b.style ?? 'card'} reveal`}>
      {b.image && <img src={b.image} alt="" loading="lazy" />}
      <div><h2>{pickText(b, 'title', l)}</h2>{pickText(b, 'text', l) && <p className="prose">{pickText(b, 'text', l)}</p>}</div>
    </article>))}</>;
}
function PageLayout({ site, page, children }: { site: any; page: string; children: React.ReactNode }) {
  const all: any[] = Array.isArray(site?.content?.blocks?.items) ? site.content.blocks.items : [];
  const at = (slot: string) => all.filter((b) => b.page === page && b.slot === slot);
  const top = at('top'), bottom = at('bottom'), left = at('left'), right = at('right');
  useReveal(site);
  const side = left.length > 0 || right.length > 0;
  const { l } = useLang(); const intro = ['levels', 'results', 'news', 'tour'].includes(page) ? pickText(site?.content?.[page], 'text', l) : '';
  return (
    <>
      {intro && <p className="prose lead-text page-intro reveal">{intro}</p>}
      {top.length > 0 && <div className="blocks blocks-top"><BlockList items={top} /></div>}
      {side ? (
        <div className="page-cols">
          {left.length > 0 && <aside className="blocks blocks-left"><BlockList items={left} /></aside>}
          <div className="page-main">{children}</div>
          {right.length > 0 && <aside className="blocks blocks-right"><BlockList items={right} /></aside>}
        </div>) : children}
      {bottom.length > 0 && <div className="blocks blocks-bottom"><BlockList items={bottom} /></div>}
    </>
  );
}

function Presentation({ site }: { site: any }) {
  const { t, fr, l } = useLang(); const any = TEXTS.some(([k]) => pickText(site?.content?.[k], 'text', l));
  if (!any) return <div className="empty-state"><Icon name="news" /><p>{t('L’établissement n’a pas encore publié sa présentation.', 'The school has not published its presentation yet.')}</p></div>;
  return <>{TEXTS.map(([k, a, b]) => pickText(site.content?.[k], 'text', l) && <section key={k} className="about-sec reveal"><h2>{t(a, b, AR[k])}</h2><p className="prose">{pickText(site.content[k], 'text', l)}</p></section>)}</>;
}
function Programs({ school, site }: { school: string; site: any }) {
  const { t, fr, l } = useLang(); const txt = pickText(site?.content?.programs, 'text', l);
  const [list, setList] = useState<any[]>([]); const [ask, setAsk] = useState<string | null>(null);
  useEffect(() => { void pub<any[]>(school, '/formations').then((r) => setList(r.data ?? [])); }, [school]);
  const money = (f: any) => (f.tuition_minor == null || !f.currency ? '' : new Intl.NumberFormat(fr ? 'fr-FR' : 'en-GB', { style: 'currency', currency: f.currency, maximumFractionDigits: 0 }).format(f.tuition_minor / 100));
  return (
    <>
      {txt && <p className="prose lead-text reveal">{txt}</p>}
      {list.length === 0 && !txt && <div className="empty-state"><Icon name="cap" /><p>{t('Les formations ne sont pas encore publiées.', 'Programmes are not published yet.')}</p></div>}
      {list.length > 0 && <ul className="formations">{list.map((f) => (
        <li key={f.id} className="reveal">
          <h2>{f.title} <small>({f.code})</small></h2>
          <p>{[f.level, f.duration_months ? t(`${f.duration_months} mois`, `${f.duration_months} months`) : '', money(f), f.start_date ? t(`Rentrée le ${f.start_date}`, `Starts ${f.start_date}`) : ''].filter(Boolean).join(' · ')}</p>
          {f.description && <p className="prose">{f.description}</p>}
          <p>{f.seats_left === null ? '' : f.seats_left === 0 ? t('Complet', 'Full') : t(`${f.seats_left} place(s) restante(s)`, `${f.seats_left} seat(s) left`)}</p>
          <p>
            {f.seats_left !== 0 && <Link className="btn-link primary" href={`/ecole/${school}/admissions?formation=${f.id}`}>{t('Candidater', 'Apply')}</Link>}{' '}
            <button type="button" onClick={() => setAsk(ask === f.id ? null : f.id)} aria-expanded={ask === f.id}>{t('Demander des informations', 'Request information')}</button>
          </p>
          {ask === f.id && <InfoRequest school={school} formation={f.id} />}
        </li>))}</ul>}
    </>
  );
}
function InfoRequest({ school, formation }: { school: string; formation: string }) {
  const { t } = useLang(); const [f, setF] = useState<any>({ name: '', email: '', phone: '', message: '', consent: false, website: '' }); const [msg, setMsg] = useState(''); const [ok, setOk] = useState(false);
  const set = (k: string, v: unknown) => setF({ ...f, [k]: v });
  const send = async (e: React.FormEvent) => { e.preventDefault(); setMsg(''); const r = await pub(school, '/info-request', { method: 'POST', body: { ...f, formation_id: formation } }); if (r.ok) setOk(true); else setMsg(`${t('Erreur', 'Error')} : ${r.error}`); };
  if (ok) return <p role="status">{t('Votre demande est envoyée. L’établissement vous répondra.', 'Your request was sent. The school will reply.')}</p>;
  return (
    <form onSubmit={send} className="school-form">
      <input type="text" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: 'absolute', left: -9999 }} value={f.website} onChange={(e) => set('website', e.target.value)} />
      <div className="form-grid">
        <label>{t('Nom', 'Name')}<input required value={f.name} onChange={(e) => set('name', e.target.value)} /></label>
        <label>{t('E-mail', 'Email')}<input type="email" value={f.email} onChange={(e) => set('email', e.target.value)} /></label>
        <label>{t('Téléphone', 'Phone')}<input type="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} /></label>
      </div>
      <label>{t('Votre question', 'Your question')}<textarea maxLength={1000} value={f.message} onChange={(e) => set('message', e.target.value)} /></label>
      <label className="check"><input type="checkbox" checked={f.consent} onChange={(e) => set('consent', e.target.checked)} /> {t('J’accepte le traitement de ces données personnelles', 'I accept the processing of this personal data')}</label>
      {msg && <p role="alert">{msg}</p>}
      <button type="submit">{t('Envoyer', 'Send')}</button>
    </form>
  );
}
function Levels({ school }: { school: string }) {
  const { t } = useLang(); const [lv, setLv] = useState<string[] | null>(null);
  useEffect(() => { void pub<string[]>(school, '/levels').then((r) => setLv(r.data ?? [])); }, [school]);
  useReveal(lv?.length);
  if (!lv) return <p>{t('Chargement…', 'Loading…', 'جارٍ التحميل…')}</p>;
  return lv.length ? (
    <ul className="level-grid">{lv.map((x, i) => (
      <li className="level-card reveal" key={x} style={{ transitionDelay: `${Math.min(i, 8) * 60}ms` }}><span className="lv-num" aria-hidden="true">{i + 1}</span><strong>{x}</strong></li>))}</ul>)
    : <div className="empty-state"><Icon name="school" /><p>{t('Aucun niveau publié pour le moment.', 'No level published yet.', 'لم يُنشر أي مستوى بعد.')}</p></div>;
}
function Results({ school }: { school: string }) {
  const { t } = useLang(); const [s, setS] = useState<any>(undefined);
  useEffect(() => { void pub(school, '/stats').then((r) => setS(r.ok ? r.data : null)); }, [school]);
  if (s === undefined) return <p>{t('Chargement…', 'Loading…')}</p>;
  if (!s) return <div className="empty-state"><Icon name="grades" /><p>{t('Les résultats ne sont pas encore publiés.', 'Results are not published yet.')}</p></div>;
  return <><div className="tiles"><div className="tile"><Icon name="users" /><strong>{s.enrolled}</strong><span>{t('Effectif', 'Enrolled')}</span></div></div>
    <ul className="plain">{s.success.map((x: any) => <li key={x.exam_code + x.school_year}><span>{x.exam_code} {x.school_year}</span><strong>{x.success_rate_pct === null ? t('non publié (effectif trop faible)', 'not published (group too small)') : `${x.success_rate_pct} %`}</strong></li>)}</ul></>;
}
function News({ school }: { school: string }) {
  const { t, fr, l } = useLang(); const [n, setN] = useState<any[] | null>(null);
  useEffect(() => { void pub<any[]>(school, '/news').then((r) => setN(r.data ?? [])); }, [school]);
  useReveal(n?.length);
  if (!n) return <p>{t('Chargement…', 'Loading…', 'جارٍ التحميل…')}</p>;
  return n.length ? <ul className="news-list">{n.map((x) => { const d = new Date(x.published_at); return (
    <li key={x.id} className="reveal news-card">
      <time className="news-date" dateTime={d.toISOString()}><b>{d.toLocaleDateString(fr ? 'fr-FR' : l === 'ar' ? 'ar' : 'en-GB', { day: '2-digit' })}</b><span>{d.toLocaleDateString(fr ? 'fr-FR' : l === 'ar' ? 'ar' : 'en-GB', { month: 'short', year: 'numeric' })}</span></time>
      <div><h2>{pickText(x, 'title', l)}</h2><p className="prose">{pickText(x, 'body', l)}</p></div>
    </li>); })}</ul> : <div className="empty-state"><Icon name="news" /><p>{t('Aucune actualité pour le moment.', 'No news at the moment.', 'لا توجد أخبار حاليًا.')}</p></div>;
}
/** Shows one place of the tour. "Auto" decides by itself: a picture or video twice as wide as high is a 360° (equirectangular) shot and is wrapped on a sphere; anything else is shown flat. */
function TourMedia({ cur, title, school }: { cur: any; title: string; school: string }) {
  const { t } = useLang(); const [ratio, setRatio] = useState<number | null>(null);
  const fileUrl = cur.file ? `${API_BASE}/public/${encodeURIComponent(school)}/media/${cur.file}` : '';
  const kind = cur.kind ?? 'image'; const proj = cur.projection ?? 'auto';
  const e = kind === 'link' ? toEmbed(cur.link_url) : null;
  const src: string = kind === 'link' ? (e && (e.kind === 'image' || e.kind === 'video') ? e.src : '') : kind === 'video' ? (fileUrl || cur.video_url || '') : (fileUrl || cur.image_url || '');
  const mediaKind: 'image' | 'video' | '' = kind === 'link' ? (e?.kind === 'image' ? 'image' : e?.kind === 'video' ? 'video' : '') : kind === 'video' ? 'video' : 'image';
  const yt = kind === 'video' && !fileUrl ? toEmbed(cur.video_url) : null; const ytFrame = yt?.kind === 'iframe';
  useEffect(() => {
    setRatio(null); if (!src || !mediaKind || proj !== 'auto' || ytFrame) return;
    if (src.startsWith('data:')) { const i = new Image(); i.onload = () => setRatio(i.width / i.height); i.src = src; return; }
    if (mediaKind === 'image') { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => setRatio(i.width / i.height); i.src = src; return; }
    const v = document.createElement('video'); v.preload = 'metadata'; v.onloadedmetadata = () => setRatio(v.videoWidth / (v.videoHeight || 1)); v.src = src; return () => { v.removeAttribute('src'); };
  }, [src, mediaKind, proj, ytFrame]);
  const sphere = proj === '360' || (proj === 'auto' && ratio !== null && ratio >= 1.9 && ratio <= 2.1);
  if (yt && yt.kind === 'iframe') return <Frame src={yt.src} title={title} />;
  if (kind === 'link' && e && (e.kind === 'iframe' || e.kind === 'link')) return <Frame src={e.src} title={title} />;
  if (!src) return null;
  if (mediaKind === 'video') {
    if (sphere) return <Video360 src={src} title={title} />;
    return <div className="tour-frame"><video src={src} controls playsInline preload="metadata" aria-label={title} /></div>;
  }
  if (sphere) return <XrViewer asset={{ id: src.slice(-40), title, kind: 'panorama_360', url: src, alt_text: title }} height={420} />;
  return <div className="tour-pano" tabIndex={0} aria-label={t('Image : faites défiler pour regarder', 'Picture: scroll to look', 'صورة: مرّر للنظر')}><img src={src} alt={title} /></div>;
}
function Frame({ src, title }: { src: string; title: string }) {
  const { t } = useLang();
  return (
    <div><div className="tour-frame"><iframe src={src} title={title} loading="lazy" sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox" allow="fullscreen; xr-spatial-tracking; gyroscope; accelerometer; picture-in-picture" allowFullScreen referrerPolicy="no-referrer" /></div>
      <p className="hint"><a href={src} target="_blank" rel="noopener noreferrer">{t('Ouvrir dans un nouvel onglet ↗', 'Open in a new tab ↗', 'افتح في تبويب جديد ↗')}</a></p></div>);
}
function Tour({ school, site }: { school: string; site: any }) {
  const { t, l } = useLang(); const [panos, setPanos] = useState<any[]>([]); const [i, setI] = useState(0); const [scene, setScene] = useState(0);
  useEffect(() => { void pub<any[]>(school, '/tour').then((r) => { if (r.ok) setPanos(r.data ?? []); }); }, [school]);
  const hasMedia = (s: any) => s?.file || (s?.kind === 'video' ? s.video_url : s?.kind === 'link' ? s.link_url : s?.image_url);
  const tour = (site?.content?.tour360?.scenes ?? []).filter(hasMedia); const cur = tour[scene];
  if (panos.length) return <><XrViewer asset={{ ...panos[i], kind: 'panorama_360' }} /><p className="toolbar">{panos.map((a: any, k: number) => <button key={a.id} type="button" className="btn-sec" onClick={() => setI(k)} aria-pressed={k === i}>{a.title}</button>)}</p></>;
  if (cur) return (
    <div className="tour-wrap reveal">
      <TourMedia cur={cur} title={pickText(cur, 'title', l)} school={school} />
      <p className="tour-title">{pickText(cur, 'title', l)}</p>
      <ul className="tour-scenes">{tour.map((s: any, k: number) => <li key={s.id ?? k}><button type="button" className="btn-sec" onClick={() => setScene(k)} aria-pressed={k === scene}>{pickText(s, 'title', l)}</button></li>)}</ul>
    </div>);
  return <div className="empty-state"><Icon name="cube" /><p>{t('La visite virtuelle n’est pas encore disponible.', 'The virtual tour is not available yet.', 'الجولة الافتراضية غير متاحة بعد.')}</p></div>;
}

function Apply({ school, adult, site }: { school: string; adult: boolean; site: any }) {
  const { t, l } = useLang(); const steps = pickText(site?.content?.enrol, 'steps', l).split('\n').map((x) => x.trim()).filter(Boolean); const intro = pickText(site?.content?.enrol, 'text', l); const [lv, setLv] = useState<string[]>([]); const [msg, setMsg] = useState(''); const [ok, setOk] = useState(false);
  const [f, setF] = useState<any>({ first_name: '', last_name: '', birth_date: '', level_code: '', guardian_name: '', guardian_email: '', guardian_phone: '', message: '', consent: false, website: '' });
  const [fm, setFm] = useState<any[]>([]);
  useEffect(() => { void pub<string[]>(school, '/levels').then((r) => setLv(r.data ?? [])); void pub<any[]>(school, '/formations').then((r) => { setFm(r.data ?? []); const q = new URLSearchParams(window.location.search).get('formation'); if (q) setF((x: any) => ({ ...x, formation_id: q })); }); }, [school]);
  const set = (k: string, val: unknown) => setF({ ...f, [k]: val });
  const send = async (e: React.FormEvent) => { e.preventDefault(); setMsg(''); const r = await pub(school, '/apply', { method: 'POST', body: { ...f, birth_date: f.birth_date || undefined, formation_id: f.formation_id || undefined } }); if (r.ok) setOk(true); else setMsg(`${t('Erreur', 'Error')} : ${r.error}`); };
  const head = (<>{intro && <p className="prose lead-text reveal">{intro}</p>}{steps.length > 0 && <ol className="steps reveal">{steps.map((x, i) => <li key={i}><span aria-hidden="true">{i + 1}</span>{x}</li>)}</ol>}</>);
  if (ok) return <div className="empty-state"><Icon name="check" /><p>{t('Votre demande est bien envoyée. L’établissement vous contactera.', 'Your request was sent. The school will contact you.')}</p></div>;
  return (
    <>{head}<form onSubmit={send} className="school-form">
      <input type="text" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: 'absolute', left: -9999 }} value={f.website} onChange={(e) => set('website', e.target.value)} />
      <div className="form-grid">
        <label>{t('Prénom', 'First name')}<input required value={f.first_name} onChange={(e) => set('first_name', e.target.value)} /></label>
        <label>{t('Nom', 'Last name')}<input required value={f.last_name} onChange={(e) => set('last_name', e.target.value)} /></label>
        <label>{t('Date de naissance', 'Date of birth')}<input type="date" value={f.birth_date} onChange={(e) => set('birth_date', e.target.value)} /></label>
        <label>{adult ? t('Formation ou niveau demandé', 'Programme or level requested') : t('Niveau demandé', 'Level requested')}<select required value={f.level_code} onChange={(e) => set('level_code', e.target.value)}><option value="">—</option>{lv.map((x) => <option key={x}>{x}</option>)}</select></label>
        {fm.length > 0 && <label>{t('Formation souhaitée', 'Programme requested')}<select value={f.formation_id ?? ''} onChange={(e) => set('formation_id', e.target.value)}><option value="">—</option>{fm.map((x) => <option key={x.id} value={x.id} disabled={x.seats_left === 0}>{x.title}{x.seats_left === 0 ? ` (${t('complet', 'full')})` : ''}</option>)}</select></label>}
        <label>{adult ? t('Personne à contacter', 'Contact person') : t('Responsable légal', 'Legal guardian')}<input required value={f.guardian_name} onChange={(e) => set('guardian_name', e.target.value)} /></label>
        <label>{t('E-mail', 'Email')}<input type="email" value={f.guardian_email} onChange={(e) => set('guardian_email', e.target.value)} /></label>
        <label>{t('Téléphone', 'Phone')}<input type="tel" value={f.guardian_phone} onChange={(e) => set('guardian_phone', e.target.value)} /></label>
      </div>
      <label>{t('Message', 'Message')}<textarea value={f.message} onChange={(e) => set('message', e.target.value)} /></label>
      <label className="check"><input type="checkbox" checked={f.consent} onChange={(e) => set('consent', e.target.checked)} /> {t('J’accepte le traitement de ces données personnelles', 'I accept the processing of this personal data')} (<Link href="/legal/privacy">{t('politique de confidentialité', 'privacy policy')}</Link>)</label>
      {msg && <p role="alert">{msg}</p>}
      <button type="submit">{adult ? t('Envoyer ma candidature', 'Send my application') : t('Envoyer la demande', 'Send the request')}</button>
    </form></>
  );
}

function Contact({ school, site, open }: { school: string; site: any; open: boolean }) {
  const { t, l } = useLang(); const [f, setF] = useState<any>({ name: '', email: '', subject: '', body: '', website: '' }); const [msg, setMsg] = useState(''); const [ok, setOk] = useState(false);
  const ci0 = site?.content?.contact_info ?? {}; const ci = { ...ci0, address: pickText(ci0, 'address', l), hours: pickText(ci0, 'hours', l) }; const info = pickText(ci0, 'text', l);
  const lat = ci.lat === '' || ci.lat == null ? NaN : Number(ci.lat); const lng = ci.lng === '' || ci.lng == null ? NaN : Number(ci.lng); const hasPos = Number.isFinite(lat) && Number.isFinite(lng);
  const send = async (e: React.FormEvent) => { e.preventDefault(); setMsg(''); const r = await pub(school, '/contact', { method: 'POST', body: f }); if (r.ok) setOk(true); else setMsg(`${t('Erreur', 'Error')} : ${r.error}`); };
  const cards: [string, string, string, string?][] = [['pin', t('Adresse', 'Address'), ci.address], ['phone', t('Téléphone', 'Phone'), ci.phone, ci.phone ? `tel:${String(ci.phone).replace(/[^+\d]/g, '')}` : undefined], ['mail', t('E-mail', 'Email'), ci.email, ci.email ? `mailto:${ci.email}` : undefined], ['clock', t('Horaires', 'Opening hours'), ci.hours]].filter((x) => x[2]) as any;
  return (
    <>
      {info && <p className="prose lead-text reveal">{info}</p>}
      {(cards.length > 0 || hasPos) && (
        <div className="contact-grid reveal">
          <ul className="contact-cards">{cards.map(([ic, label, val, href]) => (
            <li key={label}><span className="cc-ico" aria-hidden="true">{ic === 'pin' ? '📍' : ic === 'phone' ? '📞' : ic === 'mail' ? '✉️' : '🕒'}</span><div><small>{label}</small>{href ? <a href={href}>{val}</a> : <strong>{val}</strong>}</div></li>))}</ul>
          {hasPos && (
            <figure className="map-card">
              <iframe title={t('Carte de localisation de l’établissement', 'School location map')} loading="lazy" src={`https://www.openstreetmap.org/export/embed.html?bbox=${lng - 0.006}%2C${lat - 0.004}%2C${lng + 0.006}%2C${lat + 0.004}&layer=mapnik&marker=${lat}%2C${lng}`} />
              <figcaption><a href={`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`} target="_blank" rel="noopener noreferrer">{t('Agrandir la carte', 'Open the larger map')} ↗</a> · <a href={`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`} target="_blank" rel="noopener noreferrer">{t('Itinéraire', 'Directions')} ↗</a></figcaption>
            </figure>)}
        </div>)}
      {!open ? <div className="empty-state"><Icon name="lock" /><p>{t('Le formulaire de contact n’est pas encore ouvert par cet établissement.', 'This school has not opened its contact form yet.')}</p></div>
        : ok ? <div className="empty-state"><Icon name="check" /><p>{t('Message envoyé. L’établissement vous répondra.', 'Message sent. The school will reply.')}</p></div> : (
          <form onSubmit={send} className="school-form reveal">
            <input type="text" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: 'absolute', left: -9999 }} value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} />
            <div className="form-grid"><label>{t('Nom', 'Name')}<input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label><label>E-mail<input type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label></div>
            <label>{t('Objet', 'Subject')}<input required value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} /></label>
            <label>{t('Message', 'Message')}<textarea required value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></label>
            {msg && <p role="alert">{msg}</p>}<button type="submit">{t('Envoyer', 'Send')}</button>
          </form>)}
    </>
  );
}
