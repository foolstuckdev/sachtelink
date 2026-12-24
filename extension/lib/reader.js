// The summary box and the read-aloud bar of an open save.
import {summarize, readable, summaryJobs} from './summary.js';
import {player, pickVoice, voicesReady} from './speech.js';

const jobs = summaryJobs();
const made = new Map(); // Finished here; a note opened meanwhile has not read it from the file.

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
export function summaryBox({id, make, button, article, listen, load, keep, toast}) {
  // Built once and updated in place, so focus stays put and changes are announced.
  const action = button('', () => (jobs.get(id) && !jobs.get(id).failed ? jobs.cancel(id) : run()));
  const status = make('p', {className: 'dim small', role: 'status'});
  const problem = make('p', {className: 'dim', role: 'alert'});
  const retry = button('Retry', () => run());
  const settings = button('Open Chrome settings', () => chrome.tabs.create({url: 'chrome://settings/system'}));
  const body = make('div');
  const box = make('div', {className: 'summary', hidden: true},
    make('div', {className: 'head'}, make('h3', {textContent: 'Summary'}), ...(listen ? [listen] : []), action), status, problem, settings, retry, body);
  let stored = '';
  let shown = '';
  const latest = () => made.get(id) ?? stored;
  const set = (node, text) => {
    node.hidden = !text;
    if (node.textContent !== text) node.textContent = text;
  };

  const paint = () => {
    const job = jobs.get(id);
    const working = Boolean(job && !job.failed);
    const text = (working && job.text) || latest();
    box.hidden = !job && !latest();
    action.textContent = working ? 'Cancel' : 'Summarize again';
    action.hidden = Boolean(job?.failed) || (!working && !latest());
    if (listen) listen.hidden = working || !latest();
    set(status, working ? job.message ?? 'Getting ready…' : '');
    set(problem, job?.failed?.text ?? '');
    retry.hidden = !job?.failed?.retry;
    settings.hidden = !job?.failed?.settings;
    if (text !== shown) body.replaceChildren(...(text ? [article(text)] : []));
    shown = text;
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
      made.set(id, summary);
    });
    paint();
    box.scrollIntoView({block: 'nearest'});
  }

  jobs.watch(id, paint);
  return {
    box,
    show(summary) {
      stored = summary;
      if (summary) made.delete(id); // The file has it, or something newer.
      paint();
    },
    ask() {
      if (latest() && !jobs.get(id)) return box.scrollIntoView({block: 'nearest'});
      return run();
    },
  };
}

// Reads the given elements aloud, marking the one being read.
export function readAloud({bar, make, tool, icons, storage, toast}) {
  const synth = globalThis.speechSynthesis;
  let elements = [], speaker, active, rate = 1, paused = false;
  const mark = (index) => {
    elements.forEach((node, i) => node.classList.toggle('reading', i === index));
    const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    elements[index]?.scrollIntoView({block: 'center', behavior: calm ? 'auto' : 'smooth'});
  };
  const close = () => {
    mark(-1);
    if (active) active.ariaPressed = 'false';
    active = undefined;
    bar.hidden = true;
    bar.replaceChildren();
  };
  const stop = () => speaker?.stop();

  async function start(targets, what, control) {
    const same = active === control;
    if (!bar.hidden) stop();
    if (same) return; // The same button stops it.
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
    active = control;
    if (active) active.ariaPressed = 'true';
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
