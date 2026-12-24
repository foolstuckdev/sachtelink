// Turns what Chrome hands over on a click into one Markdown file.
const X_HOSTS = new Set(['x.com', 'twitter.com']);
const X_LISTS = /^\/(home|i\/history|i\/bookmarks(\/.*)?|[^/]+\/likes)?\/?$/;

function webUrl(address) {
  const url = URL.canParse(address) ? new URL(address) : null;
  if (!url || !['http:', 'https:'].includes(url.protocol)) throw new Error('Only a web page or link can be saved.');
  return url;
}

function linkTitle(url) {
  const post = X_HOSTS.has(url.hostname) && url.pathname.match(/^\/([^/]+)\/status\/\d+/);
  if (post) return `Post by @${post[1]} on X`;
  return [url.hostname, url.pathname.split('/').filter(Boolean).pop()].filter(Boolean).join(' ');
}

export function buildItem({linkUrl, pageUrl, selectionText, tabTitle}, now) {
  const url = webUrl(linkUrl || pageUrl);
  if (!linkUrl && X_HOSTS.has(url.hostname) && X_LISTS.test(url.pathname)) {
    throw new Error("That is a list page. Right-click the post's time to save that post.");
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
