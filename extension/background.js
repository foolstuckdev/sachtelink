import {buildItem, fileName, toMarkdown, setPage, wantsPageText} from './lib/note.js';
import {accountEmail} from './lib/drive.js';
import {saveNote} from './lib/library.js';
import {isXPost, fetchPost, keptText, forgetText} from './lib/xpost.js';
import {withCredential} from './lib/firecrawl.js';
import {cached} from './lib/auth.js';
import {homeOf} from './lib/home.js';
import {deviceStore, deviceTable} from './lib/local.js';
import {sync} from './lib/sync.js';
import {saving, saved, failed} from './lib/state.js';
import {friendly} from './lib/ui.js';

export async function handle(info, tab, {save, readPage, fetchPost, forget, progress, remember, notify, now}) {
  try {
    await progress();
    await remember((state) => saving(state, 'Saving', Date.now(), tab?.url));
    const item = buildItem({...info, tabTitle: tab?.title}, now());
    // X posts are looked up by their link. Elsewhere only the page you are on is read.
    let page = '';
    let missing = '';
    if (isXPost(item.url)) {
      try {
        page = await fetchPost(item.url);
        if (page === undefined) missing = ' (link only: turn on full text in Settings)';
      } catch (error) {
        missing = ` (link only. ${friendly(error).text})`; // The link is still saved.
      }
    } else if (!info.linkUrl && wantsPageText(item.url)) {
      page = await readPage(tab?.id);
    }
    const result = await save({name: fileName(item), content: setPage(toMarkdown(item), page), url: item.url, text: item.text, page});
    if (page) await forget?.(item.url); // It is in Drive now.
    await remember((state) => saved(state, {...item, title: item.title + missing}, result, Date.now(), tab?.url));
    const what = !result?.existing ? item.title : `${result.updated ? 'Updated' : 'Already saved'}: ${item.title}`;
    await notify('Saved to Satchelink', what + missing);
  } catch (error) {
    console.warn('[satchelink] not saved:', error.message);
    await remember((state) => failed(state, error.message, Date.now(), tab?.url));
    await notify('Not saved', friendly(error).text);
  }
}

// Shown in the service worker console and on hover, to see where a save stops.
function step(text) {
  console.log('[satchelink]', text);
  chrome.action.setTitle({title: `Satchelink: ${text}`});
}

// One change at a time, so two quick saves do not overwrite each other.
let queue = Promise.resolve();
function remember(change) {
  queue = queue.catch(() => {}).then(async () => {
    const {state = {}} = await chrome.storage.local.get('state');
    await chrome.storage.local.set({state: change(state)});
  });
  return queue;
}

// One save at a time, or two quick clicks would both find no copy and make two.
let saves = Promise.resolve();
const inTurn = (work) => (saves = saves.catch(() => {}).then(work));

const silentToken = async () => (await chrome.identity.getAuthToken({interactive: false})).token;

// Drive, as sync uses it: never a sign-in window from the background.
const driveDeps = () => ({
  getToken: silentToken,
  dropToken: (token) => chrome.identity.removeCachedAuthToken({token}),
  fetch: async (url, init = {}) => {
    const request = `${init.method ?? 'GET'} ${new URL(url).pathname}`;
    step(request);
    const response = await fetch(url, init);
    step(`${request} → ${response.status}`);
    return response;
  },
});

async function syncOnce(table) {
  if (await homeOf(chrome.storage.local, silentToken) !== 'drive') return;
  const local = deviceStore(table);
  const report = (error, extra = {}) => chrome.storage.local.set({sync: {at: Date.now(), error, ...extra}});
  try {
    const remote = driveDeps();
    const email = await accountEmail(remote);
    const {syncAccount} = await chrome.storage.local.get('syncAccount');
    // Without knowing whose Drive this is, nothing is sent to it.
    if (!email) throw new Error('Google Drive: could not read which account is signed in.');
    const switched = Boolean(syncAccount) && email !== syncAccount;
    await chrome.storage.local.set({syncAccount: email});
    await local.claim();
    const {changed, folderId} = await sync(local, remote);
    // The old account's folder link means nothing to the new one.
    await remember((state) => ({...state, email, ...(switched && {folderId: undefined}), ...(folderId && {folderId})}));
    await report('', {changed: changed || switched, switched});
  } catch (error) {
    step(`not synced: ${error.message}`); // What is waiting goes next time.
    await report(error.message, {changed: error.changed});
  }
}

// One sync at a time. A change that arrives during one gets another after it.
let running = Promise.resolve();
let waiting;
export function syncNow(table = deviceTable()) {
  waiting ??= running = running.then(() => { waiting = undefined; return syncOnce(table); }).catch(() => {});
  return waiting;
}

// Runs inside the page: the longest article or main area, or else the whole body.
function pageText() {
  const areas = [...document.querySelectorAll('article, main, [role="main"]')];
  const best = areas.map((area) => area.innerText).sort((a, b) => b.length - a.length)[0] ?? '';
  return (best.length > 500 ? best : document.body.innerText).slice(0, 200_000);
}

export function chromeDeps(table = deviceTable()) {
  return {
    now: () => new Date(),
    // Replaces the last result, so an old tick never stands in for this save.
    progress: async () => {
      chrome.action.setBadgeBackgroundColor({color: '#6b7280'});
      chrome.action.setBadgeText({text: '…'});
      chrome.action.setTitle({title: 'Satchelink: saving'});
    },
    remember,
    forget: (url) => forgetText(url, chrome.storage.local),
    fetchPost: (url) => keptText(url, chrome.storage.local, () => {
      const send = (...args) => fetch(...args);
      return withCredential({storage: chrome.storage.local, fetch: send}, (key) => {
        step('asking Firecrawl for the post');
        return fetchPost(url, key, send);
      });
    }),
    readPage: async (tabId) => {
      try {
        const [{result}] = await chrome.scripting.executeScript({target: {tabId}, func: pageText});
        step(`read ${result.length} characters from the page`);
        return result;
      } catch (error) {
        step(`page text not read: ${error.message}`); // The link is still saved.
        return '';
      }
    },
    // Onto this device at once. Drive hears about it afterwards.
    save: (file) => inTurn(() => cached((titles) => saveNote(file, titles, {local: deviceStore(table)}))),
    // The badge shows the result even when macOS notifications are off for Chrome.
    notify: async (title, message) => {
      const saved = title.startsWith('Saved');
      chrome.action.setBadgeBackgroundColor({color: saved ? '#16875b' : '#c0392b'});
      chrome.action.setBadgeText({text: saved ? '✓' : '!'});
      chrome.action.setTitle({title: `${title}: ${message}`});
      // A failure stays until the next save; a success clears itself.
      if (saved) setTimeout(() => chrome.action.setBadgeText({text: ''}), 4000);
      await chrome.notifications.create({type: 'basic', iconUrl: 'icons/128.png', title, message});
    },
  };
}

if (globalThis.chrome) {
  const soon = () => chrome.alarms.create('sync', {periodInMinutes: 5}); // Retries, and brings in other devices.
  chrome.runtime.onStartup.addListener(() => { soon(); syncNow(); });
  chrome.alarms.onAlarm.addListener(({name}) => { if (name === 'sync') syncNow(); });
  chrome.runtime.onInstalled.addListener(() => {
    soon();
    chrome.contextMenus.create({id: 'send', title: 'Send to Satchelink', contexts: ['page', 'link', 'selection']});
  });
  const saveThenSync = async (info, tab) => { await handle(info, tab, chromeDeps()); await syncNow(); };
  chrome.contextMenus.onClicked.addListener(saveThenSync);
  chrome.commands.onCommand.addListener((command, tab) => {
    if (command === 'save-page') saveThenSync({pageUrl: tab.url}, tab);
  });
  chrome.sidePanel.setPanelBehavior({openPanelOnActionClick: true});
  // The panel asks; the worker saves, so closing the panel does not stop it.
  chrome.runtime.onMessage.addListener(({type, tab}) => {
    if (type === 'save') saveThenSync({pageUrl: tab.url}, tab);
    if (type === 'sync') syncNow();
  });
}
