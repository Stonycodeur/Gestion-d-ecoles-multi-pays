/** Phase 6b (spec 6.19): public API building blocks (OAuth2 client credentials, scopes, quotas, signed outgoing webhooks, SSRF guard). */
export declare const API_SCOPES: readonly ['students:read', 'classes:read', 'news:read', 'grades:read'];
export declare const WEBHOOK_EVENTS: readonly ['student.created', 'news.published', 'payment.confirmed'];
export declare function parseScopes(requested: unknown, allowed: readonly string[]): string[];
export declare const sha256: (s: string) => string;
export declare function generateClientCredentials(): {
    client_id: string;
    client_secret: string;
};
export declare function secretMatches(secret: string, storedHash: string): boolean;
export interface AccessClaims {
    cid: string;
    tenant: string;
    scopes: string[];
    exp: number;
}
/** Stateless access token: base64url(claims).hmac. Short-lived (client credentials grant); revoking a client rejects its tokens at verification. */
export declare function signAccessToken(secret: string, c: AccessClaims): string;
export declare function verifyAccessToken(secret: string, token: string, nowSec?: number): AccessClaims | null;
/** Fixed-window quota counter (in memory; use Redis for several API instances). */
export declare class QuotaCounter {
    private w;
    hit(key: string, limit: number, windowMs?: number, now?: number): {
        allowed: boolean;
        remaining: number;
        resetAt: number;
    };
}
export declare function webhookHeaders(secret: string, event: string, body: string, nowSec?: number): Record<string, string>;
export declare function isPrivateIp(ip: string): boolean;
/** Static URL check for webhook targets; the dispatcher re-checks the resolved address (DNS rebinding). */
export declare function checkWebhookUrl(raw: string, allowPrivate?: boolean): string | null;
