import test from 'node:test'; import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {handle, chromeDeps, syncNow} from '../extension/background.js';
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
  assert.equal(d.notes.at(-1).message, 'Something went wrong. Try again.');
});
test('manifest asks for no more than needed', () => {
  const m = JSON.parse(readFileSync(new URL('../extension/manifest.json', import.meta.url)));
  assert.deepEqual(m.permissions, ['contextMenus', 'activeTab', 'scripting', 'identity', 'notifications', 'storage', 'unlimitedStorage', 'alarms', 'sidePanel', 'tabs']);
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
test('each sync step is logged, without the token', async (t) => {
  const lines = [];
  t.mock.method(console, 'log', (...a) => lines.push(a.join(' ')));
  t.mock.method(globalThis, 'fetch', async (url) => new Response(JSON.stringify(
    String(url).includes('about') ? {user: {emailAddress: 'a@x'}} : String(url).includes('upload') ? {id: 'f'} : {files: String(url).includes('folder') ? [{id: 'd'}] : []})));
  const data = {home: 'drive'};
  globalThis.chrome = {
    action: {setTitle() {}},
    storage: {local: {get: async (k) => ({[k]: data[k]}), set: async (o) => Object.assign(data, o)}},
    identity: {getAuthToken: async ({interactive}) => { assert.equal(interactive, false); return {token: 'SECRET'}; }},
  };
  t.after(() => { delete globalThis.chrome; });
  const rows = new Map([['1', {id: '1', name: 'a.md', content: 'x', createdTime: '2026-12-24T00:00:00Z', modifiedTime: 'm', dirty: true}]]);
  await syncNow({all: async () => [...rows.values()], get: async (id) => rows.get(id), put: async (r) => rows.set(r.id, r), delete: async (id) => rows.delete(id), update: async (id, next) => rows.set(id, next(rows.get(id)))});
  const out = lines.join('\n');
  for (const s of ['GET /drive/v3/files', 'POST /upload/drive/v3/files', '200']) assert.ok(out.includes(s), s);
  assert.ok(!out.includes('SECRET'));
  assert.equal(rows.get('1').driveId, 'f');
  assert.equal(data.sync.error, '');
  assert.equal(data.state.folderId, 'd');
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
test('without Drive, saving never asks Google for anything', async (t) => {
  t.mock.method(console, 'log', () => {});
  t.mock.method(globalThis, 'fetch', async () => assert.fail('went online'));
  const data = {home: 'local'}, rows = new Map();
  globalThis.chrome = {
    action: {setTitle() {}},
    storage: {local: {get: async (k) => ({[k]: data[k]}), set: async (o) => Object.assign(data, o)}},
    identity: {getAuthToken: async () => assert.fail('asked Google')},
  };
  t.after(() => { delete globalThis.chrome; });
  const table = {all: async () => [...rows.values()], get: async (id) => rows.get(id), put: async (r) => rows.set(r.id, r), delete: async (id) => rows.delete(id), update: async (id, next) => rows.set(id, next(rows.get(id)))};
  const result = await chromeDeps(table).save({name: 'a.md', content: '---\nurl: "https://a.dev/"\n---\n', url: 'https://a.dev/', text: '', page: ''});
  assert.ok(result.id);
  assert.equal(rows.size, 1);
});
test('nothing syncs while the Google account is unknown', async (t) => {
  t.mock.method(console, 'log', () => {});
  t.mock.method(globalThis, 'fetch', async (url) => { assert.match(String(url), /about/); return new Response('{}'); });
  const data = {home: 'drive'};
  globalThis.chrome = {
    action: {setTitle() {}},
    storage: {local: {get: async (k) => ({[k]: data[k]}), set: async (o) => Object.assign(data, o)}},
    identity: {getAuthToken: async () => ({token: 't'})},
  };
  t.after(() => { delete globalThis.chrome; });
  await syncNow({all: async () => assert.fail('read the saves')});
  assert.match(data.sync.error, /account/);
});
