import { exportJWK, generateKeyPair, SignJWT } from 'jose';

export const FAKE_CLIENT_ID = 'local-dev';

/**
 * Vite plugin that plays both Reef and Aiven's proxy during `npm run dev`.
 *
 * It signs real tokens with a throwaway key, so the API runs its normal checks and needs no
 * "skip login" switch that could end up in production.
 */
export function fakeIdentity({ issuer, email }) {
  let loggedIn = true;

  return {
    name: 'fake-identity',
    apply: 'serve',
    async configureServer(server) {
      const { publicKey, privateKey } = await generateKeyPair('EdDSA');
      const jwk = { ...(await exportJWK(publicKey)), kid: 'dev', alg: 'EdDSA' };
      const sign = () =>
        new SignJWT({ email })
          .setProtectedHeader({ alg: 'EdDSA', kid: 'dev' })
          .setSubject('local-user')
          .setIssuer(issuer)
          .setAudience(FAKE_CLIENT_ID)
          .setIssuedAt()
          .setExpirationTime('5m')
          .sign(privateKey);

      const json = (res, status, body) => {
        res.statusCode = status;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(body));
      };

      server.middlewares.use(async (req, res, next) => {
        const { pathname } = new URL(req.url, 'http://localhost');
        if (pathname === '/fake-idp/.well-known/openid-configuration') {
          return json(res, 200, { issuer, jwks_uri: `${issuer}/keys` });
        }
        if (pathname === '/fake-idp/keys') return json(res, 200, { keys: [jwk] });
        if (pathname === '/fake-idp/expire') {
          loggedIn = false;
          return json(res, 200, { expired: true });
        }
        if (pathname === '/oauth2/logout') {
          loggedIn = false;
          res.writeHead(302, { Location: '/' });
          return res.end();
        }
        // Like the real proxy: opening a page logs you in, a fetch without a session gets a 401.
        if (req.headers['sec-fetch-mode'] === 'navigate') loggedIn = true;
        if (pathname.startsWith('/api/')) {
          if (!loggedIn) return json(res, 401, { error: 'Authentication required' });
          req.headers['x-forwarded-user'] = email;
          req.headers['x-auth-request-token'] = await sign();
        }
        next();
      });
    },
  };
}
