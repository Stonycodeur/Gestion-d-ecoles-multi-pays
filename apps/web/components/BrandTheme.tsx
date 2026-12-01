'use client';
import { useEffect } from 'react';
import { API_BASE, getSession } from '../lib/api';

const HEX = /^#[0-9a-fA-F]{6}$/;
/** Applies the school brand (colour, name, logo) to the page. The school is found from the session, the ?school= link, or the custom domain the visitor arrived on. */
export function applyBrand(b: { primary_color?: string; display_name?: string; logo_data?: string | null }) {
  const r = document.documentElement;
  if (b.primary_color && HEX.test(b.primary_color)) { r.style.setProperty('--primary', b.primary_color); r.style.setProperty('--on-primary', '#ffffff'); document.querySelector('meta[name="theme-color"]')?.setAttribute('content', b.primary_color); }
  if (b.display_name) document.title = b.display_name;
  r.dataset.brandLogo = b.logo_data && b.logo_data.startsWith('data:image/') ? b.logo_data : '';
  r.dataset.brandName = b.display_name ?? '';
  window.dispatchEvent(new Event('em-brand'));
}
export function BrandTheme() {
  useEffect(() => {
    const school = getSession()?.school; const q = new URLSearchParams(window.location.search).get('school');
    const slug = school && school !== 'root' && school !== 'country' ? school : q;
    const url = slug ? `${API_BASE}/public/${encodeURIComponent(slug)}/branding` : `${API_BASE}/public/branding?host=${encodeURIComponent(window.location.hostname)}`;
    void fetch(url).then((r) => (r.ok ? r.json() : null)).then((d) => { if (d?.branding) applyBrand(d.branding); }).catch(() => undefined);
  }, []);
  return null;
}
