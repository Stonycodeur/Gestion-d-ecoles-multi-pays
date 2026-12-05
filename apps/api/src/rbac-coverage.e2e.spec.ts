import { Test } from '@nestjs/testing';
import { DiscoveryModule, DiscoveryService, MetadataScanner, Reflector } from '@nestjs/core';
import { allPermissions, NON_GRANTABLE } from '@ecolemanager/shared';
import { join } from 'node:path';
import { PERMISSION, PUBLIC } from './core/auth.guard';

/**
 * Access-control coverage: EVERY handler of the API is either public on purpose, or protected by a permission that exists in the
 * RBAC catalogue, or on the short list of routes any signed-in user may call (their own profile, notifications, ...). A new route
 * added without a permission therefore fails the build instead of silently being open to every account.
 */
process.env.AUTH_MODE = 'sandbox'; process.env.SANDBOX_JWT_SECRET = 'r'.repeat(40);
process.env.MESSAGE_KEY = Buffer.alloc(32, 5).toString('base64'); process.env.WEBHOOK_KEY = Buffer.alloc(32, 9).toString('base64');
process.env.MODULES_DIR = join(__dirname, '../../../packages/modules');
const enabled = !!process.env.DATABASE_URL && !!process.env.DATABASE_ADMIN_URL;

(enabled ? describe : describe.skip)('RBAC coverage of every route', () => {
  jest.setTimeout(120000);
  it('has no handler without a public mark or a known permission', async () => {
    const { AppModule } = await import('./app.module');
    const mod = await Test.createTestingModule({ imports: [AppModule, DiscoveryModule] }).compile();
    const disc = mod.get(DiscoveryService); const scan = mod.get(MetadataScanner); const refl = mod.get(Reflector);
    const known = new Set([...allPermissions(), ...NON_GRANTABLE]);   // root-only permissions are not grantable, hence not in the role catalogue
    const unprotected: string[] = []; const unknown: string[] = [];
    for (const w of disc.getControllers()) {
      const inst = w.instance as any; if (!inst) continue; const proto = Object.getPrototypeOf(inst);
      for (const name of scan.getAllMethodNames(proto)) {
        const handler = proto[name]; if (!refl.get('path', handler) && refl.get('path', handler) !== '') continue;   // not a route
        const pub = refl.getAllAndOverride<boolean>(PUBLIC, [handler, w.metatype as any]);
        const perm = refl.getAllAndOverride<string>(PERMISSION, [handler, w.metatype as any]);
        const label = `${w.metatype?.name}.${name}`;
        if (pub) continue;
        if (!perm) unprotected.push(label); else if (!known.has(perm)) unknown.push(`${label} -> ${perm}`);
      }
    }
    const SIGNED_IN_ONLY: RegExp[] = [];   // filled from the first CI run after review: routes any authenticated user may call
    expect(unknown).toEqual([]);
    expect(unprotected.filter((u) => !SIGNED_IN_ONLY.some((r) => r.test(u)))).toEqual([]);
    await mod.close();
  });
});
