import test from 'node:test'; import assert from 'node:assert/strict';
import {localStore} from '../extension/lib/local.js';
import {sync} from '../extension/lib/sync.js';
import {parseNote, setNotes} from '../extension/lib/note.js';

const table = () => { const m = new Map(); return {all: async () => [...m.values()].map((r) => ({...r})), get: async (id) => m.has(id) ? {...m.get(id)} : undefined, put: async (r) => { m.set(r.id, {...r}); }, delete: async (id) => { m.delete(id); }, update: async (id, next) => { m.set(id, {...next(m.has(id) ? {...m.get(id)} : undefined)}); }}; };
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
// Runs `during` once, in the middle of a Drive call.
const meanwhile = (d, name, during) => {
  const real = d.local[name];
  d.local[name] = async (...args) => { d.local[name] = real; const out = await real(...args); await during(); return out; };
};
const synced = async (notes) => {
  const local = device(), d = drive();
  const {id} = await local.save(file('https://a.dev/', notes));
  await sync(local, d);
  return {local, d, id};
};

test('typing while another device\'s change arrives keeps both', async () => {
  const {local, d, id} = await synced('base');
  await d.local.update('d1', note('https://a.dev/', 'base\n\nlaptop'));
  meanwhile(d, 'read', () => local.update(id, note('https://a.dev/', 'base\n\ntyped here')));
  await sync(local, d);
  await sync(local, d);
  for (const text of ['laptop', 'typed here']) {
    assert.match(await notesOf(local, id), new RegExp(text));
    assert.match(await notesOf(d.local, 'd1'), new RegExp(text));
  }
});
test('typing during a merged upload neither loses nor repeats anything', async () => {
  const {local, d, id} = await synced('');
  await local.update(id, note('https://a.dev/', 'mine'));
  await d.local.update('d1', note('https://a.dev/', 'laptop'));
  meanwhile(d, 'update', async () => local.update(id, setNotes(await local.read(id), `${await notesOf(local, id)} more`)));
  await sync(local, d);
  await sync(local, d);
  const notes = await notesOf(d.local, 'd1');
  assert.equal(notes, await notesOf(local, id));
  assert.equal(notes, 'laptop\n\nmine more');
});
test('typing during the first sync survives joining the Drive copy', async () => {
  const local = device(), d = drive();
  await d.local.save(file('https://a.dev/', 'in drive'));
  const {id} = await local.save(file('https://a.dev/'));
  meanwhile(d, 'read', () => local.update(id, note('https://a.dev/', 'just typed')));
  await sync(local, d);
  await sync(local, d);
  assert.equal(await notesOf(local, id), 'in drive\n\njust typed');
  assert.equal(await notesOf(d.local, 'd1'), 'in drive\n\njust typed');
});
test('clearing notes here is not undone by an unrelated change in Drive', async () => {
  const {local, d, id} = await synced('old');
  await local.update(id, note('https://a.dev/', ''));
  d.files.get('d1').modifiedTime = 'touched';
  await sync(local, d);
  assert.equal(await notesOf(d.local, 'd1'), '');
});
test('a passing Drive error after Undo does not upload a second copy', async () => {
  const {local, d, id} = await synced();
  await local.trash(id);
  await sync(local, d);
  await local.restore(id);
  const real = d.local.update;
  d.local.update = async () => { throw new Error('Google Drive: 503'); };
  await assert.rejects(sync(local, d), /503/);
  d.local.update = real;
  await sync(local, d);
  assert.equal(d.files.size, 1);
  assert.equal((await local.list()).length, 1);
});
test('one save that keeps failing does not stop the others', async () => {
  const local = device(), d = drive(), real = d.local.save;
  await local.save(file('https://bad.dev/'));
  await local.save(file('https://good.dev/'));
  await local.save(file('https://fine.dev/'));
  d.local.save = async (f) => { if (f.content.includes('bad.dev')) throw new Error('Google Drive: 403'); return real(f); };
  await assert.rejects(sync(local, d), /403/);
  assert.equal(d.files.size, 2);
});
test('one file that cannot be read does not hold back the rest', async () => {
  const local = device(), d = drive(), real = d.local.read;
  for (const url of ['https://a.dev/', 'https://b.dev/', 'https://c.dev/']) await d.local.save(file(url));
  d.local.read = async (id) => { if (id === 'd2') throw new Error('Google Drive: 429'); return real(id); };
  await assert.rejects(sync(local, d), (error) => error.changed === true && /429/.test(error.message));
  assert.equal((await local.list()).length, 2);
});
test('a list that still shows a trashed file does not bring the save back', async () => {
  const {local, d, id} = await synced();
  await local.trash(id);
  await sync(local, d);
  const real = d.local.list;
  d.local.list = async () => [...d.files].map(([key, f]) => ({id: key, ...f}));
  await sync(local, d);
  d.local.list = real;
  assert.deepEqual(await local.list(), []);
});
