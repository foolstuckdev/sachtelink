import test from 'node:test'; import assert from 'node:assert/strict';
import {find, topics, keywords} from '../extension/lib/find.js';

const docs = [
  {id: 'a', title: 'Training a VAD on a macbook', url: 'https://x.com/1', text: `Voice activity detection runs every 20 ms. ${'filler '.repeat(200)}\n\nThe F1 score was .9558 on English calls.`},
  {id: 'b', title: 'Cooking rice', url: 'https://food.dev/rice', text: 'Wash the rice, then simmer it gently.'},
  {id: 'c', title: 'VAD in browsers', url: 'https://a.dev/vad', text: ''},
];

test('finds the saves that mention it, with the passage', () => {
  const {sources, excerpts} = find('what did I save about the F1 score?', docs);
  assert.deepEqual(sources.map((s) => s.id), ['a']);
  assert.match(excerpts, /\[1\] Training a VAD[\s\S]*\.9558/);
});
test('a save with no text is found by its title', () => {
  assert.deepEqual(find('VAD', docs).sources.map((s) => s.id).sort(), ['a', 'c']);
});
test('nothing that matches means nothing is sent', () => {
  assert.deepEqual(find('quantum chromodynamics', docs), {sources: [], excerpts: ''});
  assert.deepEqual(find('what did I save?', docs).sources, []);
});
test('stays within the size asked for, and four sources at most', () => {
  const many = Array.from({length: 9}, (_, i) => ({id: `${i}`, title: `Note ${i}`, url: '', text: `latency ${'word '.repeat(300)}`}));
  const {sources, excerpts} = find('latency', many, {limit: 3000});
  assert.ok(sources.length && sources.length <= 4);
  assert.ok(excerpts.length <= 3000);
});
test('common question words are not what you are looking for', () => {
  assert.deepEqual(keywords('What did my saves say about AI latency?'), ['ai', 'latency']);
});
test('topics come from the words your titles share', () => {
  assert.equal(topics(docs.map((d) => d.title))[0], 'VAD');
});
test('one title gives one topic', () => {
  assert.deepEqual(topics(['Cooking rice', 'Training a VAD']).sort(), ['Cooking', 'VAD']);
});
