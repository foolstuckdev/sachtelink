// The summary box and the read-aloud bar of an open save.
import {summarize, readable, summaryJobs} from './summary.js';
import {player, pickVoice, voicesReady} from './speech.js';

const jobs = summaryJobs();

const STAGE = {
  start: () => 'Getting ready…',
  download: ({loaded}) => (loaded === undefined ? 'Getting the model ready… You can keep reading.'
    : loaded < 1 ? `Downloading model… ${Math.round(loaded * 100)}%. You can keep reading.` : 'Getting the model ready…'),
  slow: () => 'Still downloading. Check your connection.',
  read: ({part, of}) => `Reading part ${part} of ${of}…`,
  write: () => 'Summarizing…',
};

export const cancelSummary = (id) => jobs.cancel(id);

// `load` gives the saved note as it is now; `keep` stores a finished summary.
export function summaryBox({id, make, button, article, load, keep, toast}) {
  const box = make('div', {className: 'summary', hidden: true});
  let stored = '';

  const paint = () => {
    const job = jobs.get(id);
    const working = job && !job.failed;
    const text = (working && job.text) || stored;
    box.hidden = !job && !stored;
    if (box.hidden) return box.replaceChildren();
    const head = make('div', {className: 'head'}, make('h3', {textContent: 'Summary'}));
    if (working) head.append(button('Cancel', () => jobs.cancel(id)));
    else if (stored && !job) head.append(button('Redo', () => run()));
    const rows = [head];
    if (working) rows.push(make('p', {className: 'dim small', textContent: job.message ?? 'Getting ready…', role: 'status'}));
    if (job?.failed) {
      rows.push(make('p', {className: 'dim', textContent: job.failed.text, role: 'alert'}));
      if (job.failed.retry) rows.push(button('Retry', () => run()));
    }
    if (text) rows.push(article(text));
    box.replaceChildren(...rows);
  };

  async function run() {
    const {page, highlights} = await load();
    const text = readable([...highlights, page].join('\n\n'));
    if (!text) return toast('Nothing to summarize');
    jobs.start(id, async (report, signal) => {
      const summary = await summarize(text, {
        api: globalThis.Summarizer,
        signal,
        onStage: (stage) => report({message: STAGE[stage.stage](stage)}),
        onText: (partial) => report({text: partial}),
      });
      await keep(id, summary);
      stored = summary;
    });
    paint();
    box.scrollIntoView({block: 'nearest'});
  }

  jobs.watch(id, paint);
  return {
    box,
    show(summary) { stored = summary; paint(); },
    ask() {
      if (stored && !jobs.get(id)) return box.scrollIntoView({block: 'nearest'});
      return run();
    },
  };
}

// Reads the given elements aloud, marking the one being read.
export function readAloud({bar, make, tool, icons, storage, toast}) {
  const synth = globalThis.speechSynthesis;
  let elements = [], speaker, rate = 1, paused = false;
  const mark = (index) => {
    elements.forEach((node, i) => node.classList.toggle('reading', i === index));
    elements[index]?.scrollIntoView({block: 'center', behavior: 'smooth'});
  };
  const close = () => {
    mark(-1);
    bar.hidden = true;
    bar.replaceChildren();
  };
  const stop = () => speaker?.stop();

  async function start(targets, what) {
    if (!bar.hidden) return stop(); // The same button stops it.
    elements = targets.filter((node) => node.textContent.trim());
    if (!elements.length) return toast('Nothing to read');
    const voice = pickVoice(await voicesReady(synth), navigator.language);
    if (!voice) return toast('No on-device voice. Add one in your system settings.');
    ({rate = 1} = await storage.get('rate'));
    paused = false;
    const toggle = tool(icons.pause, 'Pause', () => (paused ? speaker.resume() : speaker.pause()));
    const speed = make('button', {textContent: `${rate}×`, title: 'Speed'});
    speed.addEventListener('click', async () => {
      const speeds = [1, 1.25, 1.5, 2];
      rate = speeds[(speeds.indexOf(rate) + 1) % speeds.length];
      speed.textContent = `${rate}×`;
      speaker.setRate(rate);
      await storage.set({rate});
    });
    bar.replaceChildren(toggle, make('span', {className: 'dim', textContent: `Reading ${what}`}), speed, tool(icons.close, 'Stop reading', stop));
    bar.hidden = false;
    speaker = player(synth, globalThis.SpeechSynthesisUtterance, {
      onAt: mark,
      onState: (state) => {
        if (state === 'stopped') return close();
        paused = state === 'paused';
        toggle.innerHTML = paused ? icons.play : icons.pause; // Fixed markup.
        toggle.title = toggle.ariaLabel = paused ? 'Play' : 'Pause';
      },
      onError: () => toast("Couldn't read aloud"),
    });
    speaker.start(elements.map((node) => node.textContent), {rate, voice});
  }

  return {supported: Boolean(synth), start, stop};
}
