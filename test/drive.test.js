import test from 'node:test'; import assert from 'node:assert/strict';
import {saveToDrive, accountEmail} from '../extension/lib/drive.js';
const ok = (body) => new Response(JSON.stringify(body), {status: 200});
const fail = (status) => new Response(JSON.stringify({error:{message:'nope'}}), {status});
function fake(...responses) {
  const calls = [], dropped = []; let n = 0;
  return {calls, dropped, deps: {
    getToken: async () => `t${++n}`,
    dropToken: async (t) => { dropped.push(t); },
    fetch: async (url, init) => { calls.push({url: String(url), ...init}); return responses.shift(); },
  }};
}
const file = {name: 'a.md', content: '# hi'};
test('creates the folder when none exists', async () => {
  const f = fake(ok({files: []}), ok({id: 'dir1'}), ok({id: 'f1'}));
  assert.deepEqual(await saveToDrive(file, f.deps), {id: 'f1', folderId: 'dir1'});
  assert.equal(f.calls.length, 3);
  for (const s of ['dir1', 'a.md', '# hi', 'text/markdown']) assert.ok(f.calls[2].body.includes(s), s);
  assert.equal(f.calls[0].headers.Authorization, 'Bearer t1');
});
test('reuses an existing folder', async () => {
  const f = fake(ok({files: [{id: 'dir9'}]}), ok({id: 'f1'}));
  await saveToDrive(file, f.deps);
  assert.equal(f.calls.length, 2);
  assert.match(decodeURIComponent(f.calls[0].url.replace(/\+/g, ' ')), /name='Satchelink'.*trashed=false/);
});
test('retries once after 401', async () => {
  const f = fake(fail(401), ok({files: [{id: 'd'}]}), ok({id: 'f1'}));
  assert.deepEqual(await saveToDrive(file, f.deps), {id: 'f1', folderId: 'd'});
  assert.deepEqual(f.dropped, ['t1']);
  assert.equal(f.calls[1].headers.Authorization, 'Bearer t2');
});
test('second 401 fails', async () => {
  await assert.rejects(saveToDrive(file, fake(fail(401), fail(401)).deps), /401/);
});
test('server error is reported', async () => {
  await assert.rejects(saveToDrive(file, fake(fail(500)).deps), /Google Drive: 500 nope/);
});
test('every request has a time limit', async () => {
  const f = fake(ok({files: [{id: 'd'}]}), ok({id: 'f1'}));
  await saveToDrive(file, f.deps);
  for (const c of f.calls) assert.ok(c.signal instanceof AbortSignal);
});
test('reads the account email', async () => {
  const f = fake(ok({user: {emailAddress: 'a@b.c'}}));
  assert.equal(await accountEmail(f.deps), 'a@b.c');
});
test('an unreadable account is not an error', async () => {
  assert.equal(await accountEmail(fake(fail(403)).deps), undefined);
});
