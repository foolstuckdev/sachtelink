import {view} from './lib/state.js';
import {listSaves, readSave, trashSave, updateSave} from './lib/drive.js';
import {describe, exportAll, extraCopies, removeCopies} from './lib/library.js';
import {parseNote, setNotes, sameLink} from './lib/note.js';
import {drive, cached} from './lib/auth.js';

const el = (id) => document.getElementById(id);
const make = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const button = (text, onClick) => {
  const node = make('button', {textContent: text});
  node.addEventListener('click', () => attempt(() => onClick(node)));
  return node;
};

let saves = [];
let deps = drive(false); // Quiet until you ask to sign in.

// Shows a failure instead of doing nothing.
async function attempt(work) {
  try { await work(); } catch (error) { el('status').textContent = error.message; }
}

function download(name, text) {
  const href = URL.createObjectURL(new Blob([text], {type: 'text/markdown'}));
  make('a', {href, download: name}).click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

async function renderStatus() {
  const {state = {}} = await chrome.storage.local.get('state');
  const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
  const here = saves.some((save) => sameLink(save.url, tab?.url ?? '')) ? [{url: tab.url}] : [];
  const {status, busy, button: label} = view({...state, recent: here}, tab?.url, Date.now());
  el('status').textContent = status;
  el('save').textContent = label;
  el('save').disabled = busy;
  el('folder').hidden = !state.folderId;
  el('folder').href = `https://drive.google.com/drive/folders/${encodeURIComponent(state.folderId ?? '')}`;
  el('account').textContent = state.email ? `Saving to ${state.email}` : '';
}

function renderList() {
  el('count').textContent = saves.length ? `${saves.length} saved` : 'Nothing saved yet.';
  el('list').replaceChildren(...saves.map((save) => {
    const row = button(save.title, () => show(save));
    row.append(make('small', {textContent: new Date(save.createdTime).toLocaleString()}));
    return make('li', {}, row);
  }));
  const extras = extraCopies(saves).length;
  el('export').hidden = saves.length === 0;
  el('tidy').hidden = extras === 0;
  el('tidy').textContent = `Remove ${extras} extra ${extras === 1 ? 'copy' : 'copies'}`;
}

async function refresh() {
  try {
    const files = await listSaves(deps);
    saves = await cached((titles) => describe(files, titles, deps));
    el('signin').hidden = true;
    renderList();
  } catch (error) {
    el('count').textContent = `Could not load your saves. ${error.message}`;
    el('signin').hidden = false;
  }
  await renderStatus();
}

function back() {
  el('note').hidden = true;
  el('browse').hidden = false;
}

async function show(save) {
  const markdown = await readSave(save.id, deps);
  const note = parseNote(markdown);
  const notes = make('textarea', {value: note.notes, placeholder: 'Paste the article or write your notes here', ariaLabel: 'Your notes'});
  const saveNotes = button('Save notes', async (self) => {
    // Read again first, so text highlighted since opening is kept.
    await updateSave(save.id, setNotes(await readSave(save.id, deps), notes.value), deps);
    self.textContent = 'Notes saved ✓';
  });
  notes.addEventListener('input', () => { saveNotes.textContent = 'Save notes'; });

  el('note').replaceChildren(
    button('← Back', back),
    make('h2', {textContent: save.title}),
    ...(note.url ? [make('a', {href: note.url, textContent: note.url, target: '_blank', rel: 'noreferrer'})] : []),
    ...(note.text ? [make('blockquote', {textContent: note.text})] : []),
    make('p', {textContent: 'Your notes'}),
    notes,
    make('div', {className: 'actions'},
      saveNotes,
      button('Export', async () => download(save.name, await readSave(save.id, deps))),
      button('Delete', async (self) => {
        if (self.textContent === 'Delete') { self.textContent = 'Click again to move to Drive trash'; return; }
        await trashSave(save.id, deps);
        back();
        await refresh();
      })),
  );
  el('browse').hidden = true;
  el('note').hidden = false;
}

el('save').addEventListener('click', () => attempt(async () => {
  el('save').disabled = true;
  const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
  await chrome.runtime.sendMessage({type: 'save', tab: {url: tab.url, title: tab.title}});
}));
el('signin').addEventListener('click', () => attempt(async () => { deps = drive(true); await refresh(); }));
el('export').addEventListener('click', () => attempt(async () => {
  download(`satchelink-export-${new Date().toISOString().slice(0, 10)}.md`, await exportAll(saves, deps));
}));
el('tidy').addEventListener('click', () => attempt(async () => {
  if (!el('tidy').dataset.sure) { el('tidy').dataset.sure = '1'; el('tidy').textContent = 'Click again to move them to Drive trash'; return; }
  delete el('tidy').dataset.sure;
  el('tidy').disabled = true;
  try { await removeCopies(saves, deps); } finally { el('tidy').disabled = false; }
  await refresh();
}));
chrome.storage.onChanged.addListener((changes) => {
  if (!changes.state) return;
  attempt(changes.state.newValue?.status?.kind === 'saved' ? refresh : renderStatus);
});
chrome.tabs.onActivated.addListener(() => attempt(renderStatus));
chrome.tabs.onUpdated.addListener((id, change) => { if (change.url) attempt(renderStatus); });
await attempt(refresh);
