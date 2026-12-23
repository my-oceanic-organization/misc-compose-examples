import { createApp } from './app.js';

const { OIDC_ISSUER, OIDC_CLIENT_ID, ADMIN_EMAILS = '', PORT = '3000' } = process.env;

const app = createApp({
  issuer: OIDC_ISSUER,
  clientId: OIDC_CLIENT_ID,
  adminEmails: ADMIN_EMAILS.split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean),
});

const server = app.listen(Number(PORT), (error) => {
  if (error) throw error;
  console.log(`Listening on port ${PORT}`);
  if (!OIDC_ISSUER || !OIDC_CLIENT_ID) {
    console.warn('OIDC_ISSUER and OIDC_CLIENT_ID are not set: the API refuses every request.');
  }
});

process.on('SIGTERM', () => server.close(() => process.exit(0)));
process.on('SIGINT', () => process.exit(0));
