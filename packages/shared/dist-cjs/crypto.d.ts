/** AES-256-GCM for message bodies at rest. Format: v1.<iv>.<tag>.<ciphertext> (base64url). Key: 32 bytes, base64. */
export declare function encryptText(plain: string, keyB64: string): string;
export declare function decryptText(payload: string, keyB64: string): string;
