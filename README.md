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

- Toolbar button: opens a panel with **Save this page**, your last five saves, the account
  in use and a link to the Drive folder. Opening it saves nothing.
- **See all**: a page to read each save, export one or all as Markdown, or move one to
  Drive's trash (recoverable there for 30 days).
- On X, right-click a post's **time** (for example "2h") to save that post.
- On the button: … means saving, a green ✓ (for a few seconds) means saved, and a red !
  means not saved (hover for the reason).

## Tests

`npm test` (Node 22 or newer, no dependencies).
