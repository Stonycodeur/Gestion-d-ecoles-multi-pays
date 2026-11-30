export type RoleCode = 'inspector' | 'root_super_admin' | 'country_super_admin' | 'tenant_super_admin' | 'admin' | 'head' | 'teacher' | 'education_assistant' | 'accountant' | 'student' | 'guardian' | 'visitor';
/** role -> permission codes. Data, mirrored from docs/PERMISSIONS.md; refined by ABAC in can(). */
export declare const ROLE_PERMISSIONS: Record<RoleCode, string[]>;
export interface Principal {
    id: string;
    roles: RoleCode[];
    tenantId?: string | null;
    isRoot?: boolean;
    ruleCountry?: string;
    countryCode?: string;
    classIds?: string[];
    childIds?: string[];
    studentId?: string;
    inspectorUntil?: string;
    extraGrant?: string[];
    extraRevoke?: string[];
    impersonatedBy?: string;
}
/** Rights that can never be given to one person: they belong to the root only. */
export declare const NON_GRANTABLE: string[];
/** Does this person hold the right, role defaults and their own overrides included (no scope check)? */
export declare function principalHas(p: Principal, perm: string): boolean;
export interface Resource {
    tenantId?: string;
    classId?: string;
    studentId?: string;
    consentGranted?: boolean;
}
export interface Decision {
    allowed: boolean;
    reason: string;
    auditRootBypass?: boolean;
}
/** Changes made by the root super-admin on top of the defaults above (loaded from the database by the API). Empty by default, so the pure rules stay testable. */
export type RoleOverrides = Partial<Record<RoleCode, {
    grant: string[];
    revoke: string[];
}>>;
/** Global changes (root) and, per country (upper-case ISO code), the changes of that country's super-admin; the country layer applies on top. */
export declare const setRoleOverrides: (o: RoleOverrides, byCountry?: Record<string, RoleOverrides>) => void;
/** Permissions a role holds right now: the defaults, the global changes, then the changes of the country (when given). The root keeps '*'. */
export declare function effectivePermissions(role: RoleCode, country?: string): string[];
/** Every permission code the platform knows (used by the role editor). 'tenants:manage' is root-only and never grantable. */
export declare function allPermissions(): string[];
/** True when the role holds the permission right now (defaults plus the root's changes). */
export declare function roleHas(role: RoleCode, perm: string, country?: string): boolean;
/** RBAC (role grants permission) + ABAC (tenant, class, parent-child link, consent). */
export declare function can(p: Principal, permission: string, r?: Resource, now?: number): Decision;
