import test from 'node:test'; import assert from 'node:assert/strict';
import {localStore} from '../extension/lib/local.js';
import {sync} from '../extension/lib/sync.js';
import {parseNote, setNotes} from '../extension/lib/note.js';

const table = () => { const m = new Map(); return {all: async () => [...m.values()].map((r) => ({...r})), get: async (id) => m.has(id) ? {...m.get(id)} : undefined, put: async (r) => { m.set(r.id, {...r}); }, delete: async (id) => { m.delete(id); }}; };
let clock = Date.parse('2026-12-24T10:00:00Z');
const tick = () => new Date(clock += 1000);
// Drive, as far as sync can tell.
function drive() {
  const files = new Map(); let n = 0; const calls = [];
  const set = (id, fields) => { files.set(id, {...files.get(id), ...fields, modifiedTime: tick().toISOString()}); return {modifiedTime: files.get(id).modifiedTime}; };
  return {files, calls, local: {
    list: async () => [...files.entries()].filter(([, f]) => !f.trashed).map(([id, f]) => ({id, ...f})),
    read: async (id) => files.get(id).content,
    save: async ({name, content, createdTime}) => { const id = `d${++n}`; calls.push('create'); return {id, ...set(id, {name, content, createdTime})}; },
    update: async (id, content) => { calls.push('update'); return set(id, {content}); },
    trash: async (id) => { calls.push('trash'); set(id, {trashed: true}); },
    isTrashed: async (id) => files.get(id)?.trashed === true,
    restore: async (id) => { calls.push('restore'); set(id, {trashed: false}); },
  }};
}
const note = (url, notes = '') => setNotes(`---\ntitle: "T"\nurl: "${url}"\n---\n`, notes);
const file = (url, notes) => ({name: 'a.md', content: note(url, notes)});
const notesOf = async (store, id) => parseNote(await store.read(id)).notes;
const device = () => localStore(table(), tick);

test('create, change, delete and undo all reach Drive', async () => {
  const local = device(), d = drive();
  const {id} = await local.save(file('https://a.dev/'));
  await sync(local, d);
  assert.deepEqual(d.calls, ['create']);
  await sync(local, d);
  assert.deepEqual(d.calls, ['create'], 'nothing changed, nothing sent');
  await local.update(id, note('https://a.dev/', 'why'));
  await sync(local, d);
  assert.equal(await notesOf(d.local, 'd1'), 'why');
  await local.trash(id);
  await sync(local, d);
  assert.equal(d.files.get('d1').trashed, true);
  assert.deepEqual(await local.list(), []);
  await local.restore(id);
  await sync(local, d);
  assert.equal(d.files.get('d1').trashed, false);
});
test('saves made elsewhere arrive, and their changes and deletions follow', async () => {
  const local = device(), d = drive();
  await d.local.save(file('https://b.dev/', 'from laptop'));
  assert.equal((await sync(local, d)).changed, true);
  const [here] = await local.list();
  assert.equal(await notesOf(local, here.id), 'from laptop');
  await d.local.update('d1', note('https://b.dev/', 'edited'));
  await sync(local, d);
  assert.equal(await notesOf(local, here.id), 'edited');
  await d.local.trash('d1');
  await sync(local, d);
  assert.deepEqual(await local.list(), []);
  d.files.get('d1').trashed = false; // Taken back out of the trash in Drive.
  await sync(local, d);
  assert.equal((await local.list()).length, 1);
});
test('edits on both sides are both kept', async () => {
  const local = device(), d = drive();
  const {id} = await local.save(file('https://a.dev/'));
  await sync(local, d);
  await local.update(id, note('https://a.dev/', 'mine'));
  await d.local.update('d1', note('https://a.dev/', 'theirs'));
  await sync(local, d);
  assert.equal(await notesOf(local, id), 'theirs\n\nmine');
  assert.equal(await notesOf(d.local, 'd1'), 'theirs\n\nmine');
});
test('a link already in Drive is joined, not doubled', async () => {
  const local = device(), d = drive();
  await d.local.save(file('https://a.dev/', 'old'));
  const {id} = await local.save(file('https://a.dev/', 'new'));
  await sync(local, d);
  assert.equal((await local.list()).length, 1);
  assert.equal(d.files.size, 1);
  assert.equal(await notesOf(local, id), 'old\n\nnew');
});
test('a failed upload stays waiting and is sent next time', async () => {
  const local = device(), d = drive(), real = d.local.save;
  await local.save(file('https://a.dev/'));
  d.local.save = async () => { throw new Error('offline'); };
  await assert.rejects(sync(local, d), /offline/);
  d.local.save = real;
  await sync(local, d);
  assert.equal(d.files.size, 1);
});
test('an edit made while uploading is not lost', async () => {
  const local = device(), d = drive(), real = d.local.save;
  const {id} = await local.save(file('https://a.dev/'));
  d.local.save = async (f) => { const out = await real(f); await local.update(id, note('https://a.dev/', 'typed meanwhile')); return out; };
  await sync(local, d);
  d.local.save = real;
  await sync(local, d);
  assert.equal(await notesOf(d.local, 'd1'), 'typed meanwhile');
  assert.equal(d.files.size, 1);
});
test('a different Google account gets the saves again, and nothing here is dropped', async () => {
  const local = device();
  await local.save(file('https://a.dev/'));
  await sync(local, drive());
  await local.forgetRemote();
  const other = drive();
  await sync(local, other);
  assert.equal(other.files.size, 1);
  assert.equal((await local.list()).length, 1);
});
test('a file that is only missing from the list is not deleted here', async () => {
  const local = device(), d = drive();
  await local.save(file('https://a.dev/'));
  await sync(local, d);
  d.files.clear(); // Another sign-in, or a list that came back short.
  await sync(local, d);
  assert.equal((await local.list()).length, 1);
});
