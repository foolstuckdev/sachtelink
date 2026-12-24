import {view} from './lib/state.js';
import {listSaves, readSave, trashSave, updateSave} from './lib/drive.js';
import {describe, exportAll, extraCopies, removeCopies} from './lib/library.js';
import {parseNote, setNotes, sameLink, wantsPageText} from './lib/note.js';
import {drive, cached} from './lib/auth.js';
import {isXPost} from './lib/xpost.js';
import {connect, disconnect} from './lib/firecrawl.js';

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
let tab; // Kept up to date, so Save can ask for site access the moment it is clicked.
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
  [tab] = await chrome.tabs.query({active: true, currentWindow: true});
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
    row.className = 'row';
    const bin = button('🗑', async (self) => {
      if (self.textContent === '🗑') { self.textContent = 'Delete?'; return; }
      self.disabled = true;
      await trash(save);
    });
    bin.className = 'bin';
    bin.title = 'Move to Drive trash';
    bin.ariaLabel = `Delete ${save.title}`;
    const item = make('li', {}, row, bin);
    item.addEventListener('mouseleave', () => { bin.textContent = '🗑'; });
    return item;
  }));
  el('export').hidden = saves.length === 0;
}

async function refresh() {
  try {
    const load = async () => {
      const files = await listSaves(deps);
      return cached((titles) => describe(files, titles, deps));
    };
    saves = await load();
    // Identical extra copies go to Drive's trash by themselves.
    if (extraCopies(saves).length && await removeCopies(saves, deps)) saves = await load();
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

async function trash(save) {
  await trashSave(save.id, deps);
  back();
  await refresh();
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
    note.page
      ? make('div', {className: 'page', textContent: note.page})
      : make('p', {className: 'muted', textContent: isXPost(note.url) ? 'No post text yet. Connect Firecrawl under Text of X posts, then press Save on the post.' : 'No page text yet. Open the page and press Save.'}),
    make('p', {textContent: 'Your notes'}),
    notes,
    make('div', {className: 'actions'},
      saveNotes,
      button('Export', async () => download(save.name, await readSave(save.id, deps))),
      button('Delete', async (self) => {
        if (self.textContent === 'Delete') { self.textContent = 'Click again to move to Drive trash'; return; }
        await trash(save);
      })),
  );
  el('browse').hidden = true;
  el('note').hidden = false;
}

el('save').addEventListener('click', () => attempt(async () => {
  const {id, url, title} = tab;
  // Chrome asks once per site. Saying no still saves the link.
  if (wantsPageText(url)) await chrome.permissions.request({origins: [`${new URL(url).origin}/*`]});
  el('save').disabled = true;
  await chrome.runtime.sendMessage({type: 'save', tab: {id, url, title}});
}));
el('signin').addEventListener('click', () => attempt(async () => { deps = drive(true); await refresh(); }));
el('export').addEventListener('click', () => attempt(async () => {
  download(`satchelink-export-${new Date().toISOString().slice(0, 10)}.md`, await exportAll(saves, deps));
}));
chrome.storage.onChanged.addListener((changes) => {
  if (!changes.state) return;
  attempt(changes.state.newValue?.status?.kind === 'saved' ? refresh : renderStatus);
});
chrome.tabs.onActivated.addListener(() => attempt(renderStatus));
chrome.tabs.onUpdated.addListener((id, change) => { if (change.url) attempt(renderStatus); });
const firecrawl = {storage: chrome.storage.local, fetch: (...args) => fetch(...args)};

async function renderKey() {
  const {firecrawlAuth, firecrawlKey} = await chrome.storage.local.get(['firecrawlAuth', 'firecrawlKey']);
  el('keyState').textContent = firecrawlAuth ? 'Connected ✓' : firecrawlKey ? 'Using your pasted key ✓' : 'Not connected.';
  el('connect').hidden = Boolean(firecrawlAuth);
  el('paste').hidden = Boolean(firecrawlAuth);
  el('forget').hidden = !firecrawlAuth && !firecrawlKey;
}

// Errors belong next to the button, not at the top of a long list.
async function firecrawlAction(work) {
  try { await work(); await renderKey(); } catch (error) { el('keyState').textContent = error.message; }
}
el('connect').addEventListener('click', () => firecrawlAction(() => {
  el('keyState').textContent = 'Waiting for Firecrawl sign-in…';
  return connect({
    ...firecrawl,
    redirectUri: chrome.identity.getRedirectURL(),
    launch: (url) => chrome.identity.launchWebAuthFlow({url, interactive: true}),
  });
}));
el('keep').addEventListener('click', () => firecrawlAction(async () => {
  const key = el('key').value.trim();
  if (!key) return;
  await chrome.storage.local.set({firecrawlKey: key});
  el('key').value = ''; // Never shown again.
}));
el('forget').addEventListener('click', () => firecrawlAction(() => disconnect(firecrawl)));
await attempt(renderKey);
await attempt(refresh);
