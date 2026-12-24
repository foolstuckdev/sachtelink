import {view} from './lib/state.js';
import {listSaves, readSave, trashSave, restoreSave, updateSave} from './lib/drive.js';
import {describe, exportAll, extraCopies, removeCopies, addPostText} from './lib/library.js';
import {parseNote, setNotes, sameLink, wantsPageText, cleanTitle} from './lib/note.js';
import {drive, cached} from './lib/auth.js';
import {isXPost, fetchPost} from './lib/xpost.js';
import {withCredential} from './lib/firecrawl.js';
import {site, dayLabel, timeLabel, meta, blocks, search, friendly, unsavable} from './lib/ui.js';
import {autosave} from './lib/draft.js';
import {renderSettings, wireSettings} from './lib/settings.js';

const el = (id) => document.getElementById(id);
const make = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const BIN = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 4h11M6 4V2.5h4V4M4 4l.7 9.5h6.6L12 4"/></svg>';

let saves = [];
let loaded = false;
let signedOut = false;
let tab; // Kept up to date, so Save can ask for site access the moment it is clicked.
let open; // The save being read: {autosave, id, scroll}.
let fade;
let deps = drive(false); // Quiet until you ask to sign in.

// One message at the bottom, always on screen, with the way out of it.
let toastTimer;
function toast(text, label, action, lasts) {
  const box = el('toast');
  const [words, button] = box.children;
  clearTimeout(toastTimer);
  words.textContent = text;
  button.textContent = label ?? 'Dismiss';
  button.onclick = () => { box.hidden = true; if (action) attempt(action); };
  box.hidden = false;
  if (lasts) toastTimer = setTimeout(() => { box.hidden = true; }, lasts);
}

async function signIn() {
  deps = drive(true);
  await refresh();
}

// Every failure says what happened and offers the next step.
async function attempt(work) {
  try {
    await work();
  } catch (error) {
    const {text, action} = friendly(error);
    if (action === 'signin') toast(text, 'Sign in', signIn);
    else toast(text, 'Try again', work);
  }
}

// The button shows it is working, and cannot be pressed twice.
async function busy(button, label, work) {
  const before = [...button.childNodes];
  button.disabled = true;
  if (label) button.textContent = label;
  try {
    await work();
  } finally {
    button.disabled = false;
    button.replaceChildren(...before);
  }
}

function button(text, onClick, className = '') {
  const node = make('button', {textContent: text, className});
  node.addEventListener('click', () => attempt(() => onClick(node)));
  return node;
}

// A first press asks, a second does it. It backs down by itself.
function deleter(className, contents, name, work) {
  const node = make('button', {className, title: 'Move to Drive trash', ariaLabel: `Delete ${name}`});
  let armed = false;
  let timer;
  const disarm = () => {
    clearTimeout(timer);
    armed = false;
    node.classList.remove('armed');
    node.ariaLabel = `Delete ${name}`;
    node.innerHTML = contents; // Fixed markup from this file only.
  };
  disarm();
  node.addEventListener('click', () => attempt(async () => {
    if (armed) return busy(node, 'Deleting…', work);
    armed = true;
    node.textContent = 'Delete?';
    node.ariaLabel = `Press again to move ${name} to Drive trash`;
    node.classList.add('armed');
    timer = setTimeout(disarm, 4000);
  }));
  for (const event of ['blur', 'mouseleave']) node.addEventListener(event, disarm);
  node.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); disarm(); } });
  return node;
}

function download(name, text) {
  const href = URL.createObjectURL(new Blob([text], {type: 'text/markdown'}));
  make('a', {href, download: name}).click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

async function renderStatus() {
  const {state = {}} = await chrome.storage.local.get('state');
  [tab] = await chrome.tabs.query({active: true, currentWindow: true});
  const url = tab?.url ?? '';
  const here = saves.some((save) => sameLink(save.url, url)) ? [{url}] : [];
  const {status, busy: saving, button: label} = view({...state, recent: here}, url, Date.now());
  const reason = unsavable(url);
  const done = label.startsWith('Already');
  el('pageTitle').textContent = cleanTitle(tab?.title ?? '') || 'This page';
  el('pageSite').textContent = reason || site(url);
  el('pageSite').classList.toggle('one', !reason);
  el('save').textContent = saving ? 'Saving…' : done ? 'Saved ✓' : 'Save';
  // Saving again keeps a new highlight or newer page text, so it stays pressable.
  el('save').title = done ? 'Save again to update the page text' : 'Save this page (Alt+Shift+S)';
  el('save').className = done ? 'done' : 'primary';
  el('save').disabled = !loaded || saving || Boolean(reason);
  el('status').textContent = status;
  clearTimeout(fade);
  if (status && state.status?.kind === 'saved') fade = setTimeout(() => attempt(renderStatus), 8500);
  if (saving) fade = setTimeout(() => attempt(renderStatus), 125_000);
  el('folder').hidden = !state.folderId || signedOut;
  el('folder').href = `https://drive.google.com/drive/folders/${encodeURIComponent(state.folderId ?? '')}`;
  el('account').textContent = state.email && !signedOut ? `Saving to ${state.email}` : '';
}

function row(save) {
  const main = make('button', {className: 'row'},
    make('span', {className: 'name', textContent: save.title}),
    make('span', {className: 'meta', textContent: meta(save, timeLabel(new Date(save.createdTime)))}));
  main.dataset.id = save.id;
  main.addEventListener('click', () => attempt(() => show(save)));
  return make('li', {className: 'save'}, main, deleter('bin', BIN, save.title, () => trash(save)));
}

function renderList() {
  const found = search(saves, el('search').value);
  const items = [];
  let day;
  for (const save of found) {
    const label = dayLabel(new Date(save.createdTime));
    if (label !== day) items.push(make('li', {className: 'day', textContent: (day = label)}));
    items.push(row(save));
  }
  const focused = document.activeElement?.dataset?.id; // A redraw must not drop your place.
  el('list').replaceChildren(...items);
  if (focused) el('list').querySelector(`[data-id="${CSS.escape(focused)}"]`)?.focus({preventScroll: true});
  el('count').textContent = !saves.length ? '' : el('search').value.trim()
    ? (found.length ? `${found.length} of ${saves.length}` : `No save matches "${el('search').value.trim()}".`)
    : `${saves.length} saved`;
  el('empty').hidden = saves.length > 0 || signedOut;
  el('search').hidden = saves.length === 0;
  el('export').hidden = saves.length === 0;
}

async function refresh() {
  await renderStatus();
  try {
    const load = async () => {
      const files = await listSaves(deps);
      return cached((titles) => describe(files, titles, deps));
    };
    saves = await load();
    // Identical extra copies go to Drive's trash, and you are told.
    const removed = extraCopies(saves).length ? await removeCopies(saves, deps) : 0;
    if (removed) {
      saves = await load();
      toast(`Moved ${removed} identical ${removed === 1 ? 'copy' : 'copies'} to Drive trash.`);
    }
    loaded = true;
    signedOut = false;
    el('signedout').hidden = true;
    renderList();
  } catch (error) {
    loaded = true; // Saving signs you in by itself, so the button still works.
    const {text, action} = friendly(error);
    signedOut = action === 'signin';
    el('signedout').hidden = !signedOut;
    el('search').hidden = saves.length === 0;
    el('count').textContent = signedOut ? '' : `Couldn't load your saves.`;
    if (!signedOut) toast(text, 'Try again', refresh);
  }
  await renderStatus();
}

// Settings is a view of this panel, like reading a save.
async function showSettings() {
  if (open) await back();
  el('browse').hidden = true;
  el('prefs').hidden = false;
  scrollTo(0, 0);
  el('prefsTitle').focus();
  await renderSettings();
}

function closeSettings() {
  el('prefs').hidden = true;
  el('browse').hidden = false;
  el('settings').focus();
}

async function back() {
  const {autosave: saving, id, scroll} = open ?? {};
  open = undefined;
  el('note').hidden = true;
  el('browse').hidden = false;
  scrollTo(0, scroll ?? 0);
  el('list').querySelector(`[data-id="${CSS.escape(id ?? '')}"]`)?.focus({preventScroll: true});
  await saving?.flush();
  await refresh();
}

async function trash(save) {
  await open?.autosave.flush();
  await trashSave(save.id, deps);
  if (open) await back();
  else await refresh();
  toast(`Moved "${save.title}" to Drive trash.`, 'Undo', async () => {
    await restoreSave(save.id, deps);
    await refresh();
  }, 8000);
}

const send = (...args) => fetch(...args);
const firecrawlDeps = {storage: chrome.storage.local, fetch: send};
const getPostText = (url) => withCredential(firecrawlDeps, (key) => fetchPost(url, key, send));

// Fetches the text of an earlier save, without going back to the post.
async function postTextOffer(save, note) {
  const {firecrawlAuth, firecrawlKey} = await chrome.storage.local.get(['firecrawlAuth', 'firecrawlKey']);
  if (!firecrawlAuth && !firecrawlKey) {
    return [make('p', {className: 'dim', textContent: 'Only the link was saved. To keep post text, turn it on in Settings.'}), button('Open Settings', showSettings)];
  }
  const why = make('p', {className: 'dim', role: 'status', textContent: 'Only the link was saved. Getting the text uses 1 Firecrawl credit.'});
  const get = make('button', {textContent: 'Get post text', className: 'primary'});
  get.addEventListener('click', () => busy(get, 'Getting text…', async () => {
    try {
      await open?.autosave.flush();
      await addPostText({id: save.id, url: note.url}, {...deps, fetchPost: getPostText});
      await show(save);
    } catch (error) {
      why.textContent = error.message; // Said here, next to the button.
    }
  }));
  return [why, get];
}

function pageSection(note) {
  if (!note.page) {
    return [make('p', {className: 'dim', textContent: 'Only the link was saved. Open the page and press Save to add its text.'})];
  }
  const box = make('div', {className: 'page short'});
  let list;
  for (const {type, text} of blocks(note.page)) {
    if (type !== 'li') list = undefined;
    if (type === 'li') {
      if (!list) box.append(list = make('ul'));
      list.append(make('li', {textContent: text}));
    } else box.append(make(type === 'h' ? 'h4' : 'p', {textContent: text}));
  }
  const more = button('Show all', () => {
    const short = box.classList.toggle('short');
    more.textContent = short ? 'Show all' : 'Show less';
    more.ariaExpanded = String(!short);
  });
  more.ariaExpanded = 'false';
  return [make('h3', {textContent: 'Page text'}), box, more];
}

async function show(save) {
  const scroll = scrollY;
  await open?.autosave.flush();
  const markdown = await readSave(save.id, deps);
  const note = parseNote(markdown);
  const key = `draft:${save.id}`;
  const draft = (await chrome.storage.local.get(key))[key]; // Typing that never reached Drive.

  const notes = make('textarea', {id: 'notes', value: draft ?? note.notes, placeholder: 'Why did you save this?'});
  const hint = make('p', {className: 'hint', textContent: 'Saved to Drive as you type.', role: 'status'});
  const keeper = autosave({
    id: save.id,
    storage: chrome.storage.local,
    // Read again first, so text highlighted since opening is kept.
    write: async (value) => updateSave(save.id, setNotes(await readSave(save.id, deps), value), deps),
    onState: (state, error) => {
      hint.textContent = state === 'saving' ? 'Saving…' : state === 'saved' ? 'Saved ✓'
        : `Not in Drive yet, but kept on this computer. ${friendly(error).text}`;
    },
  });
  notes.addEventListener('input', () => attempt(() => keeper.change(notes.value)));
  notes.addEventListener('blur', () => keeper.flush());
  if (draft !== undefined) attempt(async () => { await keeper.change(draft); await keeper.flush(); });

  const heading = make('h2', {textContent: save.title, tabIndex: -1});
  const when = note.saved ? new Date(note.saved) : new Date(save.createdTime);
  const exporting = button('Export', (self) => busy(self, 'Exporting…', async () => {
    await keeper.flush();
    download(save.name, await readSave(save.id, deps));
  }));
  el('note').replaceChildren(
    make('div', {className: 'bar'},
      button('← Back', back),
      make('span', {className: 'spacer'}),
      exporting,
      deleter('', 'Delete', save.title, () => trash(save))),
    heading,
    make('p', {className: 'dim'},
      ...(note.url ? [make('a', {href: note.url, textContent: site(note.url), title: note.url, target: '_blank', rel: 'noreferrer'}), ' · '] : []),
      `Saved ${dayLabel(when).replace(/^(Today|Yesterday)$/, (d) => d.toLowerCase())}, ${timeLabel(when)}`),
    make('h3', {}, make('label', {htmlFor: 'notes', textContent: 'Your notes'})),
    notes,
    hint,
    ...(note.highlights.length ? [make('h3', {textContent: 'Highlights'}), ...note.highlights.map((text) => make('blockquote', {textContent: text}))] : []),
    ...(!note.page && isXPost(note.url) ? await postTextOffer(save, note) : pageSection(note)),
  );
  open = {autosave: keeper, id: save.id, scroll};
  el('browse').hidden = true;
  el('prefs').hidden = true;
  el('note').hidden = false;
  scrollTo(0, 0);
  heading.focus();
}

el('save').addEventListener('click', () => attempt(async () => {
  const {id, url, title} = tab;
  // Chrome asks once per site. Saying no still saves the link.
  if (wantsPageText(url)) await chrome.permissions.request({origins: [`${new URL(url).origin}/*`]});
  el('save').disabled = true;
  await chrome.runtime.sendMessage({type: 'save', tab: {id, url, title}});
}));
el('signin').addEventListener('click', (e) => attempt(() => busy(e.currentTarget, 'Signing in…', signIn)));
el('export').addEventListener('click', (e) => attempt(() => busy(e.currentTarget, '', async () => {
  const text = await exportAll(saves, deps, (n) => toast(`Exporting ${n} of ${saves.length}…`));
  download(`satchelink-export-${new Date().toISOString().slice(0, 10)}.md`, text);
  toast(`Exported ${saves.length} saves.`, undefined, undefined, 4000);
})));
el('settings').addEventListener('click', () => attempt(showSettings));
el('prefsBack').addEventListener('click', closeSettings);
wireSettings({onDriveConnected: refresh});
el('search').addEventListener('input', renderList);

document.addEventListener('keydown', (e) => {
  const typing = e.target.matches('input, textarea');
  if (!el('prefs').hidden) {
    if (e.key === 'Escape') closeSettings();
    return;
  }
  if (open) {
    if (e.key === 'Escape') attempt(back);
    else if ((e.metaKey || e.ctrlKey) && ['s', 'Enter'].includes(e.key)) { e.preventDefault(); open.autosave.flush(); }
    return;
  }
  if (e.key === '/' && !typing) { e.preventDefault(); el('search').focus(); }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const rows = [...el('list').querySelectorAll('.row')];
    const at = rows.indexOf(document.activeElement);
    const next = rows[e.key === 'ArrowDown' ? at + 1 : Math.max(at - 1, 0)];
    if (next) { e.preventDefault(); next.focus(); }
  }
});
// Closing the panel: the draft is already on this computer; send it if there is time.
addEventListener('pagehide', () => open?.autosave.flush());

chrome.storage.onChanged.addListener((changes) => {
  if (!changes.state) return;
  attempt(changes.state.newValue?.status?.kind === 'saved' ? refresh : renderStatus);
});
chrome.tabs.onActivated.addListener(() => attempt(renderStatus));
chrome.tabs.onUpdated.addListener((id, change) => { if (change.url || change.title) attempt(renderStatus); });
await attempt(refresh);
