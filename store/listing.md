# Chrome Web Store listing

Copy each block into the dashboard.

## Store listing tab

**Category:** Productivity, Tools

**Language:** English

**Description:**

```
Satchelink keeps the links, pages and highlights that you want to read again.

SAVE
- Right-click a link, a highlight or a page, then click "Send to Satchelink".
- Save posts and articles from X with a free Firecrawl account.

READ
- Find your items in the Chrome side panel.
- Search, add notes, and export.
- Listen to an article.

ASK
- Get a summary of an item.
- Ask about one item, or about all your items. The answer shows its sources.
- The AI in Chrome runs on your computer. It needs Chrome 138 or later, On-device AI, and a computer that can run the model.

SYNC
- Sign-in is optional. Your items stay on your computer.
- If you sign in with Google, a copy goes to a Satchelink folder in your own Drive. Satchelink can see only the files that it made.

No analytics. No advertisements. No Satchelink server.
```

**Store icon:** `store/assets/store-icon-128.png`

**Screenshots:** `store/assets/screenshot-1-list.png` to `screenshot-4-all.png`

**Small promo image:** `store/assets/promo-440x280.png`

**Homepage URL:** `https://foolstuckdev.github.io/sachtelink/`

**Support URL:** `https://github.com/foolstuckdev/sachtelink/issues`

## Privacy tab

**Single purpose:**

```
Save links, pages and highlights, and read them again later in the side panel.
```

**Permission reasons:**

| Permission | Reason to paste |
|---|---|
| contextMenus | Adds "Send to Satchelink" to the right-click menu. |
| activeTab | Reads the page that the user saves, at the time of the save. |
| scripting | Gets the text of the page that the user saves. |
| identity | Signs in to Google Drive and to Firecrawl, if the user chooses to. |
| notifications | Tells the user if a save was successful. |
| storage | Keeps settings, sign-in tokens and the save status. |
| unlimitedStorage | Keeps saved pages and their pictures on the computer, so that the browser does not remove them. |
| alarms | Syncs with Google Drive at intervals. |
| sidePanel | Shows the list of saved items in the side panel. |
| tabs | Reads the address and title of the current tab, to show what the Save button saves and if the user saved it. |
| Host permissions | googleapis.com: reads and writes the user's own Satchelink files in Drive. firecrawl.dev: gets the text of a saved post. pbs.twimg.com: copies the pictures of a saved post. Other websites (optional): the extension asks one time for each site, when the user saves a page there, to read its text. |

**Remote code:** No, I am not using remote code.

**Data usage, select:**

- Personally identifiable information (the Google email address)
- Authentication information (sign-in tokens)
- Web history (the address and title of the current tab)
- Website content (the saved text, links and pictures)

Select all three certifications.

**Privacy policy URL:** `https://foolstuckdev.github.io/sachtelink/privacy.html`

## Distribution tab

**Visibility:** Public. **Price:** free.

## Test instructions tab

```
No account is necessary. Open any article, right-click the page and click "Send to Satchelink". Click the toolbar button to open the side panel.
Google sign-in and Firecrawl are optional.
AI features need Chrome 138 or later with On-device AI.
```
