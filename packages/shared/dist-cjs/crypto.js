"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.encryptText = encryptText;
exports.decryptText = decryptText;
const node_crypto_1 = require("node:crypto");
/** AES-256-GCM for message bodies at rest. Format: v1.<iv>.<tag>.<ciphertext> (base64url). Key: 32 bytes, base64. */
function encryptText(plain, keyB64) {
    const key = Buffer.from(keyB64, 'base64');
    if (key.length !== 32)
        throw new Error('encryption key must be 32 bytes (base64)');
    const iv = (0, node_crypto_1.randomBytes)(12);
    const c = (0, node_crypto_1.createCipheriv)('aes-256-gcm', key, iv);
    const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
    return ['v1', iv.toString('base64url'), c.getAuthTag().toString('base64url'), ct.toString('base64url')].join('.');
}
function decryptText(payload, keyB64) {
    const [v, iv, tag, ct] = payload.split('.');
    if (v !== 'v1' || !iv || !tag || ct === undefined)
        throw new Error('unsupported ciphertext');
    const d = (0, node_crypto_1.createDecipheriv)('aes-256-gcm', Buffer.from(keyB64, 'base64'), Buffer.from(iv, 'base64url'));
    d.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([d.update(Buffer.from(ct, 'base64url')), d.final()]).toString('utf8');
}
