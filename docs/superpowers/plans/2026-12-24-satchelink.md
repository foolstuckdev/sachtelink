# Satchelink Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Chrome extension that saves a link, selection or page to Google Drive with one click.

**Architecture:** A Manifest V3 service worker builds an item from what Chrome hands over on a click, turns it into Markdown, and uploads it with the Drive REST API. Formatting and Drive code are pure modules tested in Node; only `background.js` touches `chrome.*`.

**Tech Stack:** Plain JavaScript ES modules, no build step, no dependencies, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-24-satchelink-design.md`

## Global Constraints
- Name `Satchelink`; menu text exactly `Send to Satchelink`; Drive folder `Satchelink`.
- OAuth scope only `https://www.googleapis.com/auth/drive.file`.
- Permissions only `contextMenus`, `activeTab`, `identity`, `notifications`; host permission only `https://www.googleapis.com/*`.
- No content scripts, no `scripting` permission.
- All paths below are from the repo root (first built under `satchelink/` in `library`).

## Review Focus
1. Right-click on an X list page (History, Home, Bookmarks) without hitting a link: refuse and say to right-click the post's time (Task 1).
2. `chrome://`, `file:` or other non-web address: refuse with a message (Task 1).
3. Titles with slashes, newlines, emoji or great length: a valid, short file name (Task 1).
4. Expired Google token: refresh and retry once (Task 2).
5. Not signed in, sign-in declined or offline: visible failure, never a silent loss (Task 3).

---

### Task 1: Item and Markdown

**Files:** Create `package.json` (`{"type":"module","scripts":{"test":"node --test"}}`), `extension/lib/note.js`, `test/note.test.js`

**Interfaces:**
- Produces: `buildItem({linkUrl, pageUrl, selectionText, tabTitle}, now: Date) -> {url, title, text, savedAt}` (throws `Error` with a user-facing message); `fileName(item) -> string`; `toMarkdown(item) -> string`

Rules: `url` is `linkUrl`, else `pageUrl`. Title for a page is `tabTitle`. Title for a link is `Post by @<user> on X` for `x.com/<user>/status/<id>`, else the hostname plus the last path segment. File name is `YYYY-MM-DD-<slug>.md` (local date), slug of letters and digits in any script joined by `-`, at most 60 characters, `untitled` if empty.

- [ ] **Step 1: Write failing tests**

```js
import test from 'node:test'; import assert from 'node:assert/strict';
import {buildItem, fileName, toMarkdown} from '../extension/lib/note.js';
const now = new Date(2026, 11, 24, 12);
test('link wins over page', () => {
  const i = buildItem({linkUrl:'https://x.com/luhsnaa/status/1', pageUrl:'https://x.com/i/history', tabTitle:'History'}, now);
  assert.equal(i.url, 'https://x.com/luhsnaa/status/1');
  assert.equal(i.title, 'Post by @luhsnaa on X');
});
test('X list pages are refused', () => {
  for (const p of ['i/history','home','i/bookmarks'])
    assert.throws(() => buildItem({pageUrl:`https://x.com/${p}`}, now), /post's time/);
});
test('non-web addresses are refused', () => {
  for (const u of ['chrome://extensions','file:///etc/hosts',undefined])
    assert.throws(() => buildItem({pageUrl:u}, now), /web page/);
});
test('file name is safe and short', () => {
  const n = fileName(buildItem({pageUrl:'https://a.dev/', tabTitle:'Train a VAD / on Mac\n🎤 '.repeat(20)}, now));
  assert.match(n, /^2026-12-24-train-a-vad-on-mac-[a-z0-9-]*\.md$/);
  assert.ok(n.length <= 74);
});
test('markdown carries title, link, date and quoted text', () => {
  const md = toMarkdown(buildItem({pageUrl:'https://a.dev/', tabTitle:'A: "b"', selectionText:'one\ntwo'}, now));
  for (const s of ['title: "A: \\"b\\""', 'url: "https://a.dev/"', 'saved: ', '# A: "b"', '> one\n> two'])
    assert.ok(md.includes(s), s);
});
```

- [ ] **Step 2:** Run `npm test`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement the three functions.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(satchelink): build items and Markdown`.

### Task 2: Drive upload

**Files:** Create `extension/lib/drive.js`, `test/drive.test.js`

**Interfaces:**
- Produces: `saveToDrive({name, content}, {getToken, dropToken, fetch}) -> Promise<{id}>`, where `getToken(): Promise<string>` and `dropToken(token): Promise<void>`

Behavior: find a folder named `Satchelink` (`trashed=false`, folder mime type), create it if absent, upload `name` into it as `text/markdown` (multipart upload). On 401, `dropToken`, get a new token, retry that request once. Any other failure throws `Error('Google Drive: <status> <message>')`.

- [ ] **Step 1: Write failing tests** with a fake `fetch` that records calls and returns queued responses:
  - `creates the folder when none exists`: three calls (list, create, upload); upload body contains the folder id, name and content.
  - `reuses an existing folder`: two calls.
  - `retries once after 401`: `dropToken` called once with the old token, save succeeds with the new one.
  - `second 401 fails`: rejects `/401/`.
  - `server error is reported`: status 500 rejects `/Google Drive: 500/`.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement `saveToDrive`.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(satchelink): upload to Drive`.

### Task 3: Extension wiring and setup guide

**Files:** Create `extension/manifest.json`, `extension/background.js`, `extension/icons/{16,48,128}.png`, `test/background.test.js`, `README.md`

**Interfaces:**
- Consumes: Task 1 and Task 2 signatures
- Produces: `handle(info, tab, deps) -> Promise<void>` exported from `background.js`; `deps = {save(file), notify(title, message), now()}`

Listeners register only when `globalThis.chrome` exists. Menu contexts `page`, `link`, `selection`. Toolbar click saves the current page. Tokens come from `chrome.identity.getAuthToken({interactive: true})`. The manifest has `oauth2.client_id` (placeholder `REPLACE_ME.apps.googleusercontent.com`) and a `key` so the extension ID stays fixed; generate the key pair outside the repo and commit only the public key.

- [ ] **Step 1: Write failing tests**
  - `saves and confirms`: `save` gets `{name, content}`; notification title `Saved to Satchelink`.
  - `refused page is reported`: `save` not called; title `Not saved`.
  - `save failure is reported`: `save` rejects `new Error('sign-in declined')`; title `Not saved`, message contains it.
  - `manifest asks for no more than needed`: permissions, host permissions and scopes deep-equal Global Constraints; no `content_scripts`.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement the manifest, worker and icons. README covers: create a Google Cloud project, enable the Drive API, consent screen with yourself as test user, OAuth client of type Chrome Extension with the extension ID, paste the client ID, load `extension/` unpacked at `chrome://extensions`, and how to use it on X.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(satchelink): Chrome extension`.

### Task 4: Live check (needs the user)

- [ ] **Step 1:** The user does the README's Google Cloud setup and loads the extension.
- [ ] **Step 2:** Save a normal page, a highlighted passage, and an X post by right-clicking its time. Expected: three notifications and three files in Drive's `Satchelink` folder.
- [ ] **Step 3:** Right-click empty space on X History. Expected: `Not saved`.
- [ ] **Step 4:** Commit any fixes.
