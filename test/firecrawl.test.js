import test from 'node:test'; import assert from 'node:assert/strict';
import {connect, credential, disconnect, withCredential} from '../extension/lib/firecrawl.js';
function store(data = {}) {
  return {data, get: async (k) => ({[k]: data[k]}), set: async (o) => { Object.assign(data, o); }, remove: async (k) => { for (const x of [k].flat()) delete data[x]; }};
}
const tokens = (n) => new Response(JSON.stringify({access_token: `fco_${n}`, refresh_token: `fcr_${n}`, expires_in: 3600}));
const redirectUri = 'https://abc.chromiumapp.org/';
test('signs in with PKCE and keeps the tokens', async () => {
  const s = store(), sent = [];
  let asked;
  await connect({storage: s, redirectUri, now: () => 1000,
    launch: async (url) => { asked = new URL(url); return `${redirectUri}?code=c1&state=${asked.searchParams.get('state')}`; },
    fetch: async (url, init) => { sent.push({url, body: init.body}); return tokens(1); }});
  assert.equal(asked.origin + asked.pathname, 'https://www.firecrawl.dev/api/oauth/authorize');
  assert.equal(asked.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(asked.searchParams.get('redirect_uri'), redirectUri);
  const form = new URLSearchParams(sent[0].body);
  assert.equal(form.get('code'), 'c1');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(form.get('code_verifier')));
  assert.equal(asked.searchParams.get('code_challenge'), Buffer.from(digest).toString('base64url'));
  assert.deepEqual(s.data.firecrawlAuth, {access: 'fco_1', refresh: 'fcr_1', expires: 3_601_000});
});
test('a reply that is not ours is rejected', async () => {
  const s = store();
  await assert.rejects(connect({storage: s, redirectUri, launch: async () => `${redirectUri}?code=c&state=other`, fetch: async () => assert.fail()}), /did not match/);
  await assert.rejects(connect({storage: s, redirectUri, launch: async (u) => `${redirectUri}?error=access_denied&state=${new URL(u).searchParams.get('state')}`, fetch: async () => assert.fail()}), /access_denied/);
  assert.equal(s.data.firecrawlAuth, undefined);
});
test('a fresh token is used as it is, a pasted key when not connected', async () => {
  assert.equal(await credential({storage: store({firecrawlAuth: {access: 'a', refresh: 'r', expires: 10_000_000}}), now: () => 0, fetch: async () => assert.fail()}), 'a');
  assert.equal(await credential({storage: store({firecrawlKey: 'fc-k'})}), 'fc-k');
  assert.equal(await credential({storage: store()}), undefined);
});
test('two saves at once renew only once, and keep the new refresh token', async () => {
  const s = store({firecrawlAuth: {access: 'old', refresh: 'fcr_0', expires: 0}});
  let calls = 0;
  const deps = {storage: s, now: () => 1000, fetch: async () => { calls++; return tokens(2); }};
  assert.deepEqual(await Promise.all([credential(deps), credential(deps)]), ['fco_2', 'fco_2']);
  assert.equal(calls, 1);
  assert.equal(s.data.firecrawlAuth.refresh, 'fcr_2');
});
test('a refused renewal forgets the sign-in and says to connect again', async () => {
  const s = store({firecrawlAuth: {access: 'old', refresh: 'used', expires: 0}});
  await assert.rejects(credential({storage: s, now: () => 1000, fetch: async () => new Response('{"error":"invalid_grant"}', {status: 400})}), /Connect Firecrawl again/);
  assert.equal(s.data.firecrawlAuth, undefined);
});
test('a passing server error keeps the sign-in', async () => {
  const s = store({firecrawlAuth: {access: 'old', refresh: 'r', expires: 0}});
  await assert.rejects(credential({storage: s, now: () => 1000, fetch: async () => new Response('{}', {status: 503})}), /503/);
  assert.equal(s.data.firecrawlAuth.refresh, 'r');
});
test('a rejected token is renewed once', async () => {
  const s = store({firecrawlAuth: {access: 'old', refresh: 'r', expires: 10_000_000}});
  const used = [];
  const out = await withCredential({storage: s, now: () => 0, fetch: async () => tokens(3)}, async (key) => {
    used.push(key);
    if (key === 'old') throw new Error('Firecrawl: 401 Unauthorized');
    return 'text';
  });
  assert.equal(out, 'text');
  assert.deepEqual(used, ['old', 'fco_3']);
});
test('disconnecting revokes and forgets', async () => {
  const s = store({firecrawlAuth: {refresh: 'r'}, firecrawlKey: 'k'});
  let form;
  await disconnect({storage: s, fetch: async (url, init) => { form = new URLSearchParams(init.body); return new Response(''); }});
  assert.equal(form.get('token'), 'r');
  assert.deepEqual(s.data, {});
});
test('not connected is told apart from a post with no text', async () => {
  assert.equal(await withCredential({storage: store()}, async () => assert.fail()), undefined);
});
