// Words and shapes for the panel. No DOM, so it can be tested.
import {buildItem} from './note.js';

export const site = (url) => (URL.canParse(url) ? new URL(url).hostname.replace(/^www\./, '') : '');

export function dayLabel(date, now = new Date()) {
  const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((midnight(now) - midnight(date)) / 86_400_000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return date.toLocaleDateString(undefined, {day: 'numeric', month: 'short', ...(date.getFullYear() !== now.getFullYear() && {year: 'numeric'})});
}

export const timeLabel = (date) => date.toLocaleTimeString(undefined, {hour: 'numeric', minute: '2-digit'});

// "a.dev · 22:10 · text · notes". Nothing is claimed about a note not yet read.
export function meta({url, has}, time) {
  const kept = has && [has.page && 'text', has.highlights && 'highlights', has.notes && 'notes'].filter(Boolean);
  return [site(url), time, ...(kept ? (kept.length ? kept : ['link only']) : [])].filter(Boolean).join(' · ');
}

// Just enough of Markdown to read saved text.
export function blocks(text) {
  const out = [];
  let open; // The paragraph being read.
  let code;
  // Images copied into the text keep their data at the bottom.
  const copies = new Map();
  const body = text.replace(/^\[(img\d+)\]: (data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+)$/gm, (_, name, data) => (copies.set(name, data), ''));
  for (const line of body.split('\n')) {
    if (line.startsWith('```')) {
      if (code) code = undefined;
      else out.push(code = {type: 'code', text: ''});
      open = undefined;
      continue;
    }
    if (code) { code.text += `${code.text ? '\n' : ''}${line}`; continue; }
    const image = line.match(/^!\[[^\]]*\]\((https:\/\/[^\s)]+)\)$/);
    const heading = line.match(/^(#{1,6}) +(.*)$/);
    const item = line.match(/^\s*(?:([-*])|\d+\.) +(.*)$/);
    const quote = line.match(/^> ?(.*)$/);
    const copy = copies.get(line.match(/^!\[\]\[(img\d+)\]$/)?.[1]);
    if (image || copy) out.push({type: 'img', src: copy ?? image[1]});
    else if (line === '---') out.push({type: 'hr'});
    else if (heading) out.push({type: 'h', level: heading[1].length, text: heading[2]});
    else if (item) out.push({type: 'li', ordered: !item[1], text: item[2]});
    else if (quote) out.push({type: 'quote', text: quote[1]});
    else if (line.trim()) {
      const plain = line.replace(/^\\(?=#|<!-- satchelink:)/, '');
      if (open) open.text += `\n${plain}`;
      else out.push(open = {type: 'p', text: plain});
      continue;
    }
    open = undefined;
  }
  return out;
}

// Splits a line into plain, bold and linked pieces. Only web links become links.
export function inline(text) {
  const out = [];
  let last = 0;
  for (const match of text.matchAll(/\*\*(.+?)\*\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g)) {
    if (match.index > last) out.push({text: text.slice(last, match.index)});
    out.push(match[1] ? {text: match[1], bold: true} : {text: match[2], href: match[3]});
    last = match.index + match[0].length;
  }
  if (last < text.length) out.push({text: text.slice(last)});
  return out;
}

export function search(list, query) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return list.filter((save) => words.every((word) => `${save.title} ${save.url}`.toLowerCase().includes(word)));
}

export function friendly({message}) {
  const say = (text, action = 'retry') => ({text, action});
  if (/did not approve|user cancel|closed by the user/i.test(message)) return say('Sign-in cancelled.', 'signin');
  if (/^Firecrawl/.test(message)) {
    if (/sign-in ended|not connected/.test(message)) return say('Full text is off. Turn it on in Settings.');
    if (/\b401\b/.test(message)) return say('Turn full text on again in Settings.');
    if (/\b402\b/.test(message)) return say('Out of Firecrawl credits.');
    if (/\b429\b/.test(message)) return say('Firecrawl is busy. Try again soon.');
    if (/\b5\d\d\b/.test(message)) return say('Firecrawl is having trouble. Try again soon.');
    if (/\b403\b|terms|alexandria/i.test(message)) return say('Firecrawl needs setup. Check your Firecrawl dashboard.');
    if (/no post|\b404\b|not found/i.test(message)) return say("Couldn't get this post. It may be private or gone.");
    return say("Firecrawl couldn't get this page. Try again.");
  }
  if (/OAuth2|not signed in|not granted|: 401/i.test(message)) return say("You're signed out of Google.", 'signin');
  if (/timeout|timed out/i.test(message)) return say('That took too long. Try again.');
  if (/^quota ?exceeded|QuotaExceededError/i.test(message)) return say('This device is out of space.');
  if (/failed to fetch|networkerror|timed out|timeout|aborted/i.test(message)) return say('No connection.');
  if (/storage ?quota/i.test(message)) return say('Your Google Drive is full.');
  if (/which account/.test(message)) return say("Couldn't read your Google account.");
  if (/Google Drive: 429|rate ?limit/i.test(message)) return say('Google Drive is busy. Try again soon.');
  const code = message.match(/^Google Drive: (\d{3})/)?.[1];
  if (code) return say(`Google Drive error (${code}).`);
  // Only what was written to be read is shown as it is.
  return say(/can't be saved|^Right-click|no longer on this device/.test(message) ? message : 'Something went wrong. Try again.');
}

export function unsavable(url) {
  try {
    buildItem({pageUrl: url ?? ''}, new Date());
    return '';
  } catch (error) {
    return error.message;
  }
}

// The one short line to show when a save finishes, however it was started.
export function announcement(before, after) {
  const was = before?.status, status = after?.status;
  if (!status || (was && was.kind === status.kind && was.at === status.at)) return undefined;
  if (status.kind === 'saved') {
    const word = status.text.split(':')[0];
    if (!/\(link only[.:)]/.test(status.text)) return {text: word};
    return {text: `${word}, link only`, ...(status.text.endsWith('in Settings)') && {settings: true})};
  }
  if (status.kind === 'failed') return {text: `Not saved. ${friendly(new Error(status.text)).text}`, retry: true};
  return undefined;
}
