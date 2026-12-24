import test from 'node:test'; import assert from 'node:assert/strict';
import {saving, saved, failed, view} from '../extension/lib/state.js';
const item = (n) => ({title: `t${n}`, url: `https://a.dev/${n}`});
test('keeps the five newest saves, newest first, one per link', () => {
  let s = {};
  for (const n of [1, 2, 3, 4, 5, 6, 3]) s = saved(s, item(n), {folderId: 'd', email: 'a@b.c'}, 1000);
  assert.deepEqual(s.recent.map((r) => r.title), ['t3', 't6', 't5', 't4', 't2']);
  assert.equal(s.folderId, 'd');
  assert.equal(s.email, 'a@b.c');
});
test('a later save without an email keeps the known one', () => {
  const s = saved(saved({}, item(1), {folderId: 'd', email: 'a@b.c'}, 1), item(2), {folderId: 'd'}, 2);
  assert.equal(s.email, 'a@b.c');
});
test('a page already saved offers to save again', () => {
  const s = saved({}, item(1), {folderId: 'd'}, 1000);
  assert.equal(view(s, 'https://a.dev/1', 2000).button, 'Already saved ✓');
  assert.equal(view(s, 'https://a.dev/9', 2000).button, 'Save this page');
});
test('status says what happened', () => {
  assert.equal(view(saved({}, item(1), {existing: true, updated: false}, 1), '', 2).status, '✓ Already saved: t1');
  assert.equal(view(failed({}, 'offline', 1), '', 2).status, 'Not saved: offline');
  assert.equal(view(saving({}, 'Uploading to Drive', 1), '', 2).status, 'Uploading to Drive…');
  assert.equal(view(saving({}, 'Uploading to Drive', 1), '', 2).busy, true);
});
test('a save that never finished is not shown as running', () => {
  const v = view(saving({}, 'Waiting for Google sign-in', 1000), '', 1000 + 3 * 60_000);
  assert.equal(v.busy, false);
  assert.match(v.status, /did not finish/);
});
