import {buildItem, fileName, toMarkdown} from './lib/note.js';
import {accountEmail} from './lib/drive.js';
import {saveNote} from './lib/library.js';
import {cached} from './lib/auth.js';
import {saving, saved, failed} from './lib/state.js';

export async function handle(info, tab, {save, progress, remember, notify, now}) {
  try {
    await progress();
    await remember((state) => saving(state, 'Saving', Date.now()));
    const item = buildItem({...info, tabTitle: tab?.title}, now());
    const result = await save({name: fileName(item), content: toMarkdown(item), url: item.url, text: item.text});
    await remember((state) => saved(state, item, result, Date.now()));
    await notify('Saved to Satchelink', result?.existing ? `Already saved: ${item.title}` : item.title);
  } catch (error) {
    console.warn('[satchelink] not saved:', error.message);
    await remember((state) => failed(state, error.message, Date.now()));
    await notify('Not saved', error.message);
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

export function chromeDeps() {
  return {
    now: () => new Date(),
    // Replaces the last result, so an old tick never stands in for this save.
    progress: async () => {
      chrome.action.setBadgeBackgroundColor({color: '#6b7280'});
      chrome.action.setBadgeText({text: '…'});
      chrome.action.setTitle({title: 'Satchelink: saving'});
    },
    remember,
    save: (file) => inTurn(async () => {
      const drive = {
        getToken: async () => {
          step('asking Chrome to sign in to Google');
          await remember((state) => saving(state, 'Waiting for Google sign-in', Date.now()));
          const {token} = await chrome.identity.getAuthToken({interactive: true});
          step('signed in');
          await remember((state) => saving(state, 'Uploading to Drive', Date.now()));
          return token;
        },
        dropToken: (token) => chrome.identity.removeCachedAuthToken({token}),
        fetch: async (url, init) => {
          const request = `${init.method ?? 'GET'} ${new URL(url).pathname}`;
          step(request);
          const response = await fetch(url, init);
          step(`${request} → ${response.status}`);
          return response;
        },
      };
      const result = await cached((titles) => saveNote(file, titles, drive));
      return {...result, email: await accountEmail(drive)};
    }),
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
  chrome.runtime.onInstalled.addListener(() => {
    chrome.contextMenus.create({id: 'send', title: 'Send to Satchelink', contexts: ['page', 'link', 'selection']});
  });
  chrome.contextMenus.onClicked.addListener((info, tab) => handle(info, tab, chromeDeps()));
  chrome.sidePanel.setPanelBehavior({openPanelOnActionClick: true});
  // The panel asks; the worker saves, so closing the panel does not stop it.
  chrome.runtime.onMessage.addListener(({type, tab}) => {
    if (type === 'save') handle({pageUrl: tab.url}, tab, chromeDeps());
  });
}
