import test from 'node:test'; import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {handle, chromeDeps} from '../extension/background.js';
function deps(save = async () => {}) {
  const saved = [], notes = [];
  return {saved, notes, progress: async () => { notes.push({title: 'Saving'}); }, save: async (f) => { saved.push(f); await save(); },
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
  assert.deepEqual(m.permissions, ['contextMenus', 'activeTab', 'identity', 'notifications']);
  assert.deepEqual(m.host_permissions, ['https://www.googleapis.com/*']);
  assert.deepEqual(m.oauth2.scopes, ['https://www.googleapis.com/auth/drive.file']);
  assert.equal(m.content_scripts, undefined);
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
