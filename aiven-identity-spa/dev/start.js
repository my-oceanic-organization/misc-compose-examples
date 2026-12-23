// `npm run dev`: the Vite dev server with a fake Aiven Identity, and the API behind it.
import { spawn } from 'node:child_process';
import { createServer } from 'vite';

import { FAKE_CLIENT_ID } from './fake-identity.js';

const issuer = 'http://localhost:5180/fake-idp';
const email = process.env.DEV_EMAIL ?? 'dev@example.com';

const vite = await createServer();
await vite.listen();
vite.printUrls();
console.log(`  Logged in as ${email} (set DEV_EMAIL to change)\n`);

const api = spawn(process.execPath, ['--watch', 'api/server.js'], {
  stdio: 'inherit',
  env: { ADMIN_EMAILS: 'dev@example.com', ...process.env, OIDC_ISSUER: issuer, OIDC_CLIENT_ID: FAKE_CLIENT_ID, PORT: '5181' },
});

const stop = () => {
  api.kill();
  process.exit();
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
