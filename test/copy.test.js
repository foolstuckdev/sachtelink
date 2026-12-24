import test from 'node:test'; import assert from 'node:assert/strict';
import {friendly, announcement} from '../extension/lib/ui.js';

const say = (message) => friendly(new Error(message)).text;
test('errors are one short line, with no raw replies from a server', () => {
  assert.equal(say('Google Drive: 403 The user\'s Drive storage quota has been exceeded.'), 'Your Google Drive is full.');
  assert.equal(say('Google Drive: 429 Rate Limit Exceeded'), 'Google Drive is busy. Try again soon.');
  assert.equal(say('Google Drive: 500 boom'), 'Google Drive error (500).');
  assert.equal(say('Google Drive: could not read which account is signed in.'), 'Couldn\'t read your Google account.');
  assert.equal(say('Firecrawl: 402 Insufficient credits'), 'Out of Firecrawl credits.');
  assert.equal(say('Firecrawl: 401 Unauthorized'), 'Turn full text on again in Settings.');
  assert.equal(say('That save is no longer on this device.'), 'That save is no longer on this device.');
});
const status = (kind, text) => ({status: {kind, text, at: 1}});
test('a finished save is said in two or three words', () => {
  assert.equal(announcement(undefined, status('saved', 'Updated: T')).text, 'Updated');
  assert.equal(announcement(undefined, status('saved', 'Saved: a: b (link only)')).text, 'Saved, link only');
  assert.deepEqual(announcement(undefined, status('failed', 'Failed to fetch')), {text: 'Not saved. No connection.', retry: true});
});
test('a post saved without its text offers to turn that on', () => {
  assert.deepEqual(announcement(undefined, status('saved', 'Saved: T (link only: turn on full text in Settings)')), {text: 'Saved, link only', settings: true});
  assert.equal(announcement(undefined, status('saved', 'Saved: T (link only. Out of Firecrawl credits.)')).text, 'Saved, link only');
});
test('Firecrawl problems are named, never blamed on Google', () => {
  assert.equal(say('Firecrawl sign-in ended. Connect Firecrawl again in the panel.'), 'Full text is off. Turn it on in Settings.');
  assert.equal(say('Firecrawl: 429 Rate limit exceeded'), 'Firecrawl is busy. Try again soon.');
  assert.equal(say('Firecrawl: 503 Service Unavailable'), 'Firecrawl is having trouble. Try again soon.');
  assert.equal(say('Firecrawl: 403 Alexandria terms must be accepted'), 'Firecrawl needs setup. Check your Firecrawl dashboard.');
  assert.equal(say('Firecrawl: no post came back'), "Couldn't get this post. It may be private or gone.");
  assert.equal(say('Firecrawl: 400 something odd'), "Firecrawl couldn't get this page. Try again.");
  assert.equal(say('The user did not approve access.'), 'Sign-in cancelled.');
});
test('a timeout and a full disk are said plainly', () => {
  assert.equal(say('The operation was aborted due to timeout'), 'That took too long. Try again.');
  assert.equal(say('Quota exceeded'), 'This device is out of space.');
});
test('only words written for people are shown; anything else is plain', () => {
  assert.equal(say("This page can't be saved."), "This page can't be saved.");
  assert.equal(say('That save is no longer on this device.'), 'That save is no longer on this device.');
  assert.equal(say("Cannot read properties of undefined (reading 'x')"), 'Something went wrong. Try again.');
  assert.equal(say('Firecrawl is not connected.'), 'Full text is off. Turn it on in Settings.');
});
