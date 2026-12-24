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
  const title = (linkUrl ? linkTitle(url) : tabTitle?.trim()) || linkTitle(url);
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
  const quote = text ? `\n${text.split(/\r?\n/).map((line) => `> ${line}`).join('\n')}\n` : '';
  return `---
title: ${JSON.stringify(title)}
url: ${JSON.stringify(url)}
saved: ${savedAt.toISOString()}
---

# ${heading}

<${url}>
${quote}`;
}

// Reads back what toMarkdown wrote. A file edited in Drive may be missing parts.
export function parseNote(markdown) {
  const field = (name) => {
    const value = markdown.match(new RegExp(`^${name}: (.*)$`, 'm'))?.[1] ?? '';
    try { return value.startsWith('"') ? JSON.parse(value) : value; } catch { return ''; }
  };
  const url = field('url');
  return {
    title: field('title'),
    url: /^https?:\/\//.test(url) ? url : '',
    saved: field('saved'),
    text: markdown.split(/\r?\n/).filter((l) => l.startsWith('> ')).map((l) => l.slice(2)).join('\n'),
  };
}
