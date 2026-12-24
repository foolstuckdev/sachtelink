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

// Just enough of Markdown to read page text: headings, list items, paragraphs.
export function blocks(text) {
  const out = [];
  let open;
  for (const line of text.split('\n')) {
    const heading = line.match(/^#{1,6} +(.*)$/);
    const item = line.match(/^\s*[-*] +(.*)$/);
    if (heading || item) out.push({type: heading ? 'h' : 'li', text: (heading ?? item)[1]});
    else if (line.trim()) {
      const plain = line.replace(/^\\(?=#)/, '');
      if (open) open.text += `\n${plain}`;
      else out.push(open = {type: 'p', text: plain});
      continue;
    }
    open = undefined;
  }
  return out;
}

export function search(list, query) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return list.filter((save) => words.every((word) => `${save.title} ${save.url}`.toLowerCase().includes(word)));
}

export function friendly({message}) {
  if (/OAuth2|not signed in|not granted|did not approve|: 401/i.test(message)) return {text: "You're signed out of Google.", action: 'signin'};
  if (/failed to fetch|networkerror|timed out|timeout|aborted/i.test(message)) return {text: "Couldn't reach Google Drive. Check your connection.", action: 'retry'};
  return {text: `That didn't work. ${message}`, action: 'retry'};
}

export function unsavable(url) {
  try {
    buildItem({pageUrl: url ?? ''}, new Date());
    return '';
  } catch (error) {
    return error.message;
  }
}
