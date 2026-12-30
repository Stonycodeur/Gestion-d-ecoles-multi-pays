'use client';
import { useEffect, useState } from 'react';
import { loadPrefs, savePrefs } from '../lib/prefs';
import { useLang } from '../lib/useLang';

/** Day/night switch for the public pages. The choice is kept on this device and also applies to the personal space. */
export default function ThemeToggle({ initial }: { initial?: 'auto' | 'light' | 'dark' }) {
  const { t } = useLang(); const [dark, setDark] = useState(false); const [ready, setReady] = useState(false);
  useEffect(() => {
    const p = loadPrefs(); let mode = p.mode;
    if (mode === 'auto' && initial && initial !== 'auto' && !localStorage.getItem('em_theme_chosen')) { mode = initial; document.documentElement.setAttribute('data-theme', mode); }
    setDark(mode === 'dark' || (mode === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches)); setReady(true);
  }, [initial]);
  const flip = () => { const next = dark ? 'light' : 'dark'; try { localStorage.setItem('em_theme_chosen', '1'); } catch { /* storage unavailable */ } savePrefs({ ...loadPrefs(), mode: next }); setDark(!dark); };
  return (
    <button type="button" className="theme-toggle btn-sec" onClick={flip} aria-pressed={dark} disabled={!ready}
      aria-label={dark ? t('Passer en mode jour', 'Switch to day mode', 'التبديل إلى الوضع النهاري') : t('Passer en mode nuit', 'Switch to night mode', 'التبديل إلى الوضع الليلي')}
      title={dark ? t('Mode jour', 'Day mode', 'وضع النهار') : t('Mode nuit', 'Night mode', 'وضع الليل')}>
      <span aria-hidden="true">{dark ? '☀️' : '🌙'}</span>
    </button>);
}
