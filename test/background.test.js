import test from 'node:test'; import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {handle} from '../extension/background.js';
function deps(save = async () => {}) {
  const saved = [], notes = [];
  return {saved, notes, save: async (f) => { saved.push(f); await save(); },
    notify: async (title, message) => { notes.push({title, message}); }, now: () => new Date(2026, 11, 24, 12)};
}
test('saves and confirms', async () => {
  const d = deps();
  await handle({pageUrl: 'https://a.dev/'}, {title: 'Guide'}, d);
  assert.equal(d.saved[0].name, '2026-12-24-guide.md');
  assert.match(d.saved[0].content, /# Guide/);
  assert.deepEqual(d.notes, [{title: 'Saved to Satchelink', message: 'Guide'}]);
});
test('refused page is reported', async () => {
  const d = deps();
  await handle({pageUrl: 'chrome://extensions'}, {title: 'x'}, d);
  assert.equal(d.saved.length, 0);
  assert.equal(d.notes[0].title, 'Not saved');
});
test('save failure is reported', async () => {
  const d = deps(async () => { throw new Error('sign-in declined'); });
  await handle({pageUrl: 'https://a.dev/'}, {title: 'Guide'}, d);
  assert.equal(d.notes[0].title, 'Not saved');
  assert.match(d.notes[0].message, /sign-in declined/);
});
test('manifest asks for no more than needed', () => {
  const m = JSON.parse(readFileSync(new URL('../extension/manifest.json', import.meta.url)));
  assert.deepEqual(m.permissions, ['contextMenus', 'activeTab', 'identity', 'notifications']);
  assert.deepEqual(m.host_permissions, ['https://www.googleapis.com/*']);
  assert.deepEqual(m.oauth2.scopes, ['https://www.googleapis.com/auth/drive.file']);
  assert.equal(m.content_scripts, undefined);
});
