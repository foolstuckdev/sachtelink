# Satchelink

Satchelink is a Chrome extension. It keeps the links, pages and highlights that you want to read again.

## Overview

You save an item with one click. Satchelink puts it in a list in the Chrome side panel. There you can read it, add a note, listen to it and ask questions about it.

Each item is one Markdown (plain text) file. The files stay on your computer. If you sign in with Google, a copy also goes to your Google Drive.

## What it does

1. Right-click a link, a highlight or a page.
2. Click **Send to Satchelink**.
3. Click the Satchelink button in the toolbar to open your list.

To save the page that you are on, you can also click **Save** in the panel. To save a post on X, right-click the time of the post.

The toolbar button shows the result. A green mark shows that Satchelink saved the item. A red mark shows that it did not. Put the pointer on the button to see why.

## Features

### Available now

**Save**

- Save a link, a highlight or a full page.
- Save posts and articles from X. This needs a free Firecrawl account.
- Save the same link again. Satchelink updates the old item and does not make a second one.

**Read and organize**

- Search your list.
- Read the saved text in the panel.
- Add your own notes.
- Delete an item. You can click **Undo**.
- Export one item, or all items as one file.

**AI help**

- Get a summary of an item.
- Ask questions about one item.
- Ask questions across all your items. The answer shows which items it used.
- Get suggestions for the next question.
- Add an answer to your note.
- Listen to an article or a summary.

**Sync**

- Use the same list on more than one computer through Google Drive.
- Save without an internet connection. Satchelink sends the changes to Drive later.
- Keep a separate list for each Google account.

### Planned

These features are not available. There is no date for them.

- Installation from the Chrome Web Store.
- Search by meaning. Today, a question across all items finds only the items that use the same words.

## Install

Satchelink is not in the Chrome Web Store. Install it from a file.

1. Download [`release/satchelink-0.1.0.zip`](release/satchelink-0.1.0.zip).
2. Unzip the file. Keep the folder in a safe place.
3. Open `chrome://extensions`.
4. Set **Developer mode** to on.
5. Click **Load unpacked**.
6. Select the folder.

**Google sign-in limit:** the Google sign-in is in test mode. Only accounts on the test list can sign in. All features that do not use Google Drive operate without sign-in.

**About the CRX file:** [`release/satchelink-0.1.0.crx`](release/satchelink-0.1.0.crx) is also available. Chrome on Mac and Windows blocks CRX files that do not come from the Chrome Web Store. Chrome on Linux can install it. In the CRX version, Google sign-in and Firecrawl sign-in do not operate. Use the zip file when you can.

## How it connects

Satchelink has no server of its own. Your computer connects directly to these services.

| Service | When | What goes there | Is it necessary? |
|---|---|---|---|
| Google Drive | You sign in with Google | Your saved files | No |
| Firecrawl | You set **Get full text** to on and save a post from X | The link to the post | No |
| The website that holds a picture | Satchelink copies a picture, or you open an item that shows one | A usual request for the picture | No |

**Google Drive.** Satchelink makes a folder with the name `Satchelink`. It can see only the files that it made. It cannot see your other files.

**Firecrawl.** Firecrawl is a service that gets the text of a web page. Satchelink does not read X pages and does not use your X login. Each link uses 1 Firecrawl credit. You sign in on the Firecrawl website, or you paste an API key.

## How it uses AI

Satchelink uses the AI that is in Chrome. The model operates on your computer.

- Satchelink does not send your text to a server for AI.
- You do not need a key or an account. There is no cost.
- The AI starts only when you click or type.
- The answers can be wrong. Read the source before you use an answer.
- Satchelink shows AI answers as text only. They cannot open links or load pictures.
- **Listen** uses only the voices that are on your computer.

**What your computer needs for AI:**

- Chrome 138 or later, on a desktop or laptop computer.
- **On-device AI** set to on. You find it at `chrome://settings/ai`.
- 22 GB of free disk space.
- A graphics card with more than 4 GB of memory, or 16 GB of RAM and 4 processor cores.

Chrome downloads the model when you use AI for the first time. The download can take some minutes. Summaries and answers are in English.

## Privacy

- The maker of Satchelink receives no data from you.
- Satchelink has no analytics and no advertisements.
- Satchelink reads the text of a page only when you save that page.
- It reads the address and title of the current tab to show if you saved it.
- Your items, notes and sign-in tokens are in Chrome storage on your computer. Satchelink does not encrypt them. A person who can use your Chrome profile can see them.
- Google and Firecrawl apply their own privacy policies to the data that they receive.

### Delete your data

- **One item:** delete it in the panel. If you use Drive, the file goes to the Drive trash for 30 days.
- **Items on your computer:** uninstall the extension. You then lose the items that are not in Drive.
- **Items in Drive:** delete the `Satchelink` folder in Google Drive.
- **Access to your accounts:** click **Sign out**. Then set **Get full text** to off.

If you delete an item after you sign out, the file stays in Drive. When you sign in again, Satchelink asks you to keep it or delete it.

### Why Chrome asks for permissions

| Permission | Reason |
|---|---|
| Read your browsing history | To know the address and title of the current tab |
| Read a website (asked one time for each site) | To keep the text of a page that you save |
| Notifications | To tell you if Satchelink saved an item |
| Google account | To sign in to Google Drive |

## Keyboard shortcuts

| Keys | Action |
|---|---|
| `Alt+Shift+L` | Open the panel |
| `Alt+Shift+S` | Save the page |
| `/` | Search |
| `Esc` | Go back |

To change the first two, go to `chrome://extensions/shortcuts`.

## More information

- [How to contribute](CONTRIBUTING.md)
- [Changes](CHANGELOG.md)
- [License](LICENSE) (Apache 2.0)
