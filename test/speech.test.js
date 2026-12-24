import test from 'node:test'; import assert from 'node:assert/strict';
import {pieces, pickVoice, voicesReady, player} from '../extension/lib/speech.js';

function fake() {
  const spoken = [];
  return {spoken, synth: {speak: (u) => spoken.push(u), cancel() {}},
    Utterance: class { constructor(text) { this.text = text; } }};
}
test('long text is fed in short pieces', () => {
  const out = pieces('One two three. '.repeat(40), 100);
  assert.ok(out.length > 4 && out.every((p) => p.length <= 100));
});
test('only voices that run on this device are used', () => {
  const voices = [{name: 'cloud', lang: 'en-US', localService: false}, {name: 'fr', lang: 'fr-FR', localService: true}, {name: 'here', lang: 'en-GB', localService: true}];
  assert.equal(pickVoice(voices, 'en-US').name, 'here');
  assert.equal(pickVoice(voices.slice(0, 1), 'en-US'), undefined);
});
test('waits for voices that load late', async () => {
  let list = [], ready;
  const synth = {getVoices: () => list, addEventListener: (_, f) => { ready = f; }};
  const waiting = voicesReady(synth, 500);
  list = [{name: 'a'}]; ready();
  assert.equal((await waiting).length, 1);
  assert.deepEqual(await voicesReady({getVoices: () => [], addEventListener() {}}, 5), []);
});
test('reads paragraph by paragraph; pause, speed and stop work', () => {
  const {spoken, synth, Utterance} = fake();
  const at = [], states = [];
  const p = player(synth, Utterance, {onAt: (i) => at.push(i), onState: (s) => states.push(s)});
  p.start(['first', 'second'], {rate: 1});
  spoken.at(-1).onend();
  assert.equal(spoken.at(-1).text, 'second');
  p.pause();
  spoken.at(-1).onend(); // Chrome also ends what was cancelled: it must not move on.
  p.resume();
  assert.equal(spoken.at(-1).text, 'second');
  p.setRate(1.5);
  assert.equal(spoken.at(-1).rate, 1.5);
  spoken.at(-1).onend();
  assert.deepEqual(at, [0, 1]);
  assert.equal(states.at(-1), 'stopped');
});
test('a voice that fails stops, and says so', () => {
  const {spoken, synth, Utterance} = fake();
  let failed = 0;
  const p = player(synth, Utterance, {onError: () => failed++});
  p.start(['a', 'b']);
  spoken[0].onerror({error: 'interrupted'});
  assert.equal(failed, 0);
  spoken[0].onerror({error: 'synthesis-failed'});
  assert.equal(failed, 1);
});
