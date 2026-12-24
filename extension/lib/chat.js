// The question panel at the bottom of an open save. The talk lasts while the save is open.
import {answer, askProblem} from './ask.js';
import {STAGE} from './reader.js';

// `load` gives the article's words; `keep` puts one answer in your note.
export function questions({dock, make, button, tool, icons, article, load, keep, onOpen}) {
  const turns = []; // {question, answer, kept}
  let working; // The abort controller of the answer being written.
  let closed = false;

  const thread = make('div', {className: 'thread', tabIndex: 0, ariaLabel: 'Answers'});
  const status = make('p', {className: 'hint', role: 'status', hidden: true});
  const problem = make('p', {className: 'dim', role: 'alert', hidden: true});
  const setup = button('Open AI settings', () => chrome.tabs.create({url: 'chrome://settings/ai'}));
  const retry = button('Retry', () => run(turns.at(-1)));
  const input = make('textarea', {id: 'question', rows: 1, placeholder: 'Ask about this article', ariaLabel: 'Your question'});
  const send = tool(icons.send, 'Ask', () => submit());
  const stopper = tool(icons.stop, 'Stop', () => working?.abort());
  const head = make('div', {className: 'head'},
    make('span', {className: 'dim small', textContent: 'Answered on this computer'}), tool(icons.close, 'Close questions', () => close()));
  dock.replaceChildren(head, thread, problem, setup, retry, make('div', {className: 'entry'}, input, send, stopper));

  const set = (node, text) => {
    node.hidden = !text;
    if (node.textContent !== text) node.textContent = text;
  };
  // A new question goes to the top, so its answer is read from the start.
  const reveal = (turn) => { thread.scrollTop = turn.node.offsetTop - thread.offsetTop; };
  const busy = (on) => { send.hidden = on; stopper.hidden = !on; };
  const clear = () => { set(status, ''); set(problem, ''); setup.hidden = retry.hidden = true; };
  busy(false);
  clear();

  function draw(turn) {
    const body = make('div');
    const add = tool(icons.add, 'Add to note', async () => {
      await keep(turn.question, turn.answer);
      turn.kept = true;
      add.innerHTML = icons.done; // Fixed markup.
      add.title = add.ariaLabel = 'Added to note';
      add.disabled = true;
    }, 'add');
    add.hidden = true;
    turn.node = make('div', {className: 'turn'},
      make('div', {className: 'head'}, make('p', {className: 'asked', textContent: turn.question}), add), body);
    thread.append(turn.node);
    turn.show = (text) => body.replaceChildren(article(text));
    turn.note = (text) => body.append(make('p', {className: 'dim small', textContent: text}));
    turn.done = () => { add.hidden = false; };
  }

  async function run(turn) {
    const text = await load();
    if (!text) return set(problem, 'This save has no text to ask about.');
    clear();
    const abort = working = new AbortController();
    const mine = () => working === abort && !closed;
    busy(true);
    turn.show('');
    turn.node.append(status); // It waits where the answer will appear.
    set(status, 'Getting ready…');
    reveal(turn);
    try {
      turn.answer = await answer(turn.question, {
        article: text,
        history: turns.filter((other) => other !== turn && other.answer),
        api: globalThis.LanguageModel,
        signal: abort.signal,
        onStage: (stage) => mine() && set(status, stage.stage === 'write' ? 'Thinking…' : STAGE[stage.stage](stage)),
        onText: (partial) => { if (mine()) { turn.partial = partial; turn.show(partial); set(status, ''); } },
      });
      if (!mine()) return;
      turn.show(turn.answer);
      turn.done();
      set(status, '');
    } catch (error) {
      if (closed || working !== abort) return;
      set(status, '');
      const failed = askProblem(error);
      if (!failed) return turn.note('Stopped.');
      console.warn('[satchelink]', error);
      set(problem, failed.text);
      setup.hidden = !failed.setup;
      retry.hidden = !failed.retry;
    } finally {
      if (working === abort) { working = undefined; if (!closed) busy(false); }
    }
  }

  function submit() {
    const question = input.value.trim();
    if (!question || working) return;
    input.value = '';
    // A question that got no answer makes way for the next one.
    const last = turns.at(-1);
    if (last && !last.answer) { turns.pop(); thread.lastElementChild?.remove(); }
    const turn = {question};
    turns.push(turn);
    draw(turn);
    return run(turn);
  }

  function close() {
    dock.hidden = true;
    onOpen(false);
  }

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); }
  });

  return {
    open() {
      onOpen(true);
      dock.hidden = false;
      input.focus();
    },
    close,
    end() { // Leaving the save.
      closed = true;
      working?.abort();
      dock.hidden = true;
      dock.replaceChildren();
    },
  };
}
