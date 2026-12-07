// CI only: prints a signed root super-admin token for the test API (AUTH_MODE=sandbox). Usage: node root-token.js <secret>
const { createHmac } = require('node:crypto');
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const head = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: '00000000-0000-4000-8000-0000000000aa', roles: ['root_super_admin'], iat: now, exp: now + 3000 })}`;
process.stdout.write(`${head}.${createHmac('sha256', process.argv[2]).update(head).digest('base64url')}`);
