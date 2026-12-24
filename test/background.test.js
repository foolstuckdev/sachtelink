import test from 'node:test'; import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {handle, chromeDeps} from '../extension/background.js';
function deps(save = async () => {}) {
  const saved = [], notes = [];
  const changes = [];
  return {saved, notes, changes, readPage: async () => '', fetchPost: async () => '', remember: async (change) => { changes.push(change({})); }, progress: async () => { notes.push({title: 'Saving'}); }, save: async (f) => { saved.push(f); await save(); },
    notify: async (title, message) => { notes.push({title, message}); }, now: () => new Date(2026, 11, 24, 12)};
}
test('saves and confirms', async () => {
  const d = deps();
  await handle({pageUrl: 'https://a.dev/'}, {title: 'Guide'}, d);
  assert.equal(d.saved[0].name, '2026-12-24-guide.md');
  assert.match(d.saved[0].content, /# Guide/);
  assert.deepEqual(d.notes, [{title: 'Saving'}, {title: 'Saved to Satchelink', message: 'Guide'}]);
});
test('refused page is reported', async () => {
  const d = deps();
  await handle({pageUrl: 'chrome://extensions'}, {title: 'x'}, d);
  assert.equal(d.saved.length, 0);
  assert.equal(d.notes.at(-1).title, 'Not saved');
});
test('save failure is reported', async () => {
  const d = deps(async () => { throw new Error('sign-in declined'); });
  await handle({pageUrl: 'https://a.dev/'}, {title: 'Guide'}, d);
  assert.equal(d.notes.at(-1).title, 'Not saved');
  assert.match(d.notes.at(-1).message, /sign-in declined/);
});
test('manifest asks for no more than needed', () => {
  const m = JSON.parse(readFileSync(new URL('../extension/manifest.json', import.meta.url)));
  assert.deepEqual(m.permissions, ['contextMenus', 'activeTab', 'scripting', 'identity', 'notifications', 'storage', 'sidePanel', 'tabs']);
  assert.deepEqual(m.host_permissions, ['https://www.googleapis.com/*', 'https://api.firecrawl.dev/*', 'https://www.firecrawl.dev/*', 'https://pbs.twimg.com/*']);
  assert.deepEqual(m.oauth2.scopes, ['https://www.googleapis.com/auth/drive.file']);
  assert.equal(m.content_scripts, undefined);
  assert.equal(m.action.default_popup, undefined);
  assert.equal(m.side_panel.default_path, 'panel.html');
});
test('the badge shows progress, then a tick that clears itself', async (t) => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const badge = [];
  globalThis.chrome = {
    action: {setBadgeText: ({text}) => badge.push(text), setBadgeBackgroundColor() {}, setTitle() {}},
    notifications: {create: async () => {}},
  };
  t.after(() => { delete globalThis.chrome; });
  const d = chromeDeps();
  await d.progress();
  await d.notify('Saved to Satchelink', 'Guide');
  t.mock.timers.tick(5000);
  assert.deepEqual(badge, ['…', '✓', '']);
  await d.notify('Not saved', 'offline');
  t.mock.timers.tick(60000);
  assert.equal(badge.at(-1), '!');
});
test('each step is logged, without the token', async (t) => {
  const lines = [];
  t.mock.method(console, 'log', (...a) => lines.push(a.join(' ')));
  t.mock.method(globalThis, 'fetch', async (url) => new Response(JSON.stringify(
    String(url).includes('upload') ? {id: 'f'} : {files: String(url).includes('folder') ? [{id: 'd'}] : []})));
  globalThis.chrome = {
    action: {setTitle() {}},
    storage: {local: {get: async () => ({}), set: async () => {}}},
    identity: {getAuthToken: async () => ({token: 'SECRET'})},
  };
  t.after(() => { delete globalThis.chrome; });
  await chromeDeps().save({name: 'a.md', content: 'x'});
  const out = lines.join('\n');
  for (const s of ['asking Chrome to sign in', 'signed in', 'GET /drive/v3/files', 'POST /upload/drive/v3/files', '200'])
    assert.ok(out.includes(s), s);
  assert.ok(!out.includes('SECRET'));
});
test('the panel is told how each save ended', async () => {
  const good = deps();
  await handle({pageUrl: 'https://a.dev/'}, {title: 'Guide'}, good);
  assert.equal(good.changes.at(-1).recent[0].title, 'Guide');
  const bad = deps(async () => { throw new Error('offline'); });
  await handle({pageUrl: 'https://a.dev/'}, {title: 'Guide'}, bad);
  assert.equal(bad.changes.at(-1).status.kind, 'failed');
});
test('saving a link a second time says so', async () => {
  const d = deps();
  d.save = async () => ({id: '1', existing: true, updated: false});
  await handle({pageUrl: 'https://a.dev/'}, {title: 'Guide'}, d);
  assert.equal(d.notes.at(-1).message, 'Already saved: Guide');
});
