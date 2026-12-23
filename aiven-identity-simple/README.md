# aiven-identity-simple

One HTML page that shows what an app on Aiven Runtime is told about its visitor when [Aiven Identity](https://aiven.io/docs/products/runtime/authentication/aiven-identity) protects it. There is no login code and no JavaScript.

## How it works

```
browser ──▶ Aiven's proxy ──▶ this app
              │
              └─ not logged in? redirect to the Aiven login first
```

The proxy runs next to the app and handles the whole login. It then passes each request on with extra HTTP headers:

| Header | Content | Sent when |
| --- | --- | --- |
| `X-Forwarded-User` | The visitor's email | The visitor is logged in |
| `X-Aiven-Access-Token` | A token for calling the Aiven API as the visitor | API scopes are also configured |

A browser can't show the headers its request arrived with, so a purely static file isn't enough. Here [Caddy](https://caddyserver.com/docs/caddyfile/directives/templates) fills them into `site/index.html` as it serves the page. Any backend can do the same by reading the headers.

## Run locally

```bash
podman compose up --build
# or: docker compose up --build
```

Open <http://localhost:8000>. Both headers are missing, because there is no proxy. You can play the proxy yourself:

```bash
curl -H 'X-Forwarded-User: me@example.com' localhost:8000
```

This is also why an app must only trust these headers while Aiven Identity is on: without the proxy, anyone can send them.

## Run on Aiven

1. Deploy this directory's `docker-compose.yml` as a Runtime application. The page is public and says nobody logged in.
2. In the application's authentication settings, click **Add authentication method** and add **Aiven Identity**. This can't be set in the Compose file.
3. Wait for the redeploy and reload. You are sent to log in, and then the page shows your email. Anyone with access to the project can log in.
4. Optional: edit the method and add an API scope such as `projects:read`, then log out and in again. The token appears behind the 👁️ button. API scopes are not available to every user yet.

The buttons only hide secrets from view. They are still in the page source, so don't do this in a real app.

`site/mvp.css` is [MVP.css](https://github.com/andybrewer/mvp) v1.18 (MIT license).
