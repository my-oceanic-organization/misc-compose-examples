export class SessionExpiredError extends Error {}

/** Calls our own API. There is no token to attach: the browser sends the proxy's HttpOnly cookie. */
export async function api(path, { method = 'GET', body } = {}) {
  const response = await fetch(`/api${path}`, {
    method,
    headers: { Accept: 'application/json', ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
  });
  // Only the proxy answers 401. The API itself uses 403, which logging in again would not fix.
  if (response.status === 401) throw new SessionExpiredError('Your session has expired.');
  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error ?? `The API answered ${response.status}.`);
  return data;
}
