import {listSaves, readSave, trashSave} from './lib/drive.js';
import {describe, exportAll} from './lib/library.js';
import {parseNote} from './lib/note.js';
import {drive, cached} from './lib/auth.js';

const el = (id) => document.getElementById(id);
const make = (tag, props = {}) => Object.assign(document.createElement(tag), props);
const deps = drive(true);
let saves = [];
let open;

function download(name, text) {
  const href = URL.createObjectURL(new Blob([text], {type: 'text/markdown'}));
  make('a', {href, download: name}).click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

// Shows a failure in the sidebar instead of doing nothing.
async function attempt(work) {
  try { await work(); } catch (error) { el('status').textContent = error.message; }
}

function renderList() {
  el('status').textContent = saves.length ? `${saves.length} saved` : 'Nothing saved yet.';
  el('export').disabled = saves.length === 0;
  el('list').replaceChildren(...saves.map((save) => {
    const button = make('button', {textContent: save.title});
    button.append(make('small', {textContent: new Date(save.createdTime).toLocaleString()}));
    if (save.id === open) button.setAttribute('aria-current', 'true');
    button.addEventListener('click', () => attempt(() => show(save)));
    const item = make('li');
    item.append(button);
    return item;
  }));
}

async function show(save) {
  open = save.id;
  renderList();
  const markdown = await readSave(save.id, deps);
  if (open !== save.id) return;
  const note = parseNote(markdown);
  const parts = [make('h2', {textContent: note.title || save.name})];
  if (note.url) parts.push(make('a', {href: note.url, textContent: note.url, target: '_blank', rel: 'noreferrer'}));
  parts.push(note.text ? make('blockquote', {textContent: note.text}) : make('p', {textContent: 'No text was selected, so only the link was saved.'}));

  const exporter = make('button', {textContent: 'Export'});
  exporter.addEventListener('click', () => download(save.name, markdown));
  const remove = make('button', {textContent: 'Delete'});
  remove.addEventListener('click', () => attempt(async () => {
    if (remove.textContent === 'Delete') { remove.textContent = 'Click again to move to Drive trash'; return; }
    await trashSave(save.id, deps);
    saves = saves.filter((s) => s.id !== save.id);
    el('note').replaceChildren(make('p', {textContent: 'Moved to Drive trash.'}));
    renderList();
  }));
  const actions = make('div', {className: 'actions'});
  actions.append(exporter, remove);
  el('note').replaceChildren(...parts, actions);
}

el('export').addEventListener('click', () => attempt(async () => {
  el('status').textContent = 'Exporting…';
  download(`satchelink-export-${new Date().toISOString().slice(0, 10)}.md`, await exportAll(saves, deps));
  renderList();
}));

await attempt(async () => {
  const files = await listSaves(deps);
  saves = await cached((titles) => describe(files, titles, deps));
  renderList();
  const wanted = saves.find((s) => s.id === location.hash.slice(1));
  if (wanted) await show(wanted);
});
