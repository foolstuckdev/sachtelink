// The text of one X post, fetched by its public link through Firecrawl.
// Your X login is not used and no X page is read.
const POST = /^\/[^/]+\/(status|article)\/\d+/;

export function isXPost(address) {
  if (!URL.canParse(address)) return false;
  const {hostname, pathname} = new URL(address);
  return /(^|\.)(x|twitter)\.com$/.test(hostname) && POST.test(pathname);
}

const PREFIX = {'header-one': '# ', 'header-two': '## ', 'header-three': '### ', 'unordered-list-item': '- ', blockquote: '> '};
const image = (media) => (media?.media_info?.original_img_url ? `![](${media.media_info.original_img_url})` : '');

// Bold and links as Markdown. Spaces stay outside the marks, or Markdown ignores them.
function marked({text, type, inlineStyleRanges = [], entityRanges = []}, entities) {
  const wraps = [
    // Headings are bold already.
    ...(type.startsWith('header') ? [] : inlineStyleRanges.filter((r) => r.style === 'Bold').map((r) => ({...r, open: '**', close: '**'}))),
    ...entityRanges.flatMap((r) => {
      const url = entities.get(String(r.key))?.data?.url;
      return url ? [{...r, open: '[', close: `](${url})`}] : [];
    }),
  ];
  const inserts = [];
  for (const {offset, length, open, close} of wraps) {
    const part = text.slice(offset, offset + length);
    const start = offset + part.length - part.trimStart().length;
    const end = offset + part.trimEnd().length;
    if (end > start) inserts.push([start, open], [end, close]);
  }
  let out = '';
  let last = 0;
  for (const [index, mark] of inserts.sort((a, b) => a[0] - b[0])) {
    out += text.slice(last, index) + mark;
    last = index;
  }
  return (out + text.slice(last)).trim();
}

export function postText(post) {
  const article = post.article?.article_results?.result;
  const state = article?.content_state;
  if (!state) {
    const text = post.note_tweet?.note_tweet_results?.result?.text ?? post.legacy?.full_text ?? '';
    const photos = (post.legacy?.extended_entities?.media ?? []).filter((m) => m.type === 'photo').map((m) => `![](${m.media_url_https})`);
    const words = /^https:\/\/t\.co\/\S+$/.test(text) ? '' : text; // A bare short link says nothing.
    return [words, ...photos].filter(Boolean).join('\n\n');
  }
  const entities = new Map(Object.values(state.entityMap ?? {}).map((e) => [String(e.key), e.value]));
  const media = new Map((article.media_entities ?? []).map((m) => [String(m.media_id), m]));
  let number = 0;
  const parts = state.blocks.map((block) => {
    number = block.type === 'ordered-list-item' ? number + 1 : 0;
    if (block.type === 'atomic') {
      const entity = entities.get(String(block.entityRanges?.[0]?.key));
      if (entity?.type === 'DIVIDER') return '---';
      if (entity?.type === 'MARKDOWN') return entity.data.markdown?.trim() ?? '';
      return (entity?.data?.mediaItems ?? []).map((item) => image(media.get(String(item.mediaId)))).filter(Boolean).join('\n\n');
    }
    if (!block.text.trim()) return '';
    return `${number ? `${number}. ` : PREFIX[block.type] ?? ''}${marked(block, entities)}`;
  });
  return [image(article.cover_media), ...parts].filter(Boolean).join('\n\n');
}

export async function fetchPost(address, key, fetch) {
  const {origin, pathname} = new URL(address); // Tracking parameters stay here.
  const res = await fetch('https://api.firecrawl.dev/v2/scrape', {
    method: 'POST',
    signal: AbortSignal.timeout(60_000),
    headers: {'Content-Type': 'application/json', Authorization: `Bearer ${key}`},
    body: JSON.stringify({alexandria: {provider: 'scrapecreators', capability: 'x/post', options: {url: origin + pathname, cache_max_age: '30d'}}}),
  });
  const body = await res.json().catch(() => null);
  const result = body?.data?.alexandria?.[0];
  if (!res.ok || !result?.data) {
    const reason = result?.error?.message ?? body?.error ?? res.statusText;
    throw new Error(`Firecrawl: ${res.ok ? '' : `${res.status} `}${reason || 'no post came back'}`);
  }
  return postText(result.data);
}

// Held on this computer only until it is in Drive, so a failed write does not cost a second credit.
export async function keptText(url, storage, fetchIt) {
  const key = `posttext:${url}`;
  const held = (await storage.get(key))[key];
  if (held) return held;
  const text = await fetchIt();
  if (text) await storage.set({[key]: text});
  return text;
}
export const forgetText = (url, storage) => storage.remove(`posttext:${url}`);
