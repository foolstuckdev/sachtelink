import {view} from './lib/state.js';
import {listSaves, readSave, trashSave, restoreSave, editSave} from './lib/store.js';
import {mergeNotes} from './lib/merge.js';
import {homeOf, signOut} from './lib/home.js';
import {deviceStore} from './lib/local.js';
import {describe, exportAll, extraCopies, removeCopies, addPostText} from './lib/library.js';
import {parseNote, setNotes, sameLink, wantsPageText, cleanTitle, setSummary} from './lib/note.js';
import {drive, cached} from './lib/auth.js';
import {isXPost, fetchPost, keptText, forgetText} from './lib/xpost.js';
import {withCredential} from './lib/firecrawl.js';
import {site, dayLabel, timeLabel, meta, blocks, inline, search, friendly, unsavable, announcement} from './lib/ui.js';
import {autosave} from './lib/draft.js';
import {renderSettings, wireSettings, postsOn, connectPosts} from './lib/settings.js';
import {offerPosts} from './lib/onboard.js';
import {summaryBox, readAloud, cancelSummary} from './lib/reader.js';
import {questions} from './lib/chat.js';
import {readable} from './lib/summary.js';
import {addAnswer} from './lib/note.js';

const el = (id) => document.getElementById(id);
const make = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const icon = (d) => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${d}"/></svg>`;
const BIN = icon('M2.5 4h11M6 4V2.5h4V4M4 4l.7 9.5h6.6L12 4');
const BACK = icon('M10 3L5 8l5 5');
const DOWN = icon('M8 2.5v7.5M4.5 7L8 10.5 11.5 7M3 13.5h10');
const CHECK = icon('M3 8.5l3.5 3.5L13 4.5');
const PENCIL = icon('M10.5 2.5l3 3L6 13H3v-3zM9 4l3 3');
const SPARK = icon('M7 2.5L8.3 6 11.8 7.3 8.3 8.6 7 12 5.7 8.6 2.2 7.3 5.7 6zM12.5 10.5v3M11 12h3');
const SPEAKER = icon('M3 6h2.5L9 3v10L5.5 10H3zM11.5 5.5a3.5 3.5 0 010 5');
const PAUSE = icon('M5.5 3.5v9M10.5 3.5v9');
const PLAY = icon('M5 3.5l7.5 4.5L5 12.5z');
const CLOSE = icon('M4 4l8 8M12 4l-8 8');
const SEND = icon('M8 13V3.5M4 7l4-4 4 4');
const STOP = icon('M5 5h6v6H5z');
const NOTE_ADD = icon('M8.5 2.5H3v11h9.5V8M12 1.5v5M9.5 4h5M5.5 8.5h3M5.5 11h4.5');
const ALERT = icon('M8 2.5l6 11H2zM8 6.5v3.2M8 11.7v.1');

let saves = [];
let loaded = false;
let tab; // Kept up to date, so Save can ask for site access the moment it is clicked.
let open; // The save being read: {autosave, id}.
let chat; // Its question panel.
let screen = 'library';
let visit = 0; // Goes up on every move, so a slow load cannot paint over a newer screen.
let place = {scroll: 0, id: ''}; // Where you were in the library.
const tried = new Set(); // Posts already asked for, so a failure does not spend credits again.
let writes = Promise.resolve(); // One change to a note at a time.
const inTurn = (work) => (writes = writes.catch(() => {}).then(work));
let fade;
const deps = {local: deviceStore()}; // Everything you see and do is on this device first.
let home; // 'drive', 'local', or not chosen yet.
let revisiting = false; // Back on the welcome screen by choice, from the banner.
// The worker copies it to Drive behind you.
const requestSync = () => { if (home === 'drive') chrome.runtime.sendMessage({type: 'sync'}); };

// One message at the bottom, always on screen, with the way out of it.
let toastTimer;
function toast(text, label, action, lasts, tone = 'ok') {
  const box = el('toast');
  const [mark, words, button] = box.children;
  box.className = tone;
  mark.innerHTML = tone === 'error' ? ALERT : CHECK; // Fixed markup from this file only.
  clearTimeout(toastTimer);
  words.textContent = text;
  button.textContent = label ?? 'Dismiss';
  button.hidden = !label && Boolean(lasts); // A passing note needs no button.
  button.onclick = () => { box.hidden = true; if (action) attempt(action); };
  box.hidden = false;
  if (lasts) toastTimer = setTimeout(() => { box.hidden = true; }, lasts);
}

const silentToken = async () => (await chrome.identity.getAuthToken({interactive: false})).token;
async function useHome() {
  home = await homeOf(chrome.storage.local, silentToken);
}

async function signIn() {
  await drive(true).getToken();
  await chrome.storage.local.set({home: 'drive', sync: {error: ''}});
  await refresh();
  requestSync();
}

async function chooseLocal() {
  await chrome.storage.local.set({home: 'local'});
  await refresh();
}

// Every failure says what happened and offers the next step.
async function attempt(work) {
  try {
    await work();
  } catch (error) {
    console.warn('[satchelink]', error); // The plain message leaves the detail out; it is here.
    const {text, action} = friendly(error);
    if (action === 'signin') toast(text, 'Sign in', signIn, undefined, 'error');
    else toast(text, 'Retry', work, undefined, 'error');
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

// An icon on its own, named for those who cannot see it.
function tool(contents, label, onClick, className = '') {
  const node = make('button', {className: `icon ${className}`, title: label, ariaLabel: label});
  node.innerHTML = contents; // Fixed markup from this file only.
  node.addEventListener('click', () => attempt(() => onClick(node)));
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
  if (done && !saving) el('save').innerHTML = `${CHECK}Saved`;
  else el('save').textContent = saving ? 'Saving…' : 'Save';
  // Saving again keeps a new highlight or newer page text, so it stays pressable.
  el('save').title = done ? 'Save again to update the page text' : 'Save this page (Alt+Shift+S)';
  el('save').className = done ? 'done' : 'primary';
  el('save').disabled = !loaded || saving || Boolean(reason);
  clearTimeout(fade);
  if (saving) fade = setTimeout(() => attempt(renderStatus), 125_000);
  if (status.startsWith('The last save')) toast("The last save didn't finish", undefined, undefined, undefined, 'error');
}

function row(save) {
  const main = make('button', {className: 'row'},
    make('span', {className: 'name', textContent: save.title}),
    make('span', {className: 'meta', textContent: meta(save, timeLabel(new Date(save.createdTime)))}));
  main.dataset.id = save.id;
  main.addEventListener('click', () => attempt(() => show(save)));
  return make('li', {className: 'save'}, main, tool(BIN, `Delete ${save.title}`, (self) => busy(self, '', () => trash(save)), 'bin'));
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
    ? (found.length ? `${found.length} of ${saves.length}` : `No matches for "${el('search').value.trim()}"`)
    : `${saves.length} saved`;
  el('empty').hidden = saves.length > 0;
  el('search').hidden = saves.length < 6; // Nothing to search through yet.
  el('count').hidden = !el('search').value.trim();
  attempt(renderBanner);
}

// One line above the library: the offer to sync, or why syncing has stopped.
async function renderBanner() {
  const {bannerClosed, sync} = await chrome.storage.local.get(['bannerClosed', 'sync']);
  const stuck = home === 'drive' && sync?.error;
  const offer = home === 'local' && saves.length > 0 && !bannerClosed;
  el('banner').hidden = !stuck && !offer;
  const held = home === 'drive' ? await deps.local.held() : 0;
  el('ask').hidden = !held;
  el('askText').textContent = `Deleted ${held} ${held === 1 ? 'save' : 'saves'} while signed out.`;
  el('bannerClose').hidden = Boolean(stuck);
  if (stuck) {
    const {text, action} = friendly(new Error(sync.error));
    el('bannerGo').replaceChildren(`${text} Changes are waiting. `, make('strong', {textContent: action === 'signin' ? 'Sign in →' : 'Retry →'}));
  } else {
    el('bannerGo').replaceChildren('Saved on this device only. ', make('strong', {textContent: 'Take it everywhere →'}));
  }
}

async function refresh() {
  await useHome();
  // Not chosen yet: ask, on the library screen only.
  if (!home && screen === 'library') go('welcome');
  else if (home && screen === 'welcome' && !revisiting) go('library');
  await renderStatus();
  const load = async () => {
    const files = await listSaves(deps);
    return cached((titles) => describe(files, titles, deps));
  };
  saves = await load();
  // Identical extra copies are removed, and you are told.
  const removed = extraCopies(saves).length ? await removeCopies(saves, deps) : 0;
  if (removed) {
    saves = await load();
    toast(removed === 1 ? 'Removed a duplicate' : `Removed ${removed} duplicates`, undefined, undefined, 4000);
    requestSync();
  }
  loaded = true;
  renderList();
  await renderStatus();
}

// The welcome screen, first time or from the banner.
async function renderWelcome() {
  el('postsOffer').hidden = await postsOn();
  el('chooseLocal').textContent = home === 'local' ? 'Not now' : 'Use without signing in';
}

// Once the choice is made: the library, then Firecrawl's window if the box is ticked.
async function start(choose) {
  const wanted = el('withPosts').checked && !el('postsOffer').hidden;
  await choose();
  revisiting = false;
  if (screen === 'welcome') go('library');
  const result = await offerPosts({wanted, connected: await postsOn(), connect: () => {
    toast('Approve Firecrawl in the new window…');
    return connectPosts();
  }});
  if (result === 'on') toast('Full text is on', undefined, undefined, 4000);
  if (result === 'off') toast('Full text is off', 'Turn on', showSettings, 8000);
}

const reading = readAloud({
  bar: el('player'), make, tool, storage: chrome.storage.local, toast: (text) => toast(text, undefined, undefined, 5000, 'error'),
  icons: {pause: PAUSE, play: PLAY, close: CLOSE},
});

// Kept in the file, so it syncs and is made only once.
async function keepSummary(id, summary) {
  await inTurn(() => editSave(id, (content) => setSummary(content, summary), deps));
  requestSync();
}

// The only place a screen is shown or hidden, so two can never show at once.
function go(next) {
  if (screen === 'library') place.scroll = scrollY;
  screen = next;
  visit++;
  el('here').hidden = el('browse').hidden = next !== 'library';
  el('welcome').hidden = next !== 'welcome';
  if (next === 'welcome') attempt(renderWelcome);
  el('note').hidden = next !== 'note';
  el('composer').hidden = true;
  el('composer').replaceChildren();
  chat?.end();
  chat = undefined;
  reading.stop();
  el('prefs').hidden = next !== 'settings';
  scrollTo(0, next === 'library' ? place.scroll : 0);
}

// Leaving a note sends what you typed; the screen changes without waiting for it.
function leave() {
  const sent = open?.autosave.flush();
  open = undefined;
  return sent;
}

async function back() {
  const from = screen;
  const sent = leave();
  go('library');
  if (from === 'settings') el('settings').focus();
  else el('list').querySelector(`[data-id="${CSS.escape(place.id)}"]`)?.focus({preventScroll: true});
  await sent;
  await refresh();
}

async function showSettings() {
  attempt(leave);
  go('settings');
  el('prefsTitle').focus();
  await renderSettings();
}

async function trash(save) {
  await open?.autosave.flush();
  cancelSummary(save.id);
  await trashSave(save.id, deps);
  requestSync();
  if (screen === 'note') await back();
  else await refresh();
  toast('Deleted', 'Undo', async () => {
    await restoreSave(save.id, deps);
    requestSync();
    await refresh();
  }, 8000);
}

const send = (...args) => fetch(...args);
const getPostText = (url) => keptText(url, chrome.storage.local,
  () => withCredential({storage: chrome.storage.local, fetch: send}, (key) => fetchPost(url, key, send)));
const dim = (textContent) => make('p', {className: 'dim', textContent, role: 'status'});

const rich = (text) => inline(text).map(({text: words, bold, href}) =>
  href ? make('a', {href, textContent: words, target: '_blank', rel: 'noreferrer'}) : bold ? make('strong', {textContent: words}) : words);

// Copied images are in the note; any that could not be copied still point at X.
function picture(src) {
  const node = make('img', {src, alt: 'Image from the saved page', loading: 'lazy', referrerPolicy: 'no-referrer'});
  node.addEventListener('error', () => node.replaceWith(make('a', {href: src, textContent: 'Image unavailable', target: '_blank', rel: 'noreferrer'})));
  return node;
}

function article(page) {
  const box = make('div', {className: 'page'});
  let list;
  for (const {type, text, level, ordered, src} of blocks(page)) {
    if (type !== 'li') list = undefined;
    if (type === 'li') {
      if (!list || list.tagName !== (ordered ? 'OL' : 'UL')) box.append(list = make(ordered ? 'ol' : 'ul'));
      list.append(make('li', {}, ...rich(text)));
    } else if (type === 'img') box.append(picture(src));
    else if (type === 'hr') box.append(make('hr'));
    else if (type === 'code') box.append(make('pre', {textContent: text}));
    else if (type === 'quote') box.append(make('blockquote', {}, ...rich(text)));
    else box.append(make(type === 'h' ? (level === 1 ? 'h3' : 'h4') : 'p', {}, ...rich(text)));
  }
  return box;
}

// A post saved without its text gets it on opening, once Firecrawl is on.
async function fillPostText(box, save, url) {
  const {firecrawlAuth, firecrawlKey} = await chrome.storage.local.get(['firecrawlAuth', 'firecrawlKey']);
  if (!firecrawlAuth && !firecrawlKey) {
    box.replaceChildren(dim('Link only.'), button('Turn on full text', showSettings));
    return;
  }
  const again = () => { tried.delete(save.id); return fillPostText(box, save, url); };
  if (tried.has(save.id)) {
    box.replaceChildren(dim("Couldn't get the full text."), button('Retry', again));
    return;
  }
  tried.add(save.id);
  box.replaceChildren(dim('Getting full text…'));
  try {
    let text;
    const fetched = await getPostText(url);
    await inTurn(() => addPostText({id: save.id, url}, {...deps, fetchPost: async () => (text = fetched)}));
    requestSync();
    tried.delete(save.id);
    await forgetText(url, chrome.storage.local); // It is in Drive now.
    box.replaceChildren(article(text));
  } catch (error) {
    box.replaceChildren(dim(friendly(error).text), button('Retry', again));
  }
}

async function show(save) {
  attempt(leave);
  place.id = save.id;
  go('note');
  const here = visit;
  const bar = make('div', {className: 'bar'}, tool(BACK, 'Back', back), make('span', {className: 'spacer'}));
  const heading = make('h2', {textContent: save.title, tabIndex: -1});
  el('note').replaceChildren(bar, heading, dim('Opening…'));
  heading.focus();

  await writes.catch(() => {});
  const markdown = await readSave(save.id, deps);
  const key = `draft:${save.id}`;
  // Typing that was never saved. Older ones are filed under the Drive id.
  const keys = [key, ...(save.driveId ? [`draft:${save.driveId}`] : [])];
  const drafts = await chrome.storage.local.get(keys);
  const left = keys.map((each) => drafts[each]).find((value) => value !== undefined);
  if (here !== visit) return; // You have moved on.
  const note = parseNote(markdown);
  // Joined with anything that has arrived since it was typed.
  const draft = left === undefined ? undefined : mergeNotes(undefined, left, note.notes);
  let shown = note.notes; // What the box was last in step with.

  const notes = make('textarea', {id: 'notes', rows: 2, value: draft ?? note.notes, placeholder: 'Add a note', ariaLabel: 'Your note'});
  // Closed, the note is read under the date; open, it is written at the bottom.
  const compose = (opened) => {
    if (opened) chat?.close(); // One box at the bottom at a time.
    el('composer').hidden = !opened;
    writing.ariaExpanded = String(opened);
    paint();
    if (opened) notes.focus();
  };
  const writing = tool(PENCIL, 'Note', () => compose(el('composer').hidden), 'pencil');
  const said = make('button', {className: 'said', title: 'Edit note'});
  said.addEventListener('click', () => compose(true));
  const paint = () => {
    said.textContent = notes.value.trim();
    said.hidden = !said.textContent || !el('composer').hidden;
    writing.classList.toggle('has', Boolean(said.textContent));
  };
  notes.addEventListener('keydown', (e) => {
    const done = e.key === 'Escape' || ((e.metaKey || e.ctrlKey) && e.key === 'Enter');
    if (!done) return;
    e.preventDefault();
    e.stopPropagation(); // Escape here closes the note, not the page.
    keeper.flush();
    compose(false);
    writing.focus();
  });
  const hint = make('p', {className: 'hint', role: 'status'});
  const keeper = autosave({
    id: save.id,
    storage: chrome.storage.local,
    // Read again first, so text highlighted since opening is kept.
    write: (value) => inTurn(async () => {
      let next;
      // Notes that arrived from elsewhere while you typed are kept too.
      await editSave(save.id, (content) => {
        next = mergeNotes(shown, value.trim(), parseNote(content).notes);
        return setNotes(content, next);
      }, deps);
      shown = next;
      if (next !== value.trim() && notes.value === value) notes.value = next;
      paint();
      requestSync();
    }),
    onState: (state, error) => {
      hint.textContent = state === 'saving' ? 'Saving…' : state === 'saved' ? 'Saved'
        : `Not saved yet. Kept on this device. ${friendly(error).text}`;
    },
  });
  notes.addEventListener('input', () => { paint(); attempt(() => keeper.change(notes.value)); });
  notes.addEventListener('blur', () => keeper.flush());
  if (draft !== undefined) attempt(async () => { await keeper.change(draft); await keeper.flush(); });
  open = {autosave: keeper, id: save.id, async pulled() {
    const latest = parseNote(await readSave(save.id, deps)).notes;
    if (notes.value.trim() === shown) notes.value = shown = latest; // Untouched: just show it.
    paint();
  }};
  if (left !== undefined) attempt(() => chrome.storage.local.remove(keys.slice(1)));

  const asking = button('Ask about this article…', () => chat.open(), 'ask');
  asking.ariaExpanded = 'false';
  chat = questions({
    dock: el('chat'), make, button, tool, article, icons: {send: SEND, stop: STOP, add: NOTE_ADD, done: CHECK, close: CLOSE},
    load: async () => {
      const latest = parseNote(await readSave(save.id, deps));
      return readable([...latest.highlights, latest.page].join('\n\n'));
    },
    keep: async (question, reply) => {
      await keeper.flush();
      await inTurn(() => editSave(save.id, (content) => addAnswer(content, question, reply), deps));
      await open?.pulled();
      requestSync();
    },
    onOpen: (opened) => {
      asking.ariaExpanded = String(opened);
      asking.hidden = opened; // The real box is at the bottom: two would be one too many.
      if (opened) compose(false);
      else asking.focus();
    },
  });
  const when = note.saved ? new Date(note.saved) : new Date(save.createdTime);
  const body = make('div');
  // The speaker in the bar reads the article; the one on the summary reads the summary.
  const speak = reading.supported ? tool(SPEAKER, 'Listen to article', (self) => reading.start(
    [...el('note').querySelectorAll('blockquote, .page p, .page li, .page h3, .page h4')].filter((node) => !summary.box.contains(node)),
    'article', self)) : undefined;
  const speakSummary = reading.supported ? tool(SPEAKER, 'Listen to summary', (self) => reading.start(
    [...summary.box.querySelectorAll('.page p, .page li')], 'summary', self)) : undefined;
  const summary = summaryBox({
    id: save.id, make, button, article, listen: speakSummary, keep: keepSummary,
    toast: (text) => toast(text, undefined, undefined, 5000, 'error'),
    load: async () => parseNote(await readSave(save.id, deps)),
  });
  bar.append(
    tool(SPARK, 'Summarize', () => summary.ask()),
    ...(speak ? [speak] : []),
    writing,
    tool(DOWN, 'Export this save', (self) => busy(self, '', async () => {
      await keeper.flush();
      download(save.name, await readSave(save.id, deps));
    })),
    tool(BIN, 'Delete', (self) => busy(self, '', () => trash(save))));
  el('note').replaceChildren(
    bar,
    heading,
    make('p', {className: 'dim'},
      ...(note.url ? [make('a', {href: note.url, textContent: site(note.url), title: note.url, target: '_blank', rel: 'noreferrer'}), ' · '] : []),
      `${dayLabel(when)}, ${timeLabel(when)}`),
    said,
    summary.box,
    asking,
    ...note.highlights.map((text) => make('blockquote', {textContent: text})),
    body,
  );
  el('composer').replaceChildren(notes, hint);
  compose(false);
  summary.show(note.summary);
  if (note.page) body.append(article(note.page));
  else if (isXPost(note.url)) await fillPostText(body, save, note.url);
  else body.append(dim('Link only. Press Save on the page to add its text.'));
}

el('save').addEventListener('click', () => attempt(async () => {
  const {id, url, title} = tab;
  // Chrome asks once per site. Saying no still saves the link.
  if (wantsPageText(url)) await chrome.permissions.request({origins: [`${new URL(url).origin}/*`]});
  el('save').disabled = true;
  await chrome.runtime.sendMessage({type: 'save', tab: {id, url, title}});
}));
el('export').addEventListener('click', (e) => attempt(() => busy(e.currentTarget, '', async () => {
  const text = await exportAll(saves, deps, (n) => toast(`Exporting ${n} of ${saves.length}…`));
  download(`satchelink-export-${new Date().toISOString().slice(0, 10)}.md`, text);
  toast(`Exported ${saves.length} ${saves.length === 1 ? 'save' : 'saves'}`, undefined, undefined, 4000);
})));
el('settings').addEventListener('click', () => attempt(showSettings));
el('prefsBack').addEventListener('click', () => attempt(back));
wireSettings({
  signIn,
  signOut: async () => {
    await signOut(chrome.storage.local, chrome.identity, (url) => fetch(url, {mode: 'no-cors'}));
    go('library'); // refresh() sends you on to the welcome screen.
    await refresh();
    el('welcomeTitle').focus();
  },
  count: () => saves.length,
});
el('chooseDrive').addEventListener('click', (e) => attempt(() => busy(e.currentTarget, '', async () => {
  el('welcomeState').textContent = 'Signing in…';
  try { await start(signIn); } finally { el('welcomeState').textContent = ''; }
})));
el('bannerGo').addEventListener('click', (e) => attempt(async () => {
  if (home !== 'local') {
    // Sync is stuck: sign in if that is why, otherwise try again.
    const {sync} = await chrome.storage.local.get('sync');
    if (friendly(new Error(sync?.error ?? '')).action !== 'signin') return requestSync();
    return busy(el('bannerGo'), '', signIn);
  }
  revisiting = true;
  go('welcome');
  el('welcomeTitle').focus();
}));
el('chooseLocal').addEventListener('click', () => attempt(() => start(chooseLocal)));
for (const [id, alsoInDrive] of [['askKeep', false], ['askDelete', true]]) {
  el(id).addEventListener('click', () => attempt(async () => {
    await deps.local.release(alsoInDrive);
    requestSync();
    await refresh();
  }));
}
el('bannerClose').addEventListener('click', () => attempt(async () => {
  await chrome.storage.local.set({bannerClosed: true});
  el('banner').hidden = true;
}));
el('search').addEventListener('input', renderList);

document.addEventListener('keydown', (e) => {
  const typing = e.target.matches('input, textarea');
  if (screen !== 'library') {
    if (e.key === 'Escape') attempt(back);
    else if (open && (e.metaKey || e.ctrlKey) && ['s', 'Enter'].includes(e.key)) { e.preventDefault(); open.autosave.flush(); }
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
addEventListener('pagehide', () => { reading.stop(); open?.autosave.flush(); });
// Back online: send what was waiting.
addEventListener('online', () => requestSync());

chrome.storage.onChanged.addListener((changes) => {
  if (changes.sync) {
    const {changed, switched} = changes.sync.newValue ?? {};
    attempt(!changed ? renderBanner : async () => {
      if (switched && screen === 'note') await back(); // It belongs to the other account.
      await refresh();
      await open?.pulled();
    });
  }
  if (!changes.state) return;
  const said = announcement(changes.state.oldValue, changes.state.newValue);
  if (said?.settings) toast(said.text, 'Turn on', showSettings, 6000);
  else if (said) toast(said.text, said.retry ? 'Retry' : undefined, said.retry ? async () => el('save').click() : undefined, said.retry ? undefined : 3000, said.retry ? 'error' : 'ok');
  attempt(changes.state.newValue?.status?.kind === 'saved' ? refresh : renderStatus);
});
chrome.tabs.onActivated.addListener(() => attempt(renderStatus));
chrome.tabs.onUpdated.addListener((id, change) => { if (change.url || change.title) attempt(renderStatus); });
await attempt(refresh);
requestSync();
// Shows the shortcut Chrome really gave us, if any.
const commands = await chrome.commands?.getAll() ?? [];
const shortcut = commands.find((command) => command.name === 'save-page')?.shortcut;
if (shortcut) el('shortcut').textContent = `, or ${shortcut}`;
