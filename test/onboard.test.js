import test from 'node:test'; import assert from 'node:assert/strict';
import {offerPosts} from '../extension/lib/onboard.js';

const run = async (wanted, connected, connect = async () => {}) => {
  let asked = 0;
  const result = await offerPosts({wanted, connected, connect: () => { asked++; return connect(); }});
  return [result, asked];
};
test('asks Firecrawl only when ticked and not already on', async () => {
  assert.deepEqual(await run(true, false), ['on', 1]);
  assert.deepEqual(await run(false, false), ['skipped', 0]);
  assert.deepEqual(await run(true, true), ['skipped', 0]);
});
test('closing the Firecrawl window leaves the rest working', async () => {
  assert.deepEqual(await run(true, false, async () => { throw new Error('The user did not approve access.'); }), ['off', 1]);
});
