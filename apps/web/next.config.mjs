/** Security headers for every page of the web app. The API origin and the identity provider are read from the build environment. */
const origin = (u) => { try { return new URL(u).origin; } catch { return ''; } };
const api = origin(process.env.NEXT_PUBLIC_API_BASE ?? 'http://localhost:3000');
// The browser talks to the identity provider directly (token endpoint announced by the API at /auth/config). Hosted Supabase is always allowed;
// any other provider (Keycloak, ...) is named at build time in NEXT_PUBLIC_IDP_ORIGINS (comma-separated origins).
const idp = ['https://*.supabase.co', ...(process.env.NEXT_PUBLIC_IDP_ORIGINS ?? '').split(',').map((x) => origin(x.trim())), origin(process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''), origin(process.env.NEXT_PUBLIC_OIDC_ISSUER ?? '')].filter(Boolean);
const dev = process.env.NODE_ENV !== 'production';
const ws = (o) => o.replace(/^http/, 'ws');   // Socket.IO (timetable, messages, GPS) upgrades to a WebSocket on the API origin

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`,   // Next.js and the theme bootstrap use inline scripts
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self' ${[api, ws(api), ...idp].join(' ')}${dev ? ' ws: http://localhost:*' : ''}`,
  "media-src 'self' blob: data: https:",
  "worker-src 'self' blob:",
  "frame-src 'self' https://www.openstreetmap.org https://www.youtube-nocookie.com https://player.vimeo.com https://kuula.co https://my.matterport.com https://momento360.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ');

/** @type {import('next').NextConfig} */
export default {
  poweredByHeader: false,
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'Content-Security-Policy', value: csp },
        { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'geolocation=(self), camera=(self), microphone=(), payment=(self), xr-spatial-tracking=(self)' },
        { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
        { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
      ],
    }];
  },
};
