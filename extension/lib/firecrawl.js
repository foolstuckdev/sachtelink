// Signing in to Firecrawl (OAuth with PKCE, no secret). A pasted API key still works.
const HOME = 'https://www.firecrawl.dev/api/oauth';
const API = 'https://api.firecrawl.dev/';
const CLIENT_ID = 'dyn_be3f73d1524748c3b1b10a351e849c5c'; // Public: names this app, grants nothing.

const base64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));
const form = (fields) => ({method: 'POST', signal: AbortSignal.timeout(30_000), headers: {'Content-Type': 'application/x-www-form-urlencoded'}, body: new URLSearchParams(fields).toString()});

async function exchange(fields, {storage, fetch, now = Date.now}) {
  const res = await fetch(`${HOME}/token`, form({...fields, client_id: CLIENT_ID}));
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) {
    const error = new Error(`Firecrawl sign-in: ${res.status} ${body.error ?? res.statusText}`);
    error.code = body.error;
    throw error;
  }
  const auth = {access: body.access_token, refresh: body.refresh_token, expires: now() + body.expires_in * 1000};
  await storage.set({firecrawlAuth: auth}); // Refresh tokens work once: keep the new one at once.
  return auth;
}

export async function connect({launch, redirectUri, ...deps}) {
  const verifier = random();
  const state = random();
  const challenge = base64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const query = new URLSearchParams({
    response_type: 'code', client_id: CLIENT_ID, redirect_uri: redirectUri, state,
    code_challenge: challenge, code_challenge_method: 'S256',
    scope: 'firecrawl:global offline_access', resource: API,
  });
  const reply = new URL(await launch(`${HOME}/authorize?${query}`)).searchParams;
  if (reply.get('state') !== state) throw new Error('Firecrawl sign-in: the reply did not match the request.');
  if (!reply.get('code')) throw new Error(`Firecrawl sign-in: ${reply.get('error') ?? 'no code came back'}`);
  await exchange({grant_type: 'authorization_code', code: reply.get('code'), code_verifier: verifier, redirect_uri: redirectUri, resource: API}, deps);
}

// One renewal at a time: using a refresh token twice makes Firecrawl drop the connection.
let renewing;
async function renew(deps) {
  renewing ??= (async () => {
    const {firecrawlAuth} = await deps.storage.get('firecrawlAuth');
    try {
      return (await exchange({grant_type: 'refresh_token', refresh_token: firecrawlAuth.refresh}, deps)).access;
    } catch (error) {
      if (error.code !== 'invalid_grant') throw error;
      await deps.storage.remove('firecrawlAuth');
      throw new Error('Firecrawl sign-in ended. Connect Firecrawl again in the panel.');
    }
  })().finally(() => { renewing = undefined; });
  return renewing;
}

export async function credential(deps) {
  const {firecrawlAuth: auth} = await deps.storage.get('firecrawlAuth');
  if (!auth) return (await deps.storage.get('firecrawlKey')).firecrawlKey;
  return (deps.now ?? Date.now)() < auth.expires - 60_000 ? auth.access : renew(deps);
}

// Runs work(key), renewing once if Firecrawl rejects a signed-in token.
export async function withCredential(deps, work) {
  const key = await credential(deps);
  if (!key) return undefined;
  try {
    return await work(key);
  } catch (error) {
    const {firecrawlAuth} = await deps.storage.get('firecrawlAuth');
    if (!firecrawlAuth || !/Firecrawl: 401/.test(error.message)) throw error;
    return work(await renew(deps));
  }
}

export async function disconnect({storage, fetch}) {
  const {firecrawlAuth} = await storage.get('firecrawlAuth');
  // Forgotten here even if the revoke call cannot get through.
  if (firecrawlAuth) await fetch(`${HOME}/revoke`, form({token: firecrawlAuth.refresh})).catch(() => {});
  await storage.remove(['firecrawlAuth', 'firecrawlKey']);
}
