// Reading aloud with the voices already on this computer.

// Chrome cuts off long stretches of speech, so it is fed a sentence or so at a time.
export function pieces(text, max = 180) {
  const out = [];
  let part = '';
  for (const sentence of text.match(/[^.!?]+[.!?]*\s*/g) ?? [text]) {
    for (const word of sentence.length > max ? sentence.split(/(?<=\s)/) : [sentence]) {
      if (part && part.length + word.length > max) { out.push(part.trim()); part = ''; }
      part += word;
    }
  }
  if (part.trim()) out.push(part.trim());
  return out;
}

// Some of Chrome's voices send the text to Google. Those are left alone.
export function pickVoice(voices, lang) {
  const local = voices.filter((v) => v.localService && v.lang.slice(0, 2) === lang.slice(0, 2));
  return local.find((v) => v.default) ?? local.find((v) => v.lang === lang) ?? local[0];
}

export function voicesReady(synth, wait = 2000) {
  const now = synth.getVoices();
  if (now.length) return Promise.resolve(now);
  return new Promise((resolve) => {
    const done = () => { clearTimeout(timer); resolve(synth.getVoices()); };
    const timer = setTimeout(done, wait);
    synth.addEventListener('voiceschanged', done, {once: true});
  });
}

export function player(synth, Utterance, {onAt = () => {}, onState = () => {}, onError = () => {}} = {}) {
  let queue = [], index = 0, at = -1, current, rate = 1, voice;
  const quiet = () => { current = undefined; synth.cancel(); };
  const stop = () => { quiet(); queue = []; onState('stopped'); };
  const say = () => {
    if (index >= queue.length) return stop();
    const {text, paragraph} = queue[index];
    if (paragraph !== at) onAt((at = paragraph));
    const utterance = new Utterance(text);
    utterance.rate = rate;
    if (voice) utterance.voice = voice;
    // Only the latest one may move things on: cancelling also ends the old one.
    utterance.onend = () => { if (current === utterance) { index++; say(); } };
    utterance.onerror = ({error}) => {
      if (current !== utterance || error === 'interrupted' || error === 'canceled') return;
      stop();
      onError(error);
    };
    current = utterance;
    synth.speak(utterance);
  };
  return {
    start(paragraphs, options = {}) {
      quiet();
      ({rate = 1, voice} = options);
      queue = paragraphs.flatMap((text, paragraph) => pieces(text).map((part) => ({text: part, paragraph})));
      index = 0;
      at = -1;
      onState('playing');
      say();
    },
    // Chrome's own pause is unreliable, so this stops and later says the sentence again.
    pause() { quiet(); onState('paused'); },
    resume() { onState('playing'); say(); },
    setRate(next) {
      rate = next;
      if (current) { quiet(); say(); }
    },
    stop,
  };
}
