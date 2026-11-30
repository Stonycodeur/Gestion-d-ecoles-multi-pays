export interface TenantInput {
    host?: string;
    baseDomain?: string;
    tokenTenant?: string;
    headerTenant?: string;
    allowHeader?: boolean;
}
export type TenantResolution = {
    slug: string;
    source: 'token' | 'subdomain' | 'header';
} | {
    error: string;
};
/** TenantResolver rules (spec 4.3): token > subdomain; a token and a subdomain that disagree are rejected. */
export declare function resolveTenant(i: TenantInput): TenantResolution;
