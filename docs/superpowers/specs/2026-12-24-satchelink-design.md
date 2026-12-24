# Satchelink: design

## Intent
Save guides and posts while browsing, one deliberate click each, so they can later
feed a local "brain" and a learning book. It is also a first project for learning
how browser extensions work.

## Goals
- Right-click a link, a text selection or a page and choose "Send to Satchelink".
  The toolbar button opens Chrome's side panel: save the current
  page, list, read, add notes, export, move to trash and clear extra copies. Opening it
  saves nothing. One note per link. Saving a page keeps its text, with per-site
  permission. X pages are never read; with the user's Firecrawl sign-in (OAuth, PKCE) or key, a saved X post's
  public link is sent to Firecrawl (ScrapeCreators x/post) for its text. Needs the `sidePanel` and `tabs` permissions; the
  tab's address and title are read only to save it or to mark it as already saved.
- Each save is one Markdown file (title, link, selected text, date) in a
  `Satchelink` folder in Google Drive.
- A save either succeeds visibly or says why it failed.

## Non-goals (later)
Other connectors, tags and notes, bulk import, search, publishing to the Chrome Web Store.

## Anti-goals
- No bulk or automatic collection from any site.
- No code that reads or changes X's pages: only what Chrome hands over on a click.

## Constraints
- Chrome, on this Mac.
- Drive access limited to files the extension creates (`drive.file` scope).
- The user does a one-time Google Cloud OAuth client setup.
- An extension cannot add to "Send to Your Device" or to sites' own share menus.

## Approaches
1. **Right-click menu and toolbar button** (chosen): the same on every site, user-initiated.
2. **Button injected into each site's share menu:** feels native, breaks per site, reads pages.
3. **Bulk export of X bookmarks and likes** (rejected): X's terms ban scraping and the
   account risk was not wanted.

## Decided
Name: Satchelink. Destination: Google Drive. Location: the root of the `sachtelink` repo.
On X, right-clicking a post's time gives that post's link.

## Left to the builder
File naming, code layout, tests, icons, error wording.

## Local first (added 2026-12-24)

IndexedDB (`lib/local.js`) is what the panel reads and writes. `lib/sync.js`, run only by the
background worker, mirrors it to Drive. Rows carry `driveId`, `driveTime` and `dirty`. Both sides
changed: a three-way merge (`lib/merge.js`) against `base`, the content both sides last agreed on. A local copy is removed only when Drive says the file is
in its trash. No Firestore, no Notion or Apple Notes.

Known limits: a list that lags behind Drive, or another device writing in the instant between a
read and an upload, can still be overwritten.

Rows carry `account`; the device shows and syncs only the current one's (unclaimed rows join the
first connected). Deletes made while stopped are `held` until the user answers.


## Panel rules (2026-12-25)

Every confirmation is the one toast at the bottom. Persistent problems use the single slot under
the header. Delete is one click with Undo. Settings has Sign in / Sign out; signing out sets
`home: 'out'`, which shows the welcome screen.

## Summarize and listen (2026-12-25)

- On-device only (Chrome's Summarizer API and speechSynthesis with local voices). Runs on click, never on save.
- The summary is a section of the saved file, so it syncs. In a merge, the other side's newer summary wins over an unchanged one.
- Every state has a line in the summary box: getting ready, downloading (with percentage), slow download, reading part N, summarizing, and each failure with Retry where retrying can help.
- A job carries on if you open something else; closing the panel ends it.
- Sync and Firecrawl failures are named in one short line, and saving never waits on either.

## Questions (2026-12-25)

- One article at a time, on-device (Prompt API). A fresh session per question: the whole article if it fits, else the opening and the best-matching parts, plus up to three earlier turns.
- Not saved unless you press Add to note, which appends the question and answer under your notes.
- Links and pictures are stripped from answers, so text in an article cannot make the panel call out.

## AI screen (2026-12-25, replaces the summary box and ask box on the article page)

- The article page is only the article, with one sparkle (dotted when a summary exists).
- AI screen: the saved summary, the talk, then at the bottom at most three suggestions, listed vertically, above the box. Suggestions follow the latest answer and hide while you type.
- Follow-ups are written by the model after the answer; if that fails, fixed ones show.
- Ask your saves: word-matched passages from at most four saves; no match means the model is not asked. Sources are listed and open the save; Back returns to the answer.
- Chats are kept per save while the panel is open, and dropped on sign-out or account change.
- Not done: matching by meaning.
- What a model writes is shown as words only: no pictures, nothing to follow, here or in the saved file.
