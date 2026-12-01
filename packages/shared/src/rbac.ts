export type RoleCode = 'inspector' | 'root_super_admin' | 'country_super_admin' | 'tenant_super_admin' | 'admin' | 'head' | 'teacher'
  | 'education_assistant' | 'accountant' | 'student' | 'guardian' | 'visitor';

const ALL_TENANT = ['branding:manage', 'badges:manage', 'diplomas:manage', 'students:read', 'students:write', 'staff:read', 'staff:write', 'schedule:read', 'schedule:write',
  'lessons:read', 'grades:read', 'absences:read', 'oaa:read', 'oaa:configure', 'modules:manage', 'grading:configure', 'audit:read',
  'billing:read', 'billing:write', 'ministry:prepare', 'marketplace:install', 'ai:use', 'ai:configure', 'locker:read', 'predictive:read',
  'news:write', 'news:read', 'directory:manage', 'contracts:write', 'inspectors:manage', 'messages:all', 'locker:write', 'notify:send', 'oaa:write', 'games:create', 'games:challenge', 'games:read', 'gps:configure',
  'orientation:read', 'orientation:write', 'internships:manage', 'exam:read', 'exam:write', 'applications:manage', 'site:write', 'resources:read', 'resources:write', 'forums:post', 'xr:write', 'xr:read', 'ai:use', 'api:manage', 'marketplace:submit', 'students:erase', 'users:manage', 'school:configure',
  'discipline:read', 'discipline:write', 'council:read', 'council:write', 'canteen:read', 'canteen:write', 'transport:read', 'transport:write', 'library:read', 'library:write', 'infirmary:read', 'infirmary:write',
  'lms:read', 'lms:write'];

/** role -> permission codes. Data, mirrored from docs/PERMISSIONS.md; refined by ABAC in can(). */
export const ROLE_PERMISSIONS: Record<RoleCode, string[]> = {
  root_super_admin: ['*'],
  // Country super-admin: manages every school of ONE country (and that country's roles and permissions). Scoped to the country in can().
  country_super_admin: [...ALL_TENANT, 'admins:create', 'ministry:send', 'country:manage', 'roles:manage'],
  // Legacy alias of 'admin' kept so existing accounts keep working; no longer offered anywhere.
  tenant_super_admin: [...ALL_TENANT, 'admins:create', 'ministry:send'],
  // School administrator: manages only the school he is assigned to.
  // (the transmission to the ministries is validated by the direction, not by the administrator: spec 6.18)
  admin: [...ALL_TENANT.filter((p) => p !== 'ministry:send'), 'admins:create'],
  head: ['branding:manage', 'badges:manage', 'diplomas:manage', 'students:read', 'news:read', 'students:write', 'staff:read', 'staff:write', 'schedule:read', 'schedule:validate', 'lessons:read', 'lessons:visa',
    'grades:read', 'grades:write', 'absences:read', 'absences:write', 'absences:validate', 'oaa:read', 'ministry:send', 'billing:read',
    'ai:use', 'locker:read', 'locker:write', 'predictive:read', 'messages:all', 'news:write', 'notify:send', 'oaa:write', 'oaa:configure', 'games:create', 'games:challenge', 'games:read', 'gps:configure',
    'orientation:read', 'orientation:write', 'internships:manage', 'exam:read', 'exam:write', 'applications:manage', 'site:write', 'resources:read', 'resources:write', 'forums:post', 'xr:write', 'xr:read',
    'discipline:read', 'discipline:write', 'council:read', 'council:write', 'canteen:read', 'canteen:write', 'transport:read', 'transport:write', 'library:read', 'library:write', 'infirmary:read', 'infirmary:write', 'lms:read', 'lms:write'],
  teacher: ['students:read', 'news:read', 'schedule:read', 'lessons:read', 'lessons:write', 'grades:read', 'grades:write', 'absences:read', 'absences:write', 'oaa:read',
    'ai:use', 'predictive:read', 'messages:scoped', 'games:create', 'games:challenge', 'games:read', 'oaa:write',
    'orientation:read', 'internships:manage', 'exam:read', 'resources:read', 'resources:write', 'forums:post', 'xr:write', 'xr:read',
    'discipline:write', 'council:read', 'canteen:read', 'transport:read', 'library:read', 'lms:read', 'lms:write'],
  education_assistant: ['resources:read', 'forums:post', 'xr:read', 'students:read', 'news:read', 'schedule:read', 'lessons:read', 'absences:read', 'absences:write', 'absences:validate', 'messages:scoped',
    'discipline:read', 'discipline:write', 'council:read', 'canteen:read', 'canteen:write', 'transport:read', 'transport:write', 'library:read', 'library:write', 'infirmary:read', 'infirmary:write', 'lms:read'],
  accountant: ['billing:read', 'news:read', 'billing:write', 'messages:scoped', 'canteen:read', 'canteen:write', 'transport:read', 'transport:write'],
  student: ['diplomas:read', 'absences:read', 'news:read', 'schedule:read', 'lessons:read', 'grades:read', 'oaa:read', 'billing:pay', 'absences:justify', 'messages:scoped', 'games:play', 'games:read', 'gps:consent', 'gps:report', 'locker:read', 'ai:tutor',
    'orientation:read', 'internships:request', 'internships:read', 'exam:read', 'resources:read', 'forums:post', 'xr:read',
    'discipline:read', 'council:read', 'canteen:read', 'transport:read', 'library:read', 'infirmary:read', 'lms:read', 'lms:learn'],
  guardian: ['diplomas:read', 'absences:read', 'news:read', 'schedule:read', 'lessons:read', 'grades:read', 'oaa:read', 'billing:pay', 'absences:justify', 'messages:scoped', 'gps:read', 'gps:consent', 'locker:read', 'games:read',
    'orientation:read', 'internships:read', 'exam:read', 'resources:read', 'xr:read',
    'discipline:read', 'council:read', 'canteen:read', 'transport:read', 'library:read', 'infirmary:read', 'lms:read'],
  visitor: ['public:read'],
  inspector: ['lessons:read'],
};

export interface Principal {
  id: string;
  roles: RoleCode[];
  tenantId?: string | null;
  isRoot?: boolean;
  ruleCountry?: string;    // country whose role rules apply to this request (country of the school being worked in)
  countryCode?: string;    // country super-admin: ISO code of the one country whose schools he manages
  classIds?: string[];     // teacher: classes taught
  childIds?: string[];     // guardian: linked students
  studentId?: string;      // student: own student id
  inspectorUntil?: string; // inspector: end of the time-limited access (ISO date)
  extraGrant?: string[];   // rights given to this person on top of their role (set by the guard from user_permission_overrides)
  extraRevoke?: string[];  // rights taken from this person although their role has them
  impersonatedBy?: string; // read-only "view as": the administrator who is looking through this person's eyes
}

/** Rights that can never be given to one person: they belong to the root only. */
export const NON_GRANTABLE = ['tenants:manage', 'country:manage', 'roles:manage'];
/** Does this person hold the right, role defaults and their own overrides included (no scope check)? */
export function principalHas(p: Principal, perm: string): boolean {
  if (p.isRoot) return true;
  if (p.extraRevoke?.includes(perm)) return false;
  if (p.extraGrant?.includes(perm) && !NON_GRANTABLE.includes(perm)) return true;
  return p.roles.some((r) => r !== 'root_super_admin' && roleHas(r, perm, p.ruleCountry));
}
export interface Resource {
  tenantId?: string; classId?: string; studentId?: string;
  consentGranted?: boolean; // GPS consent for the student
}
export interface Decision { allowed: boolean; reason: string; auditRootBypass?: boolean }

const TEACHER_SCOPED = new Set(['students:read', 'lessons:write', 'grades:read', 'grades:write', 'absences:read', 'absences:write', 'oaa:read', 'oaa:write', 'games:read', 'games:create', 'predictive:read']);
const OWN_ONLY_STUDENT = new Set(['absences:read', 'grades:read', 'oaa:read', 'absences:justify', 'locker:read', 'gps:consent', 'gps:report', 'billing:pay', 'schedule:read', 'lessons:read', 'games:read', 'internships:request', 'internships:read', 'exam:read']);
const CHILD_ONLY_GUARDIAN = new Set(['absences:read', 'grades:read', 'oaa:read', 'absences:justify', 'locker:read', 'gps:read', 'gps:consent', 'billing:pay', 'schedule:read', 'lessons:read', 'games:read', 'internships:read', 'exam:read']);

/** Changes made by the root super-admin on top of the defaults above (loaded from the database by the API). Empty by default, so the pure rules stay testable. */
export type RoleOverrides = Partial<Record<RoleCode, { grant: string[]; revoke: string[] }>>;
let overrides: RoleOverrides = {};
let countryOverrides: Record<string, RoleOverrides> = {};
/** Global changes (root) and, per country (upper-case ISO code), the changes of that country's super-admin; the country layer applies on top. */
export const setRoleOverrides = (o: RoleOverrides, byCountry: Record<string, RoleOverrides> = {}): void => { overrides = o; countryOverrides = byCountry; };
const layer = (list: string[], o?: { grant: string[]; revoke: string[] }) => (o ? [...new Set([...list.filter((p) => !o.revoke.includes(p)), ...o.grant])] : list);
/** Permissions a role holds right now: the defaults, the global changes, then the changes of the country (when given). The root keeps '*'. */
export function effectivePermissions(role: RoleCode, country?: string): string[] {
  const base = ROLE_PERMISSIONS[role] ?? [];
  if (base.includes('*')) return base;
  const g = layer(base, overrides[role]);
  return country ? layer(g, countryOverrides[country.toUpperCase()]?.[role]) : g;
}
/** Every permission code the platform knows (used by the role editor). 'tenants:manage' is root-only and never grantable. */
export function allPermissions(): string[] {
  return [...new Set(Object.values(ROLE_PERMISSIONS).flat())].filter((p) => p !== '*').sort();
}

/** True when the role holds the permission right now (defaults plus the root's changes). */
export function roleHas(role: RoleCode, perm: string, country?: string): boolean {
  const list = effectivePermissions(role, country);
  return list.includes('*') || list.includes(perm);
}

/** RBAC (role grants permission) + ABAC (tenant, class, parent-child link, consent). */
export function can(p: Principal, permission: string, r: Resource = {}, now: number = Date.now()): Decision {
  if (!p.roles.length) return { allowed: false, reason: 'no role' };
  if (p.isRoot && p.roles.includes('root_super_admin')) return { allowed: true, reason: 'root', auditRootBypass: true };
  if (r.tenantId && p.tenantId !== r.tenantId) return { allowed: false, reason: 'cross-tenant access denied' };
  if (p.extraRevoke?.includes(permission)) return { allowed: false, reason: 'right withdrawn for this person' };
  if (p.extraGrant?.includes(permission) && !NON_GRANTABLE.includes(permission) && (permission !== 'gps:read' || r.consentGranted === true)) return { allowed: true, reason: 'granted to this person' };
  const granting = p.roles.filter((role) => role !== 'root_super_admin' && roleHas(role, permission, p.ruleCountry));
  if (!granting.length) return { allowed: false, reason: 'permission not granted to role' };

  // The most permissive granting role that passes its ABAC rule wins.
  for (const role of granting) {
    if (role === 'inspector' && !(p.inspectorUntil && Date.parse(p.inspectorUntil) > now)) continue; // time-limited access
    if (role === 'teacher' && TEACHER_SCOPED.has(permission) && !(r.classId && p.classIds?.includes(r.classId))) continue;
    if (role === 'student' && OWN_ONLY_STUDENT.has(permission) && r.studentId && r.studentId !== p.studentId) continue;
    if (role === 'guardian' && CHILD_ONLY_GUARDIAN.has(permission) && !(r.studentId && p.childIds?.includes(r.studentId))) continue;
    if (permission === 'gps:read' && r.consentGranted !== true) continue;
    return { allowed: true, reason: `granted by ${role}` };
  }
  return { allowed: false, reason: 'attribute rule failed (scope or consent)' };
}
