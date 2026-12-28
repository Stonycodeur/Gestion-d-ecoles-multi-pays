import { expect, test } from '@playwright/test';

test('every page of the web app carries the security headers, and the app is only frameable by itself (admin preview)', async ({ request }) => {
  for (const path of ['/', '/login', '/ecole/ga_lycee']) {
    const r = await request.get(path); const h = r.headers();
    expect(h['x-frame-options'], path).toBe('SAMEORIGIN');
    expect(h['x-content-type-options'], path).toBe('nosniff');
    expect(h['referrer-policy'], path).toBeTruthy();
    expect(h['x-powered-by'], path).toBeUndefined();
    expect(h['content-security-policy'], path).toContain("frame-ancestors 'self'");
    expect(h['content-security-policy'], path).toContain("object-src 'none'");
    expect(h['content-security-policy'], path).not.toMatch(/script-src[^;]*\*/);
    expect(h['strict-transport-security'], path).toMatch(/max-age/);
  }
});

test('the content security policy does not break the app: login, public site and the school pages render without CSP violations', async ({ page }) => {
  const violations: string[] = [];
  page.on('console', (m) => { if (/Content Security Policy|Refused to/i.test(m.text())) violations.push(m.text()); });
  for (const path of ['/login', '/ecole/ga_lycee', '/ecole/ga_universite/programs']) { await page.goto(path); await page.waitForLoadState('networkidle'); }
  expect(violations).toEqual([]);
});

test('the policy lets the browser reach the hosted identity provider and the API WebSocket', async ({ request }) => {
  const csp = (await request.get('/login')).headers()['content-security-policy'];
  expect(csp).toContain('https://*.supabase.co');
  expect(csp).toMatch(/connect-src[^;]*ws:\/\/localhost:3000/);
});
