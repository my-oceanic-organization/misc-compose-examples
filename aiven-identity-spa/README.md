# aiven-identity-spa

A React SPA and a Node.js API in one container, protected by [Aiven Identity](https://aiven.io/docs/products/runtime/authentication/aiven-identity). Everyone who can log in can read and add notes. Only admins can delete them.

For the bare minimum demonstration of Aiven Identity, see [aiven-identity-simple](../aiven-identity-simple).

## How it works

```
browser ──▶ Aiven's proxy ──▶ Node.js ──┬─ /api/*  checks the ID token, then answers
              │                         └─ /*      the built SPA
              └─ not logged in? redirect to the Aiven login first
```

The proxy handles the login and keeps the session in an `HttpOnly` cookie, so the SPA never sees a token. It adds these headers to the requests it passes on:

| Header | Content |
| --- | --- |
| `X-Forwarded-User` | The visitor's email, as plain text |
| `X-Auth-Request-Token` | The visitor's ID token, signed by the login provider |

### The proxy is not the only check

The API ignores `X-Forwarded-User`, because anyone could send it if protection were turned off. It verifies the ID token's signature, issuer, audience and expiry instead ([`api/auth.js`](api/auth.js)). Without a valid token, or without configuration, it refuses the request.

This does not help against a stolen session or a compromised login provider: both come with valid tokens.

`X-Auth-Request-Token` comes from the proxy's current implementation and isn't in Aiven's documentation. If it ever disappears, the API refuses everyone rather than letting everyone in.

## Run locally

```bash
npm install
npm run dev
```

Open <http://localhost:5180>. You are logged in as `dev@example.com`, an admin. To be a regular user:

```bash
DEV_EMAIL=someone@example.com npm run dev
```

There is no proxy locally, so [`dev/fake-identity.js`](dev/fake-identity.js) plays its part and signs real tokens with a throwaway key. The API has no "skip login" switch that could end up in production.

To see an expired session, open <http://localhost:5180>, run `fetch('/fake-idp/expire')` in the browser console and add a note.

Run the API's tests with `npm test`.

`podman compose up --build` runs the production container on <http://localhost:3000>. The page opens but the API refuses every request, as it should without Aiven Identity.

## Run on Aiven

1. Deploy this directory's `docker-compose.yml` as a Runtime application. The page is public, but the API refuses every request.
2. In the application's authentication settings, click **Add authentication method** and add **Aiven Identity**. This can't be set in the Compose file. Wait for the redeploy.
3. Find the issuer and client ID in the login redirect:

   ```bash
   curl -s -o /dev/null -w '%{redirect_url}\n' -H 'Accept: text/html' https://YOUR-APP-URL/
   # https://ISSUER/authorize?client_id=CLIENT_ID&...
   ```

4. Set these environment variables on the application and wait for the redeploy:

   | Variable | Value |
   | --- | --- |
   | `OIDC_ISSUER` | The redirect URL up to, but not including, `/authorize` |
   | `OIDC_CLIENT_ID` | The `client_id` parameter |
   | `ALLOWED_EMAIL_DOMAINS` | Optional. Comma-separated email domains that may use the app, such as `example.com`. Subdomains don't count. If empty, everyone who can log in may use it |
   | `ADMIN_EMAILS` | Comma-separated emails that may delete notes |

5. Open the application and log in.

Notes are kept in memory, so they disappear on every redeploy.

## Limitations of Aiven Identity

| Limitation | What to do about it |
| --- | --- |
| Every HTTP port of the application is protected | Put public pages, webhooks and external health checks in another application |
| Only browsers can log in. The proxy removes the `Authorization` header, so scripts, mobile apps and other services can't use a token | Give them a separate application with its own authentication |
| Any organization member with sufficient access to the project gets in | Check the email domain and roles in the API, as `ALLOWED_EMAIL_DOMAINS` and `ADMIN_EMAILS` do here |
| Removing someone's access isn't instant | They can stay in until their session's token expires. Keep your own block list if that is too slow |
| `fetch` can't follow the login redirect. It gets a 401 when the session expires | Reload the page, as the **Log in again** button does |
| The session is a cookie, so other sites can try to send writes (CSRF) | Refuse writes from other origins, as `sameOriginWrites` does here |
| WebSocket and server-sent event requests carry no ID token | Issue a short-lived ticket from a normal API route and check it when the stream opens |
| `/favicon` and everything below it, and `/favicon.*`, are always public | Don't serve anything private there |
| Anyone who can edit the service can turn protection off | Verify the token in the API, as here |

It suits internal tools and admin panels. It doesn't suit products where customers sign up.

## What if the UI is deployed separately?

For example on Cloudflare Pages, or as a second Runtime application. The login session then belongs to the API's hostname only, and the browser treats the two as different origins:

| Setup | Reads | JSON writes |
| --- | --- | --- |
| Unrelated domains, such as `my-app.pages.dev` and the API's `aiven.app` address | ❌ The browser doesn't send the session cookie (`SameSite=Lax`) | ❌ |
| Same parent domain, such as `app.example.com` and `api.example.com` | ✅ If the API allows the UI's origin with credentials (CORS) | ❌ |

JSON writes fail because the browser first sends an `OPTIONS` request without cookies. The proxy answers it with a 401 before the API sees it. An expired session also looks like a network error, because the proxy's 401 has no CORS headers.

Forwarding `/api` through the UI's host doesn't help: the login still returns to the API's own hostname, and the cookie is set there.

### Workarounds

1. **Serve only the assets elsewhere.** This application keeps serving `index.html` and `/api`, and the JavaScript and CSS load from the CDN (Vite's [`base`](https://vite.dev/config/shared-options.html#base) option). The browser stays on one origin, so everything keeps working. The CDN must allow this origin with CORS, the assets are public, and `index.html` has to be redeployed with each UI release.
2. **Do the login yourself.** Leave the API's authentication off in Aiven, log users in with your own provider, such as Auth0 or Okta, and verify bearer tokens in the API. This is the usual design for a separate SPA. The API is then reachable by anyone, and its own check is the only one.

If you don't need separate deployments, one container as in this example is the simplest option.

## Next.js

The same rules apply, since a Next.js app is also one origin. Verify the token in every route handler, server action and server component that reads private data, not only in middleware. Don't let pages with user data be prerendered or cached.
