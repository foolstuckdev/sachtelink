# Satchelink

Right-click a link, a highlighted passage or a page and choose **Send to Satchelink**.
One Markdown file lands in a `Satchelink` folder in your Google Drive.

It uses only what Chrome hands over when you click. It never reads or scrolls pages.

## One-time setup

1. At <https://console.cloud.google.com>, create a project named `Satchelink`.
2. **APIs & Services > Library**: enable **Google Drive API**.
3. **Google Auth Platform**: fill in the app name and your email, choose **External**,
   then under **Audience** add yourself as a test user.
4. **Google Auth Platform > Clients > Create client**: type **Chrome Extension**,
   item ID `ohehnmglcaladhnamieapbagkhjghdbn`.
5. Copy the client ID into `extension/manifest.json`, replacing `REPLACE_ME.apps.googleusercontent.com`.
6. In Chrome, open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked**
   and pick the `extension` folder. Chrome must be signed in to your Google account.

## Using it

- Toolbar button: opens the side panel. **Save this page** saves the tab you are on.
  Click a save to read it (or hover and click the bin twice to trash it), paste your own notes under it, export it or move it to Drive's
  trash (recoverable there for 30 days).
- One note per link: saving it again writes only new highlights or changed page text, and
  identical extra copies are moved to Drive's trash.
- Saving a page also keeps its text (Chrome asks once per site).
- X posts and articles: in **Settings** (the sliders button at the top of the panel), turn on
  **Text of X posts** and approve Firecrawl once. Saving a post then asks Firecrawl for its text by its public link (1 credit; a repeat
  within 30 days can come from their cache). No X page is read and your X login is not used.
- Chrome calls the `tabs` permission "Read your browsing history". The extension reads only
  the current tab's address and title, to save it or mark it as already saved.
- On X, right-click a post's **time** (for example "2h") to save that post.
- On the button: … means saving, a green ✓ (for a few seconds) means saved, and a red !
  means not saved (hover for the reason).

## Tests

`npm test` (Node 22 or newer, no dependencies).

## In the panel

- Search with `/`, move through saves with the arrow keys, `Esc` goes back.
- Notes save as you type; a copy stays on this computer until Drive has it.
- Deleting moves the file to Drive trash, with Undo.
- Shortcuts: `Alt+Shift+L` opens the panel, `Alt+Shift+S` saves the page. Change them at `chrome://extensions/shortcuts`.
- The panel shows one screen at a time. **Export all saves** and the Drive folder link are in Settings.
- Opening an X post that was saved without its text fetches it then, if full text is on (1 credit).
- X articles are saved whole: images are copied into the Markdown file (up to 3.5 MB per post; past that they stay links).

## Summarize and listen

Both use what is built into Chrome and your computer: no key, no cost, nothing sent out.

- **Summarize** uses Chrome's on-device model (**On-device AI** must be on at `chrome://settings/ai`; if it still won't run, `chrome://on-device-internals` says why). It needs Chrome 138+ on a computer, 22 GB of free disk, and more than 4 GB of graphics memory or 16 GB of RAM. The first use downloads the model; you can keep reading meanwhile. The summary is saved in the file.
- **Listen**: the speaker at the top reads the article, the one on the summary reads the summary. On-device voices only.
- **Ask about this article** answers questions with the same model (Chrome's Prompt API), from that article only. A long article is cut down to the parts matching your question. The talk is gone when you leave the save; **Add to note** keeps an answer.
- Summaries and answers are written in English. Chrome handles English, Japanese, Spanish, German and French text.

## Where saves live

- Everything is written to this device first, so the panel is instant and works without sign-in.
- With Google Drive connected, the background worker copies creates, edits and deletes to Drive,
  and brings in changes from your other devices (on opening the panel, and every 5 minutes).
- Offline or signed out, changes wait here and are sent later. Removing the extension removes
  anything that had not reached Drive.
- Each Google account has its own saves; switching accounts copies nothing.
- **Sign out** (Settings) keeps saves on this device and returns to the welcome screen. Deletes made while
  signed out are not sent: when you sign in again you choose to keep or delete them.
- First run offers Firecrawl (free account needed) for sites whose pages we do not read. Today that is X.
