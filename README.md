# Beyond the Surface — v0.1.1
A private, local-first conversation card game. No backend, packages, API keys or accounts required.

## Run on your computer
Extract the ZIP. Open `index.html` in a browser for a quick preview (local file storage and clipboard behavior vary by browser). For a dependable local setup, open a terminal in this folder and run `python -m http.server 8000`, then visit `http://localhost:8000`. Edit the source with VS Code or another text editor. 

## Publish to GitHub Pages
Create a new repository (for example `beyond-the-surface`), upload the contents of this folder to its root, and commit. In repository Settings > Pages, choose Deploy from a branch, main, /(root). Use the HTTPS site URL GitHub supplies. Public hosting exposes the application files, not data stored in your browser. Do not commit private backups or commercial card transcriptions. A GitHub account and suitable Pages access are required.

## Install on iPhone
Open the deployed HTTPS URL in Safari. Use Share > Add to Home Screen (enable Open as Web App if offered). Open the app online once so the service worker can cache the assets. Native sharing depends on browser support; copy and paste is the fallback. No SMS is automatically sent.

## Play and manage
- Choose a deck or Surprise me; draw a card; share or copy the formatted text. Mark played after both partners answer. Favorite cards anytime.
- Add/edit/delete cards, create custom decks, paste one question per line using Bulk add, and filter the library by deck or source.
- Library > Backups & imports: export JSON and import on another device. Imports merge by ID and update matching cards. This is manual transfer, not automatic sync. Reset history permits replay.
- 50 original starter prompts included. Commercial physical-game cards are NOT bundled. Enter cards you own privately; do not distribute their content.

## Privacy and limits
Card library, favorites, settings and played history are saved in browser localStorage, not GitHub or a server. Local data is not encrypted by this app and may be removed by clearing site data or browser storage eviction. Export regularly. Browser and installed web-app storage may differ. No partner accounts, OCR, cloud sync, or blind-answer mode yet. Share only what you want your partner to read. A partner can always pass.

## Source files
`index.html` layout; `styles.css` design; `questions.js` original starter questions; `storage.js` persistence and backup validation; `app.js` interactions; `manifest.json`, icons and `sw.js` PWA assets. Bump cache version in `sw.js` on releases.

## v0.1.1 — Local response journal
- From Play or Library, select Save responses / Responses. Paste or type your own response and your partner’s response with their permission. Save either or both, and optionally mark the question played. One editable pair per card; no automatic access to iMessage or partner sync.
- History includes Saved responses, independent of played status. Reset history keeps answers; deleting a card deletes its responses locally.
- Responses stay in browser storage in plain text. Backups omit responses by default; opt in to include them as unencrypted JSON. Never upload personal backups to the public repository. Old v0.1 backups merge without removing responses. Included response fields merge by newest edit timestamp (including intentional clears), with ties keeping the local field. Labels are from the exporting device’s perspective; do not import a partner’s private backup as if it were your own.
- Upgrade: export a v0.1 backup first. Replace the changed files (`index.html`, `app.js`, `storage.js`, `styles.css`, `sw.js`, `README.md`) in the same repository, commit, wait for Pages deployment, then reopen the existing home-screen app online. The storage key is unchanged. Do not uninstall or clear browser data. Avoid downgrading to v0.1 after entering answers, as it does not understand the added data.
