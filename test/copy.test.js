import test from 'node:test'; import assert from 'node:assert/strict';
import {friendly, announcement} from '../extension/lib/ui.js';

const say = (message) => friendly(new Error(message)).text;
test('errors are one short line, with no raw replies from a server', () => {
  assert.equal(say('Google Drive: 403 The user\'s Drive storage quota has been exceeded.'), 'Your Google Drive is full.');
  assert.equal(say('Google Drive: 429 Rate Limit Exceeded'), 'Google Drive is busy. Try again soon.');
  assert.equal(say('Google Drive: 500 boom'), 'Google Drive error (500).');
  assert.equal(say('Google Drive: could not read which account is signed in.'), 'Couldn\'t read your Google account.');
  assert.equal(say('Firecrawl: 402 Insufficient credits'), 'Out of Firecrawl credits.');
  assert.equal(say('Firecrawl: 401 Unauthorized'), 'Turn post text on again in Settings.');
  assert.equal(say('That save is no longer on this device.'), 'That save is no longer on this device.');
});
const status = (kind, text) => ({status: {kind, text, at: 1}});
test('a finished save is said in two or three words', () => {
  assert.equal(announcement(undefined, status('saved', 'Updated: T')).text, 'Updated');
  assert.equal(announcement(undefined, status('saved', 'Saved: a: b (link only)')).text, 'Saved, link only');
  assert.deepEqual(announcement(undefined, status('failed', 'Failed to fetch')), {text: 'Not saved. No connection.', retry: true});
});
test('a post saved without its text offers to turn that on', () => {
  assert.deepEqual(announcement(undefined, status('saved', 'Saved: T (link only: turn on post text in Settings)')), {text: 'Saved, link only', settings: true});
  assert.equal(announcement(undefined, status('saved', 'Saved: T (link only. Out of Firecrawl credits.)')).text, 'Saved, link only');
});
