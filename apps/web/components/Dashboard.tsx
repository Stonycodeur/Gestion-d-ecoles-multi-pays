'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import Shell from './Shell';
import Icon from './Icon';
import { api, getSession, isRootSession } from '../lib/api';
import { useNavigation, type NavGroupView, type NavItemView } from '../lib/navigation';
import { useLang } from '../lib/useLang';
import { useProfile } from '../lib/profile';
import { arrange, isFavorite, layoutOf, layoutPayload, moveBlock, toggleFavorite, toggleHidden, SPECIAL_BLOCKS, type HomeLayout } from '../lib/home-layout';

const ROLE: Record<string, [string, string]> = { country_super_admin: ['Super-Admin du pays', 'Country super-admin'], tenant_super_admin: ['Administrateur d’école', 'School administrator'], admin: ['Administrateur d’école', 'School administrator'], head: ['Direction', 'School head'], teacher: ['Enseignant', 'Teacher'], education_assistant: ['Assistant d’éducation', 'Education assistant'], accountant: ['Comptabilité', 'Accounting'], student: ['Élève', 'Student'], guardian: ['Parent', 'Parent'], inspector: ['Inspecteur', 'Inspector'], root_super_admin: ['Super-Admin racine', 'Root super-admin'] };

/** Personal home: signed-in people land here, with only what their role, the school's modules and the school level allow. */
export default function Dashboard() {
  const { t, l, fr } = useLang(); const { nav, loaded, has, term } = useNavigation(); const { profile } = useProfile();
  const [counts, setCounts] = useState<{ students?: number; classes?: number; teachers?: number }>({}); const [news, setNews] = useState<any[]>([]); const [unread, setUnread] = useState(0);
  const root = isRootSession(); const roles = (() => { try { return JSON.parse(atob((getSession()?.token ?? '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).roles as string[] ?? []; } catch { return []; } })();
  useEffect(() => {
    if (!nav.school) return;
    void (async () => {
      if (has('students:read')) { const [s, c] = await Promise.all([api<any[]>('/students?limit=500'), api<any[]>('/classes')]); setCounts((x) => ({ ...x, students: Array.isArray(s.data) ? s.data.length : undefined, classes: Array.isArray(c.data) ? c.data.length : undefined })); }
      if (has('staff:read')) { const r = await api<any[]>('/teachers'); setCounts((x) => ({ ...x, teachers: Array.isArray(r.data) ? r.data.length : undefined })); }
      if (has('news:read')) { const r = await api<any[]>('/news'); setNews(Array.isArray(r.data) ? r.data.slice(0, 3) : []); }
      const n = await api<any[]>('/notifications'); setUnread(Array.isArray(n.data) ? n.data.filter((x) => !x.read_at).length : 0);
    })();
  }, [nav.school, nav.rights.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const [setup, setSetup] = useState<{ steps: { id: string; href: string; label: { fr: string; en: string }; hint: { fr: string; en: string }; optional: boolean; done: boolean }[]; done: number; total: number; complete: boolean } | null>(null);
  useEffect(() => { if (nav.school && has('school:configure')) void api<any>('/settings/onboarding').then((r) => setSetup(r.ok ? r.data : null)); }, [nav.school, nav.rights.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const [layout, setLayout] = useState<HomeLayout | null>(null); const [editing, setEditing] = useState(false);
  const lay = layout ?? layoutOf(profile?.preferences);
  const change = (n: HomeLayout) => { setLayout(n); void api('/me/profile', { method: 'PUT', body: { preferences: layoutPayload(n) } }); };
  const name = profile?.full_name?.split(' ')[0];
  const role = roles.map((r) => ROLE[r]?.[fr ? 0 : 1] ?? r)[0] ?? '';
  const quick = nav.groups.flatMap((g) => g.items).filter((i) => !['/notifications'].includes(i.href));
  const arranged = arrange<NavItemView, NavGroupView>(nav.groups, lay);
  const blockKeys = [...SPECIAL_BLOCKS, ...nav.groups.map((g) => g.key)];
  const blockTitle = (k: string) => k === 'tiles' ? t('Chiffres clés et notifications', 'Key figures and notifications') : k === 'news' ? t('Dernières actualités', 'Latest news') : (() => { const g = nav.groups.find((x) => x.key === k); return g ? (fr ? g.title.fr : g.title.en) : k; })();
  const order = arrange(blockKeys.map((k) => ({ key: k, items: [] as { href: string }[] })), { ...lay, hidden: [] }).groups.map((g) => g.key);
  const visible = (k: string) => !lay.hidden.includes(k);
  const card = (i: { href: string; icon: string; label: { fr: string; en: string }; desc: { fr: string; en: string } }) => {
    const fav = isFavorite(lay, i.href); const label = fr ? i.label.fr : i.label.en;
    return (
      <div key={i.href} style={{ position: 'relative' }}>
        <Link href={i.href} className="card-link"><span className="card-ico"><Icon name={i.icon} /></span><span><strong>{label}</strong><span className="desc">{fr ? i.desc.fr : i.desc.en}</span></span></Link>
        <button type="button" className="btn-sec" aria-pressed={fav} aria-label={fav ? t(`Retirer ${label} des favoris`, `Remove ${label} from favourites`) : t(`Ajouter ${label} aux favoris`, `Add ${label} to favourites`)}
          style={{ position: 'absolute', top: 6, right: 6, minHeight: 0, minWidth: 0, padding: '.1rem .45rem', lineHeight: 1.2 }} onClick={() => change(toggleFavorite(lay, i.href))}>{fav ? '★' : '☆'}</button>
      </div>);
  };
  const blocks: Record<string, React.ReactNode> = {
    tiles: nav.school && (
      <div className="tiles" key="tiles">
        {unread > 0 && <Link href="/notifications" className="tile"><Icon name="bell" /><strong>{unread}</strong><span>{t('notification(s) non lue(s)', 'unread notification(s)')}</span></Link>}
        {counts.students !== undefined && <Link href="/school/students" className="tile"><Icon name="users" /><strong>{counts.students}</strong><span>{term('students', l)}</span></Link>}
        {counts.classes !== undefined && <Link href="/school/classes" className="tile"><Icon name="school" /><strong>{counts.classes}</strong><span>{term('classes', l)}</span></Link>}
        {counts.teachers !== undefined && <Link href="/school/staff" className="tile"><Icon name="user" /><strong>{counts.teachers}</strong><span>{term('teachers', l)}</span></Link>}
      </div>),
    news: news.length > 0 && (
      <section key="news" aria-labelledby="dn" style={{ background: 'none', border: 0, boxShadow: 'none', padding: 0 }}>
        <h2 id="dn">{t('Dernières actualités', 'Latest news')}</h2>
        <ul className="plain">{news.map((n) => <li key={n.id}><strong>{n.title}</strong><small>{n.published_at ? new Date(n.published_at).toLocaleDateString(fr ? 'fr-FR' : 'en-GB') : ''}</small></li>)}</ul>
      </section>),
  };
  for (const g of arranged.groups) blocks[g.key] = (
    <section key={g.key} aria-label={fr ? g.title.fr : g.title.en} style={{ background: 'none', border: 0, boxShadow: 'none', padding: 0, margin: '1.4rem 0 0' }}>
      <h2 style={{ marginTop: 0, fontSize: '1rem', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.07em' }}>{fr ? g.title.fr : g.title.en}</h2>
      <div className="grid-cards">{g.items.map(card)}</div>
    </section>);
  return (
    <Shell>
      <div className="hero">
        <p className="eyebrow">{nav.school ? `${nav.school.name}${nav.profile ? ` · ${fr ? nav.profile.label.fr : nav.profile.label.en}` : ''}` : 'ÉcoleManager Pro'}</p>
        <h1>{name ? t(`Bonjour ${name}`, `Hello ${name}`) : t('Bonjour', 'Hello')}</h1>
        <p>{role && <strong>{role}</strong>}{role ? ' — ' : ''}{root && !nav.school ? t('Choisissez une école en haut pour y agir, ou ouvrez la console racine.', 'Pick a school above to act in it, or open the root console.') : t('Voici votre espace personnel.', 'This is your personal space.')}</p>
      </div>

      {setup && !setup.complete && (
        <section aria-labelledby="setup-h">
          <h2 id="setup-h">{t('Mettre en service votre école', 'Set up your school')}</h2>
          <p><progress max={setup.total} value={setup.done} aria-label={t('Avancement de la mise en service', 'Set-up progress')} /> {t(`${setup.done} étape(s) sur ${setup.total}`, `${setup.done} of ${setup.total} steps`)}</p>
          <ol>{setup.steps.map((x) => (
            <li key={x.id}><span aria-hidden="true">{x.done ? '✓' : '○'}</span> <Link href={x.href}>{fr ? x.label.fr : x.label.en}</Link>
              <span className="sr-only">{x.done ? t(' — fait', ' — done') : x.optional ? t(' — facultatif', ' — optional') : t(' — à faire', ' — to do')}</span>
              {!x.done && <small> — {fr ? x.hint.fr : x.hint.en}{x.optional ? t(' (facultatif)', ' (optional)') : ''}</small>}</li>))}</ol>
        </section>)}

      {nav.school && loaded && (
        <div style={{ margin: '.6rem 0' }}>
          <button type="button" className="btn-sec" aria-expanded={editing} aria-controls="home-edit" onClick={() => setEditing(!editing)}>{editing ? t('Terminer', 'Done') : t('Personnaliser l’accueil', 'Customize home')}</button>
          {editing && (
            <div id="home-edit" role="group" aria-label={t('Personnaliser l’accueil', 'Customize home')} style={{ marginTop: '.6rem' }}>
              <p className="desc">{t('Choisissez ce qui s’affiche et dans quel ordre. Étoile ☆ sur une page pour l’ajouter à vos favoris.', 'Choose what is shown and in which order. Use ☆ on a page to add it to your favourites.')}</p>
              <ul className="plain">{order.map((k, n) => (
                <li key={k} style={{ display: 'flex', gap: '.5rem', alignItems: 'center' }}>
                  <label style={{ flex: 1 }}><input type="checkbox" checked={visible(k)} onChange={() => change(toggleHidden(lay, k))} /> {blockTitle(k)}</label>
                  <button type="button" className="btn-sec" disabled={n === 0} aria-label={t(`Monter ${blockTitle(k)}`, `Move ${blockTitle(k)} up`)} onClick={() => change(moveBlock(lay, order, k, -1))}>↑</button>
                  <button type="button" className="btn-sec" disabled={n === order.length - 1} aria-label={t(`Descendre ${blockTitle(k)}`, `Move ${blockTitle(k)} down`)} onClick={() => change(moveBlock(lay, order, k, 1))}>↓</button>
                </li>))}</ul>
              <button type="button" className="btn-sec" onClick={() => change({ favorites: [], hidden: [], order: [] })}>{t('Rétablir l’accueil par défaut', 'Reset home to default')}</button>
            </div>)}
        </div>)}

      {arranged.favorites.length > 0 && (
        <section aria-label={t('Mes favoris', 'My favourites')} style={{ background: 'none', border: 0, boxShadow: 'none', padding: 0 }}>
          <h2 style={{ marginTop: 0, fontSize: '1rem', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.07em' }}>{t('Mes favoris', 'My favourites')}</h2>
          <div className="grid-cards">{arranged.favorites.map((i) => card(i))}</div>
        </section>)}

      {order.filter(visible).map((k) => blocks[k] ?? null)}

      {!loaded && <p>{t('Chargement de votre espace…', 'Loading your space…')}</p>}
      {loaded && nav.school && quick.length === 0 && <div className="empty-state"><Icon name="lock" />{t('Aucune fonctionnalité n’est encore ouverte à votre compte. Contactez l’administrateur de votre établissement.', 'No feature is open to your account yet. Contact your school administrator.')}</div>}
    </Shell>
  );
}
