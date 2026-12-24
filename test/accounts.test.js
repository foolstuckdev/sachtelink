import test from 'node:test'; import assert from 'node:assert/strict';
import {localStore} from '../extension/lib/local.js';
import {sync} from '../extension/lib/sync.js';

const table = () => { const m = new Map(); return {all: async () => [...m.values()].map((r) => ({...r})), get: async (id) => m.has(id) ? {...m.get(id)} : undefined, put: async (r) => { m.set(r.id, {...r}); }, delete: async (id) => { m.delete(id); }, update: async (id, next) => { m.set(id, {...next(m.has(id) ? {...m.get(id)} : undefined)}); }}; };
let clock = Date.parse('2026-12-25T10:00:00Z');
const tick = () => new Date(clock += 1000);
function drive() {
  const files = new Map(); let n = 0;
  const set = (id, fields) => { files.set(id, {...files.get(id), ...fields, modifiedTime: tick().toISOString()}); return {modifiedTime: files.get(id).modifiedTime}; };
  const live = () => [...files].filter(([, f]) => !f.trashed);
  return {files, live, local: {
    list: async () => live().map(([id, f]) => ({id, ...f})),
    read: async (id) => files.get(id).content,
    save: async (f) => { const id = `d${++n}`; return {id, ...set(id, f)}; },
    update: async (id, content) => set(id, {content}),
    trash: async (id) => { set(id, {trashed: true}); },
    restore: async (id) => { set(id, {trashed: false}); },
    isTrashed: async (id) => files.get(id)?.trashed === true,
  }};
}
const file = (url) => ({name: 'a.md', content: `---\nurl: "${url}"\n---\n`});
const device = () => { const now = {}; return {now, local: localStore(table(), tick, async () => now)}; };
const connect = async (d, account, remote) => { d.now.account = account; d.now.paused = false; await d.local.claim(); await sync(d.local, remote); };

test('each account sees only its own saves, and nothing is copied across', async () => {
  const d = device(), a = drive(), b = drive();
  await d.local.save(file('https://first.dev/'));
  await connect(d, 'a@x', a);
  assert.equal(a.files.size, 1, 'saves made before signing in go to the first account');
  await connect(d, 'b@x', b);
  assert.equal(b.files.size, 0);
  assert.deepEqual(await d.local.list(), []);
  await d.local.save(file('https://second.dev/'));
  await connect(d, 'b@x', b);
  assert.equal((await d.local.list()).length, 1);
  await connect(d, 'a@x', a);
  assert.equal((await d.local.list()).length, 1);
  assert.equal(a.files.size, 1);
});
test('a delete on one account stays deleted after visiting another', async () => {
  const d = device(), a = drive();
  const {id} = await d.local.save(file('https://a.dev/'));
  await connect(d, 'a@x', a);
  await d.local.trash(id);
  await connect(d, 'a@x', a);
  await connect(d, 'b@x', drive());
  await connect(d, 'a@x', a);
  assert.deepEqual(await d.local.list(), []);
  assert.equal(a.live().length, 0);
});
async function deletedWhileStopped() {
  const d = device(), a = drive();
  const {id} = await d.local.save(file('https://a.dev/'));
  await connect(d, 'a@x', a);
  d.now.paused = true;
  await d.local.trash(id);
  await connect(d, 'a@x', a);
  return {d, a, id};
}
test('a delete made while sync was off waits to be asked about', async () => {
  const {d, a} = await deletedWhileStopped();
  assert.equal(a.live().length, 1);
  assert.deepEqual(await d.local.list(), []);
  assert.equal(await d.local.held(), 1);
});
test('keeping brings the save back and leaves Drive alone', async () => {
  const {d, a} = await deletedWhileStopped();
  await d.local.release(false);
  await sync(d.local, a);
  assert.equal(a.live().length, 1);
  assert.equal((await d.local.list()).length, 1);
  assert.equal(await d.local.held(), 0);
});
test('deleting sends it to the Drive trash', async () => {
  const {d, a} = await deletedWhileStopped();
  await d.local.release(true);
  await sync(d.local, a);
  assert.equal(a.live().length, 0);
  assert.deepEqual(await d.local.list(), []);
});
test('undo, or a delete that already happened in Drive, leaves nothing to ask', async () => {
  const one = await deletedWhileStopped();
  await one.d.local.restore(one.id);
  assert.equal(await one.d.local.held(), 0);
  const two = await deletedWhileStopped();
  await two.a.local.trash('d1');
  await sync(two.d.local, two.a);
  assert.equal(await two.d.local.held(), 0);
});
test('counts what is still waiting to reach Drive', async () => {
  const d = device(), a = drive();
  const {id} = await d.local.save(file('https://a.dev/'));
  d.now.account = 'a@x';
  await d.local.claim();
  assert.equal(await d.local.pending(), 1);
  await sync(d.local, a);
  assert.equal(await d.local.pending(), 0);
  await d.local.trash(id);
  assert.equal(await d.local.pending(), 1);
});
