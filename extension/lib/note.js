// Turns what Chrome hands over on a click into one Markdown file.
const X_HOST = /(^|\.)(x|twitter)\.com$/;
const X_SINGLE = /^\/[^/]+\/(status|article)\/\d+/;

function webUrl(address) {
  const url = URL.canParse(address) ? new URL(address) : null;
  if (!url || !['http:', 'https:'].includes(url.protocol)) throw new Error("This page can't be saved.");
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
    throw new Error("Right-click a post's time to save it.");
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

// Order in a note: header and highlights, then the summary, the page text, and your notes.
const SUMMARY = '\n<!-- satchelink:summary -->\n';
const PAGE = '\n<!-- satchelink:page -->\n';
const NOTES = '\n## Notes\n';
function split(source) {
  const markdown = source.replace(/\r\n/g, '\n');
  const cut = (text, mark, first) => {
    const at = first ? text.indexOf(mark) : text.lastIndexOf(mark);
    return at < 0 ? [text, ''] : [text.slice(0, at), text.slice(at + mark.length).trim()];
  };
  const [rest, notes] = cut(markdown, NOTES);
  const [upper, page] = cut(rest, PAGE, true);
  const [body, summary] = cut(upper, SUMMARY, true);
  return [body, page, notes, summary];
}
const join = (body, page, notes, summary) =>
  `${body.trimEnd()}\n${summary ? `${SUMMARY}\n${summary}\n` : ''}${page ? `${PAGE}\n${page}\n` : ''}${notes ? `${NOTES}\n${notes}\n` : ''}`;
const quote = (text) => text.split(/\r?\n/).map((line) => `> ${line}`).join('\n');
// A heading or marker in the page's own text must not pass for one of ours.
const plain = (page) => page.replace(/\r\n/g, '\n').replace(/^## Notes$/gm, '\\## Notes').replace(/^<!-- satchelink:/gm, '\\<!-- satchelink:').trim();

export function setNotes(markdown, notes) {
  const [body, page, , summary] = split(markdown);
  return join(body, page, notes.trim(), summary);
}

// A question and its answer, kept under what you have written.
export function addAnswer(markdown, question, answer) {
  const [, , notes] = split(markdown.replace(/\r\n/g, '\n'));
  const block = `Q: ${question.replace(/\s+/g, ' ').trim()}\n${answer.replace(/^#+ +/gm, '').trim()}`;
  return setNotes(markdown, notes.includes(block) ? notes : [notes, block].filter(Boolean).join('\n\n'));
}

export function setPage(markdown, text) {
  const [body, page, notes, summary] = split(markdown);
  const next = plain(text ?? '');
  return !next || next === page ? markdown : join(body, next, notes, summary);
}

export function setSummary(markdown, text) {
  const [body, page, notes] = split(markdown);
  return join(body, page, notes, plain(text ?? ''));
}

export function addText(markdown, text) {
  const [body, page, notes, summary] = split(markdown);
  if (!text || body.includes(quote(text))) return markdown;
  return join(`${body.trimEnd()}\n\n${quote(text)}`, page, notes, summary);
}

// X's terms ban collecting its pages, so their text is left alone.
export function wantsPageText(address) {
  if (!URL.canParse(address)) return false;
  const url = new URL(address);
  return ['http:', 'https:'].includes(url.protocol) && !X_HOST.test(url.hostname);
}

// Reads back what toMarkdown wrote. A file edited in Drive may be missing parts.
export function parseNote(markdown) {
  const [body, page, notes, summary] = split(markdown.replace(/\r\n/g, '\n'));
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
    summary,
  };
}
