// The AI screen: questions about one save, or across all of them. A talk lasts while the panel is open.
import {answer, askProblem, readiness} from './ask.js';
import {followUps, offer} from './suggest.js';
import {STAGE} from './reader.js';

// `source` gives the text to answer from, or `none`: a line to show without asking the model.
export function talk({make, button, tool, icons, article, source, rules, header, placeholder, starters, summary, keep, openSource, partsNote}) {
  const turns = [];
  let working; // Aborts the answer being written.
  let suggesting; // Aborts the follow-ups being written.
  let next = [];
  let pending = false; // Follow-ups are on their way.
  let blocked; // Why nothing can be asked here.
  let ended = false;
  const model = () => globalThis.LanguageModel;

  const thread = make('div', {className: 'thread'});
  const root = make('div', {}, header, thread);
  const status = make('p', {className: 'hint', role: 'status'});
  const problem = make('p', {className: 'dim', role: 'alert'});
  const setup = button('Open AI settings', () => chrome.tabs.create({url: 'chrome://settings/ai'}));
  const retry = button('Retry', () => (blocked ? check() : run(turns.at(-1))));
  const ideas = make('ul', {className: 'ideas', ariaLabel: 'Suggestions'});
  const input = make('textarea', {id: 'question', rows: 1, placeholder, ariaLabel: 'Your question'});
  const send = tool(icons.send, 'Ask', () => submit(input.value));
  const stopper = tool(icons.stop, 'Stop', () => working?.abort());
  const controls = make('div', {}, problem, setup, retry, ideas, make('div', {className: 'entry'}, input, send, stopper));

  const set = (node, text) => {
    node.hidden = !text;
    if (node.textContent !== text) node.textContent = text;
  };
  const say = (failed) => {
    set(problem, failed?.text ?? '');
    setup.hidden = !failed?.setup;
    retry.hidden = !failed?.retry;
  };
  const answered = () => turns.filter((turn) => turn.answer);

  function paint() {
    send.hidden = Boolean(working);
    stopper.hidden = !working;
    send.disabled = input.disabled = Boolean(blocked);
    const show = !working && !input.value.trim();
    const summarized = summary ? summary.made() : true;
    // Summarize uses a different model, so it stays when questions cannot be asked.
    const list = !show ? [] : blocked ? offer({summarized, base: []})
      : offer({summarized, next, base: pending ? [] : starters(), asked: turns.map((t) => t.question)});
    ideas.hidden = !list.length;
    // Left alone when unchanged, so focus is not thrown away.
    const labels = list.map((idea) => idea.label).join('\n');
    if (ideas.dataset.labels === labels) return;
    ideas.dataset.labels = labels;
    ideas.replaceChildren(...list.map((idea) => make('li', {}, button(idea.label, async () => {
      if (!idea.summarize) return submit(idea.label);
      input.focus({preventScroll: true}); // Its button is about to go.
      await summary.run();
    }))));
  }

  async function check() {
    const was = blocked;
    blocked = await readiness(model()).catch(askProblem);
    if (ended) return;
    if (blocked || was) say(blocked); // A failed answer keeps its line and Retry.
    paint();
  }

  function draw(turn) {
    const body = make('div');
    const sources = make('div', {className: 'sources'});
    const copy = tool(icons.copy, 'Copy answer', async () => {
      await navigator.clipboard.writeText(turn.answer);
      copy.innerHTML = icons.done; // Fixed markup.
      setTimeout(() => { copy.innerHTML = icons.copy; }, 1500);
    });
    const add = keep && tool(icons.add, 'Add to note', async () => {
      await keep(turn.question, turn.answer);
      add.innerHTML = icons.done; // Fixed markup.
      add.title = add.ariaLabel = 'Added to note';
      add.disabled = true;
    });
    const acts = make('span', {className: 'acts', hidden: true}, copy, ...(add ? [add] : []));
    turn.node = make('div', {className: 'turn'}, make('div', {className: 'head'}, make('p', {className: 'asked', textContent: turn.question}), acts), body, sources);
    thread.append(turn.node);
    turn.show = (text) => body.replaceChildren(article(text));
    turn.note = (text) => body.append(make('p', {className: 'dim small', textContent: text}));
    turn.done = (found) => {
      acts.hidden = false;
      if (!found?.length) return;
      sources.replaceChildren(make('h3', {textContent: 'Sources'}), ...found.map((one) => {
        const link = button('', () => openSource(one.id), 'source');
        link.append(make('span', {textContent: one.title}), make('span', {className: 'dim small', textContent: one.site}));
        return link;
      }));
    };
  }

  async function run(turn) {
    say();
    input.focus({preventScroll: true}); // What was pressed is about to go.
    suggesting?.abort();
    pending = false;
    next = [];
    const abort = working = new AbortController();
    const mine = () => working === abort && !ended;
    turn.show('');
    turn.node.append(status); // It waits where the answer will appear.
    set(status, 'Getting ready…');
    paint();
    turn.node.scrollIntoView({block: 'start'}); // An answer is read from its start.
    let parts = false;
    try {
      const history = answered().filter((other) => other !== turn);
      const material = await source(turn.question, history);
      if (!mine()) return;
      if (material.none) return turn.show(material.none);
      const reply = await answer(turn.question, {
        article: material.text,
        history,
        rules,
        api: model(),
        signal: abort.signal,
        onStage: (stage) => {
          if (stage.stage === 'parts') parts = true;
          else if (mine()) set(status, stage.stage === 'write' ? 'Thinking…' : STAGE[stage.stage](stage));
        },
        onText: (partial) => { if (mine()) { turn.show(partial); set(status, ''); } },
      });
      if (!mine()) return;
      turn.answer = reply;
      turn.show(reply);
      if (parts && partsNote) turn.note(partsNote);
      turn.done(material.sources);
      suggest(turn, material.text);
    } catch (error) {
      if (!mine()) return;
      const failed = askProblem(error);
      if (!failed) return turn.note('Stopped.');
      console.warn('[satchelink]', error);
      say(failed);
    } finally {
      if (working === abort) {
        working = undefined;
        set(status, '');
        paint();
      }
    }
  }

  // Written after the answer, so they never hold it up.
  async function suggest(turn, text) {
    const abort = suggesting = new AbortController();
    pending = true;
    paint();
    const found = await followUps({article: text, question: turn.question, answer: turn.answer, asked: turns.map((t) => t.question), api: model(), signal: abort.signal});
    if (ended || abort.signal.aborted) return;
    pending = false;
    next = found;
    paint();
  }

  function submit(text) {
    const question = text.trim();
    if (!question || working || blocked) return;
    input.value = '';
    // A question that got no answer makes way for the next one.
    const last = turns.at(-1);
    if (last && !last.answer) { turns.pop(); last.node.remove(); }
    const turn = {question};
    turns.push(turn);
    draw(turn);
    return run(turn);
  }

  input.addEventListener('input', paint);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(input.value); }
  });
  set(status, '');
  say();
  paint();

  return {
    root,
    controls,
    scroll: 0,
    paint,
    open() {
      paint();
      if (!working) check();
    },
    focus: () => input.focus({preventScroll: true}),
    end() {
      ended = true;
      working?.abort();
      suggesting?.abort();
    },
  };
}
