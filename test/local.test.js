import test from 'node:test'; import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {localStore} from '../extension/lib/local.js';
import {listSaves, readSave} from '../extension/lib/store.js';
import {saveNote, describe} from '../extension/lib/library.js';
import {homeOf} from '../extension/lib/home.js';
import {parseNote} from '../extension/lib/note.js';

const table = () => { const m = new Map(); return {all: async () => [...m.values()], get: async (id) => m.get(id), put: async (r) => { m.set(r.id, r); }, delete: async (id) => { m.delete(id); }, update: async (id, next) => { m.set(id, {...next(m.has(id) ? {...m.get(id)} : undefined)}); }}; };
let clock = Date.parse('2026-12-24T10:00:00Z');
const local = () => localStore(table(), () => new Date(clock += 1000));
const note = (url, notes = '') => `---\ntitle: "T"\nurl: "${url}"\n---\n${notes && `\n## Notes\n\n${notes}\n`}`;

test('saves on this device, newest first, with delete and undo', async () => {
  const s = local();
  const a = await s.save({name: 'a.md', content: 'one'});
  const b = await s.save({name: 'b.md', content: 'two'});
  assert.deepEqual((await s.list()).map((f) => f.name), ['b.md', 'a.md']);
  const before = (await s.list())[1].modifiedTime;
  await s.update(a.id, 'changed');
  assert.equal(await s.read(a.id), 'changed');
  assert.notEqual((await s.list())[1].modifiedTime, before);
  await s.trash(b.id);
  assert.equal((await s.list()).length, 1);
  await s.restore(b.id);
  assert.equal((await s.list()).length, 2);
});
test('the library works the same on this device: one note per link', async () => {
  const deps = {local: local()};
  const file = {name: 'a.md', content: note('https://a.dev/'), url: 'https://a.dev/', text: '', page: ''};
  await saveNote(file, {}, deps);
  const again = await saveNote({...file, text: 'a highlight'}, {}, deps);
  assert.equal(again.existing, true);
  const [only, ...rest] = await describe(await listSaves(deps), {}, deps);
  assert.equal(rest.length, 0);
  assert.equal(parseNote(await readSave(only.id, deps)).text, 'a highlight');
});
const storage = (data = {}) => ({data, get: async (k) => ({[k]: data[k]}), set: async (o) => Object.assign(data, o)});
test('where saves go: your choice, else Drive if already signed in, else not chosen yet', async () => {
  assert.equal(await homeOf(storage({home: 'local'}), async () => assert.fail()), 'local');
  const s = storage();
  assert.equal(await homeOf(s, async () => 'token'), 'drive');
  assert.equal(s.data.home, 'drive');
  assert.equal(await homeOf(storage(), async () => { throw new Error('not signed in'); }), undefined);
});
test('device storage is not limited or cleared to make room', () => {
  const m = JSON.parse(readFileSync(new URL('../extension/manifest.json', import.meta.url)));
  assert.ok(m.permissions.includes('unlimitedStorage'));
});
