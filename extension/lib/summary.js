// Key points from Chrome's built-in model. It runs on this computer; nothing is sent anywhere.
import {blocks, inline} from './ui.js';

const OPTIONS = {type: 'key-points', format: 'markdown', length: 'medium', outputLanguage: 'en'};

// The article as words only: no pictures, links or markup.
export const readable = (page) => blocks(page)
  .map(({text}) => (text ? inline(text).map((part) => part.text).join('') : ''))
  .filter(Boolean).join('\n\n');

export function chunk(text, size) {
  const parts = [];
  let part = '';
  const add = (piece, gap) => {
    if (part && part.length + gap.length + piece.length > size) { parts.push(part); part = ''; }
    part = part ? part + gap + piece : piece;
  };
  for (const paragraph of text.split(/\n{2,}/)) {
    if (paragraph.length <= size) add(paragraph, '\n\n');
    else for (const word of paragraph.split(/\s+/)) add(word.slice(0, size), ' ');
  }
  if (part) parts.push(part);
  return parts;
}

// What a model writes over someone else's page must not be able to make anything call out,
// here or in whatever opens the file later.
export function plainAnswer(text) {
  let out = text;
  let was;
  do { // Removing one thing can put another together.
    was = out;
    out = out
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/<?https?:\/\/[^\s>)]+>?/gi, '');
  } while (out !== was);
  return out.replace(/!\[/g, '[').replace(/\]\(/g, '] (').replace(/:\/\//g, ': //').replace(/<(?=[a-z/!])/gi, '‹');
}

const stop = (code) => Object.assign(new Error(code), {code});

export async function summarize(text, {api, signal, onStage = () => {}, onText = () => {}, stallMs = 60_000}) {
  if (!api) throw stop('missing');
  const availability = await api.availability(OPTIONS);
  if (availability === 'unavailable') throw stop('unsupported');
  let stall;
  const watch = () => {
    clearTimeout(stall);
    stall = setTimeout(() => onStage({stage: 'slow'}), stallMs);
  };
  const fetching = availability !== 'available';
  onStage({stage: fetching ? 'download' : 'start'});
  if (fetching) watch();
  let summarizer;
  try {
    summarizer = await api.create({...OPTIONS, signal, monitor: (m) => m.addEventListener('downloadprogress', ({loaded}) => {
      if (!fetching) return;
      onStage({stage: 'download', loaded});
      watch();
    })});
    clearTimeout(stall);
    let input = text;
    // Too long for one go: summarize the parts, then the summaries.
    for (let round = 0; round < 4; round++) {
      const used = await summarizer.measureInputUsage(input, {signal});
      if (used <= summarizer.inputQuota) break;
      const parts = chunk(input, Math.max(1, Math.floor(input.length * summarizer.inputQuota / used * 0.95)));
      const shorter = [];
      for (const [i, part] of parts.entries()) {
        onStage({stage: 'read', part: i + 1, of: parts.length});
        shorter.push(await summarizer.summarize(part, {signal}));
      }
      input = shorter.join('\n\n');
    }
    onStage({stage: 'write'});
    let all = '';
    for await (const piece of summarizer.summarizeStreaming(input, {signal})) {
      all = all && piece.startsWith(all) ? piece : all + piece;
      onText(plainAnswer(all));
    }
    if (!all.trim()) throw stop('empty');
    return plainAnswer(all).trim();
  } finally {
    clearTimeout(stall);
    summarizer?.destroy?.();
  }
}

export function summaryProblem(error) {
  const say = (text, retry = true) => ({text, retry});
  if (error.name === 'AbortError') return undefined;
  if (error.code === 'missing') return say('Needs Chrome 138 or later on a computer.', false);
  if (error.code === 'unsupported') return {...say("Turn on On-device AI in Chrome's settings, then press Retry."), setup: true};
  if (error.code === 'empty') return say('Got an empty summary.');
  if (error.name === 'NotAllowedError') return say('Chrome needs a click to start the download.');
  if (error.name === 'NotSupportedError') return say("Can't summarize this language.", false);
  if (error.name === 'QuotaExceededError') return say('Too long to summarize.', false);
  if (error.name === 'NetworkError') return say('Download failed. Check your connection.');
  return say("Couldn't summarize. Try again.");
}

// One job per save. It carries on while you look at something else.
export function summaryJobs() {
  const jobs = new Map();
  const watchers = new Map();
  const set = (id, state) => {
    if (state) jobs.set(id, state);
    else jobs.delete(id);
    watchers.get(id)?.(state);
  };
  return {
    get: (id) => jobs.get(id),
    watch: (id, watcher) => watchers.set(id, watcher),
    cancel(id) {
      jobs.get(id)?.abort?.abort();
      set(id, undefined);
    },
    cancelAll() { [...jobs.keys()].forEach((id) => this.cancel(id)); watchers.clear(); },
    start(id, work) {
      if (jobs.get(id) && !jobs.get(id).failed) return;
      const abort = new AbortController();
      const mine = () => jobs.get(id)?.abort === abort;
      set(id, {abort});
      work((more) => mine() && set(id, {...jobs.get(id), ...more}), abort.signal).then(
        () => mine() && set(id, undefined),
        (error) => {
          if (!mine()) return;
          const failed = summaryProblem(error);
          set(id, failed && {failed});
        });
    },
  };
}
