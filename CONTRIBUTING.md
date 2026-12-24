# How to contribute

This page is for people who change the code.

## Before you start

You need these items:

- Chrome 138 or later
- Node 22 or later
- Git

The project has no dependencies. It has no build step.

## Run the extension

1. Get a copy of the repository.
2. Open `chrome://extensions`.
3. Set **Developer mode** to on.
4. Click **Load unpacked**.
5. Select the `extension` folder.

After you change the code, click the reload button for Satchelink.

## Run the tests

```
npm test
```

All tests must pass before you send a change.

## Use your own Google sign-in

The Google client in `extension/manifest.json` works only with the Satchelink extension ID. To use your own client, do these steps:

1. Go to <https://console.cloud.google.com> and make a project.
2. Enable the **Google Drive API**.
3. Open **Google Auth Platform**. Type the app name and your email. Select **External**.
4. Under **Audience**, add your account as a test user.
5. Under **Clients**, make a client of the type **Chrome Extension**. The item ID is `dljiepeplmidddecfllmplbekodjaadl`.
6. Put the client ID in `extension/manifest.json`.

Do not include your client ID in a pull request.

## Where the code is

| Path | Contents |
|---|---|
| `extension/background.js` | Saves and sync |
| `extension/panel.js`, `panel.html` | The side panel |
| `extension/lib/note.js` | The Markdown file format |
| `extension/lib/sync.js`, `merge.js`, `local.js` | Local storage and Drive sync |
| `extension/lib/ai.js`, `ask.js`, `suggest.js`, `find.js`, `summary.js` | AI features |
| `extension/lib/firecrawl.js`, `xpost.js` | Firecrawl and X posts |
| `test/` | Tests |
| `docs/` | Design documents |

## Rules for changes

1. Write a test that fails. Then write the code.
2. Do not add a dependency unless you discuss it first.
3. Treat the text of a saved page and the output of a model as unsafe. Do not show them as links, pictures or HTML.
4. Keep one account's data separate from the data of other accounts.
5. Write short messages that tell the user what to do.
6. Write documents in ASD-STE100 Simplified Technical English. Use short sentences and the active voice.
7. Do not commit a key, a token or a password.

## Send a change

1. Make a branch.
2. Make your change.
3. Run `npm test`.
4. Add a line to [CHANGELOG.md](CHANGELOG.md).
5. Open a pull request. Say what you changed and why.

To report a problem, open an issue. Do not include private data in it.

## Make the release files

1. Set the new version in `extension/manifest.json`.
2. Make the zip file:

```
cd extension && zip -r -X ../release/satchelink-VERSION.zip . -x '*.DS_Store'
```

3. Make the CRX file. In Chrome, open `chrome://extensions` and click **Pack extension**. Select the `extension` folder and the signing key.
4. Move the CRX file to `release/`.

Keep the signing key outside the repository. If you lose it, the ID of the CRX version changes.
