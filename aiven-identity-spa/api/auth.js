import { createRemoteJWKSet, errors, jwtVerify } from 'jose';

// The ID token that Aiven's proxy adds to each request. Unlike X-Forwarded-User, it is signed.
const TOKEN_HEADER = 'x-auth-request-token';

async function discoverKeys(issuer) {
  const url = `${issuer.replace(/\/$/, '')}/.well-known/openid-configuration`;
  const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  const metadata = await response.json();
  if (metadata.issuer !== issuer) {
    throw new Error(`OIDC_ISSUER is "${issuer}" but the provider calls itself "${metadata.issuer}"`);
  }
  return createRemoteJWKSet(new URL(metadata.jwks_uri));
}

// A bad token is the caller's problem (403). Anything else, such as unreachable keys, is ours (503).
const isBadToken = (error) =>
  error instanceof errors.JOSEError && !['ERR_JOSE_GENERIC', 'ERR_JWKS_TIMEOUT', 'ERR_JWKS_INVALID'].includes(error.code);

/** Express middleware: sets req.user from a verified ID token, or refuses the request. */
export function requireUser({ issuer, clientId, allowedEmailDomains = [], adminEmails = [] }) {
  let keys;

  return async (req, res, next) => {
    if (!issuer || !clientId) {
      return res.status(503).json({ error: 'OIDC_ISSUER and OIDC_CLIENT_ID are not set, so nobody is let in.' });
    }
    const token = req.get(TOKEN_HEADER);
    if (!token) {
      return res.status(403).json({ error: 'No ID token on the request. Is Aiven Identity turned on?' });
    }

    let claims;
    try {
      keys ??= await discoverKeys(issuer);
      ({ payload: claims } = await jwtVerify(token, keys, {
        issuer,
        audience: clientId,
        algorithms: ['EdDSA', 'RS256'],
        requiredClaims: ['sub', 'exp'],
        clockTolerance: 30,
      }));
    } catch (error) {
      console.error('ID token not accepted:', error.message);
      return isBadToken(error)
        ? res.status(403).json({ error: 'The ID token is not valid for this app.' })
        : res.status(503).json({ error: 'Cannot verify ID tokens right now.' });
    }

    const email = typeof claims.email === 'string' ? claims.email.toLowerCase() : null;
    const trustedEmail = claims.email_verified === false ? null : email;

    if (allowedEmailDomains.length > 0) {
      if (!trustedEmail) {
        return res.status(403).json({ error: 'The ID token has no verified email, so its domain cannot be checked.' });
      }
      // Compare the whole domain: endsWith('example.com') would also accept notexample.com.
      if (!allowedEmailDomains.includes(trustedEmail.slice(trustedEmail.lastIndexOf('@') + 1))) {
        return res.status(403).json({ error: `${email} is not in an allowed email domain.` });
      }
    }

    req.user = {
      id: claims.sub,
      email,
      isAdmin: trustedEmail !== null && adminEmails.includes(trustedEmail),
    };
    next();
  };
}

export function requireAdmin(req, res, next) {
  if (!req.user.isAdmin) return res.status(403).json({ error: 'Only admins can do this.' });
  next();
}

/** CSRF protection: the login is a cookie, so only our own pages may send writes. */
export function sameOriginWrites(req, res, next) {
  if (['GET', 'HEAD'].includes(req.method) || req.get('sec-fetch-site') === 'same-origin') return next();
  res.status(403).json({ error: 'Writes must come from this app.' });
}
