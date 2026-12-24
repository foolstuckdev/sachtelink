import test from 'node:test'; import assert from 'node:assert/strict';
import {homeOf, signOut} from '../extension/lib/home.js';
import {deviceStore} from '../extension/lib/local.js';
import {announcement} from '../extension/lib/ui.js';

const storage = (data) => ({data, get: async (k) => Object.fromEntries([k].flat().map((x) => [x, data[x]])), set: async (o) => Object.assign(data, o)});

test('signing out forgets the grant and asks where saves should go again', async () => {
  const s = storage({home: 'drive', syncAccount: 'a@x', sync: {error: 'old'}});
  const done = [];
  await signOut(s, {getAuthToken: async () => ({token: 't k'}), clearAllCachedAuthTokens: async () => done.push('cleared')}, async (url) => done.push(url));
  assert.deepEqual(done, ['https://accounts.google.com/o/oauth2/revoke?token=t%20k', 'cleared']);
  assert.equal(s.data.home, 'out');
  assert.equal(s.data.syncAccount, 'a@x', 'your saves stay on this device');
  assert.equal(await homeOf(s, async () => 'still-works'), undefined);
});
test('signing out works offline and when already signed out', async () => {
  const s = storage({home: 'drive'});
  await signOut(s, {getAuthToken: async () => { throw new Error('not signed in'); }, clearAllCachedAuthTokens: async () => {}}, async () => { throw new Error('offline'); });
  assert.equal(s.data.home, 'out');
});
test('a delete made while signed out is held, like any made with sync off', async (t) => {
  const rows = new Map([['1', {id: '1', account: 'a@x', driveId: 'd1', content: '', createdTime: '2026', modifiedTime: '2026'}]]);
  globalThis.chrome = {storage: {local: storage({home: 'out', syncAccount: 'a@x'})}};
  t.after(() => { delete globalThis.chrome; });
  const store = deviceStore({all: async () => [...rows.values()], update: async (id, next) => rows.set(id, next(rows.get(id)))});
  await store.trash('1');
  assert.equal(await store.held(), 1);
});
test('each save is announced once, briefly', () => {
  const status = (kind, text, at) => ({status: {kind, text, at}});
  assert.deepEqual(announcement(undefined, status('saved', 'Saved: A very long title', 1)), {text: 'Saved'});
  assert.deepEqual(announcement(status('saving', 'x', 1), status('saved', 'Already saved: T', 1)), {text: 'Already saved'});
  assert.deepEqual(announcement(status('saving', 'x', 1), status('failed', 'Failed to fetch', 2)), {text: 'Not saved. No connection.', retry: true});
  assert.equal(announcement(status('saved', 'Saved: T', 1), status('saved', 'Saved: T', 1)), undefined);
  assert.equal(announcement(undefined, status('saving', 'x', 1)), undefined);
});
