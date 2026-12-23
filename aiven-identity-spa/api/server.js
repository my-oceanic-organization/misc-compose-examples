import { createApp } from './app.js';

const { OIDC_ISSUER, OIDC_CLIENT_ID, ALLOWED_EMAIL_DOMAINS, ADMIN_EMAILS, PORT = '3000' } = process.env;

const parseList = (value = '') =>
  value
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);

const app = createApp({
  issuer: OIDC_ISSUER,
  clientId: OIDC_CLIENT_ID,
  // "@example.com" works too.
  allowedEmailDomains: parseList(ALLOWED_EMAIL_DOMAINS).map((domain) => domain.replace(/^@/, '')),
  adminEmails: parseList(ADMIN_EMAILS),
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
