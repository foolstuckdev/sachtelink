import {buildItem, fileName, toMarkdown} from './lib/note.js';
import {saveToDrive} from './lib/drive.js';

export async function handle(info, tab, {save, progress, notify, now}) {
  try {
    await progress();
    const item = buildItem({...info, tabTitle: tab?.title}, now());
    await save({name: fileName(item), content: toMarkdown(item)});
    await notify('Saved to Satchelink', item.title);
  } catch (error) {
    await notify('Not saved', error.message);
  }
}

export function chromeDeps() {
  return {
    now: () => new Date(),
    // Replaces the last result, so an old tick never stands in for this save.
    progress: async () => {
      chrome.action.setBadgeBackgroundColor({color: '#6b7280'});
      chrome.action.setBadgeText({text: '…'});
      chrome.action.setTitle({title: 'Satchelink: saving'});
    },
    save: (file) => saveToDrive(file, {
      getToken: async () => (await chrome.identity.getAuthToken({interactive: true})).token,
      dropToken: (token) => chrome.identity.removeCachedAuthToken({token}),
      fetch: (...args) => fetch(...args),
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
  chrome.action.onClicked.addListener((tab) => handle({pageUrl: tab.url}, tab, chromeDeps()));
}
