import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';

import { exportJWK, generateKeyPair, SignJWT } from 'jose';

import { createApp } from './app.js';

const CLIENT_ID = 'this-app';
const servers = [];
let issuer, app, trusted, untrusted;

async function listen(handler) {
  const server = createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  servers.push(server);
  return `http://127.0.0.1:${server.address().port}`;
}

before(async () => {
  trusted = await generateKeyPair('EdDSA');
  untrusted = await generateKeyPair('EdDSA');
  const jwk = { ...(await exportJWK(trusted.publicKey)), kid: 'k1', alg: 'EdDSA' };
  issuer = await listen((req, res) => {
    const body = req.url === '/keys' ? { keys: [jwk] } : { issuer, jwks_uri: `${issuer}/keys` };
    res.setHeader('Content-Type', 'application/json').end(JSON.stringify(body));
  });
  app = await listen(createApp({ issuer, clientId: CLIENT_ID, adminEmails: ['admin@example.com'] }));
});

after(() => servers.forEach((server) => server.close()));

function token({ email = 'user@example.com', claims, key = trusted, iss = issuer, aud = CLIENT_ID, exp = '5m' } = {}) {
  return new SignJWT({ email, ...claims })
    .setProtectedHeader({ alg: 'EdDSA', kid: 'k1' })
    .setSubject(`id-of-${email}`)
    .setIssuer(iss)
    .setAudience(aud)
    .setIssuedAt()
    .setExpirationTime(exp)
    .sign(key.privateKey);
}

const call = (path, { jwt, base = app, headers, ...options } = {}) =>
  fetch(`${base}/api${path}`, {
    ...options,
    headers: { ...(jwt && { 'X-Auth-Request-Token': jwt }), ...headers },
  });

const write = (path, { headers, ...options }) =>
  call(path, {
    ...options,
    headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'same-origin', ...headers },
  });

test('a valid token identifies the user', async () => {
  const response = await call('/me', { jwt: await token() });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    id: 'id-of-user@example.com',
    email: 'user@example.com',
    isAdmin: false,
  });
});

test('X-Forwarded-User alone is not enough', async () => {
  const response = await call('/me', { headers: { 'X-Forwarded-User': 'admin@example.com' } });
  assert.equal(response.status, 403);
});

test('tokens that are not for this app are refused', async () => {
  const bad = {
    'wrong key': await token({ key: untrusted }),
    'wrong issuer': await token({ iss: 'https://evil.example.com' }),
    'another app': await token({ aud: 'other-app' }),
    expired: await token({ exp: '-5m' }),
    garbage: 'not-a-token',
  };
  for (const [name, jwt] of Object.entries(bad)) {
    assert.equal((await call('/me', { jwt })).status, 403, name);
  }
});

test('only allowed email domains get in, when set', async () => {
  const base = await listen(createApp({ issuer, clientId: CLIENT_ID, allowedEmailDomains: ['example.com', 'example.org'] }));
  const status = async (options) => (await call('/me', { base, jwt: await token(options) })).status;

  for (const email of ['user@example.com', 'User@Example.ORG']) {
    assert.equal(await status({ email }), 200, email);
  }
  for (const email of ['a@other.com', 'a@notexample.com', 'a@sub.example.com', 'a@example.com.evil.com', 'example.com@evil.com']) {
    assert.equal(await status({ email }), 403, email);
  }
  assert.equal(await status({ claims: { email: undefined } }), 403, 'no email');
  assert.equal(await status({ claims: { email_verified: false } }), 403, 'unverified email');
});

test('without configuration nobody gets in', async () => {
  const base = await listen(createApp({}));
  assert.equal((await call('/me', { base, jwt: await token() })).status, 503);
});

test('unreachable keys refuse the request, and it recovers by itself', async () => {
  let up = false;
  const jwks = await (await fetch(`${issuer}/keys`)).text();
  const flaky = await listen((req, res) => {
    if (!up) return res.writeHead(500).end();
    res.end(req.url === '/keys' ? jwks : JSON.stringify({ issuer: flaky, jwks_uri: `${flaky}/keys` }));
  });
  const base = await listen(createApp({ issuer: flaky, clientId: CLIENT_ID }));
  const jwt = await token({ iss: flaky });
  assert.equal((await call('/me', { base, jwt })).status, 503);
  up = true;
  assert.equal((await call('/me', { base, jwt })).status, 200);
});

test('users can add notes, only admins can delete them', async () => {
  const user = await token();
  const admin = await token({ email: 'Admin@example.com' });
  const created = await write('/notes', {
    method: 'POST',
    jwt: user,
    body: JSON.stringify({ text: 'hello', author: 'someone-else' }),
  });
  assert.equal(created.status, 201);
  const note = await created.json();
  assert.equal(note.author, 'user@example.com');
  assert.equal((await write(`/notes/${note.id}`, { method: 'DELETE', jwt: user })).status, 403);
  assert.equal((await write(`/notes/${note.id}`, { method: 'DELETE', jwt: admin })).status, 204);
});

test('writes from other sites are refused', async () => {
  const jwt = await token();
  for (const site of ['cross-site', 'same-site', '']) {
    const response = await write('/notes', {
      method: 'POST',
      jwt,
      body: JSON.stringify({ text: 'csrf' }),
      headers: { 'Sec-Fetch-Site': site },
    });
    assert.equal(response.status, 403, site);
  }
});
