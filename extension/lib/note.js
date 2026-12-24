// Turns what Chrome hands over on a click into one Markdown file.
const X_HOST = /(^|\.)(x|twitter)\.com$/;
const X_SINGLE = /^\/[^/]+\/(status|article)\/\d+/;

function webUrl(address) {
  const url = URL.canParse(address) ? new URL(address) : null;
  if (!url || !['http:', 'https:'].includes(url.protocol)) throw new Error('Only a web page or link can be saved.');
  return url;
}

function linkTitle(url) {
  const post = X_HOST.test(url.hostname) && url.pathname.match(/^\/([^/]+)\/status\/\d+/);
  if (post) return `Post by @${post[1]} on X`;
  return [url.hostname, url.pathname.split('/').filter(Boolean).pop()].filter(Boolean).join(' ');
}

export function buildItem({linkUrl, pageUrl, selectionText, tabTitle}, now) {
  const url = webUrl(linkUrl || pageUrl);
  if (!linkUrl && X_HOST.test(url.hostname) && !X_SINGLE.test(url.pathname)) {
    throw new Error("That page is not a single post. Right-click the post's time to save that post.");
  }
  const title = (linkUrl ? linkTitle(url) : cleanTitle(tabTitle ?? '')) || linkTitle(url);
  return {url: url.href, title, text: selectionText?.trim() ?? '', savedAt: now};
}

export function fileName({title, savedAt}) {
  const day = [savedAt.getFullYear(), savedAt.getMonth() + 1, savedAt.getDate()]
    .map((n) => String(n).padStart(2, '0')).join('-');
  const words = title.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu)?.join('-') ?? '';
  const slug = Array.from(words).slice(0, 60).join('').replace(/-$/, '');
  return `${day}-${slug || 'untitled'}.md`;
}

export function toMarkdown({url, title, text, savedAt}) {
  const heading = title.replace(/\s+/g, ' ');
  const quoted = text ? `\n${quote(text)}\n` : '';
  return `---
title: ${JSON.stringify(title)}
url: ${JSON.stringify(url)}
saved: ${savedAt.toISOString()}
---

# ${heading}

<${url}>
${quoted}`;
}

// Drops the unread count and X's wrapping from a tab title.
export function cleanTitle(title) {
  return title.trim().replace(/^\(\d+\+?\) /, '').replace(/ \/ X$/, '').replace(/^(.+?) on X: "([\s\S]*)"$/, '$1: $2');
}

export function sameLink(a, b) {
  const key = (link) => {
    if (!URL.canParse(link)) return '';
    const url = new URL(link);
    return X_HOST.test(url.hostname) ? url.pathname : url.href;
  };
  return key(a) !== '' && key(a) === key(b);
}

// Order in a note: header and highlights, then the page text, then your notes.
const PAGE = '\n<!-- satchelink:page -->\n';
const NOTES = '\n## Notes\n';
function split(markdown) {
  const cut = (text, mark) => {
    const at = text.lastIndexOf(mark);
    return at < 0 ? [text, ''] : [text.slice(0, at), text.slice(at + mark.length).trim()];
  };
  const [rest, notes] = cut(markdown, NOTES);
  const [body, page] = cut(rest, PAGE);
  return [body, page, notes];
}
const join = (body, page, notes) =>
  `${body.trimEnd()}\n${page ? `${PAGE}\n${page}\n` : ''}${notes ? `${NOTES}\n${notes}\n` : ''}`;
const quote = (text) => text.split(/\r?\n/).map((line) => `> ${line}`).join('\n');
// A heading in the page's own text must not pass for one of ours.
const plain = (page) => page.replace(/\r\n/g, '\n').replace(/^## Notes$/gm, '\\## Notes').trim();

export function setNotes(markdown, notes) {
  const [body, page] = split(markdown);
  return join(body, page, notes.trim());
}

export function setPage(markdown, text) {
  const [body, page, notes] = split(markdown);
  const next = plain(text ?? '');
  return !next || next === page ? markdown : join(body, next, notes);
}

export function addText(markdown, text) {
  const [body, page, notes] = split(markdown);
  if (!text || body.includes(quote(text))) return markdown;
  return join(`${body.trimEnd()}\n\n${quote(text)}`, page, notes);
}

// X's terms ban collecting its pages, so their text is left alone.
export function wantsPageText(address) {
  if (!URL.canParse(address)) return false;
  const url = new URL(address);
  return ['http:', 'https:'].includes(url.protocol) && !X_HOST.test(url.hostname);
}

// Reads back what toMarkdown wrote. A file edited in Drive may be missing parts.
export function parseNote(markdown) {
  const [body, page, notes] = split(markdown.replace(/\r\n/g, '\n'));
  const field = (name) => {
    const value = body.match(new RegExp(`^${name}: (.*)$`, 'm'))?.[1] ?? '';
    try { return value.startsWith('"') ? JSON.parse(value) : value; } catch { return ''; }
  };
  const url = field('url');
  const highlights = (body.match(/(?:^> .*\n?)+/gm) ?? []).map((block) => block.trimEnd().replace(/^> /gm, ''));
  return {
    title: field('title'),
    url: /^https?:\/\//.test(url) ? url : '',
    saved: field('saved'),
    text: highlights.join('\n'),
    highlights,
    page,
    notes,
  };
}
