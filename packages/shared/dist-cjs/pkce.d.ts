export declare function randomToken(bytes?: number): string;
export declare function challengeFor(verifier: string): Promise<string>;
export interface AuthRequestInput {
    authorizationEndpoint: string;
    clientId: string;
    redirectUri: string;
    scope: string;
    state: string;
    challenge: string;
    locale?: string;
    loginHint?: string;
}
export declare function buildAuthorizeUrl(i: AuthRequestInput): string;
/** Validates the redirect back from the identity provider: provider error, missing code, or a state that is not the one we issued (CSRF). */
export declare function parseCallback(search: string, expectedState: string | null): {
    code: string;
} | {
    error: string;
};
/** Claims of an access token for display only (the API verifies the signature on every call). */
export declare function decodeClaims(jwt: string): Record<string, unknown>;
