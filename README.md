# Beyond the Surface — v0.2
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
Card library, favorites, settings and played history are saved in browser localStorage, not GitHub or a server. Local data is not encrypted by this app and may be removed by clearing site data or browser storage eviction. Export regularly. Browser and installed web-app storage may differ. No partner accounts, cloud sync, or blind-answer mode yet. Share only what you want your partner to read. A partner can always pass.

## Source files
`index.html` layout; `styles.css` design; `questions.js` original starter questions; `storage.js` persistence and backup validation; `app.js` interactions; `manifest.json`, icons and `sw.js` PWA assets. Bump cache version in `sw.js` on releases.

## v0.1.1 — Local response journal
- From Play or Library, select Save responses / Responses. Paste or type your own response and your partner’s response with their permission. Save either or both, and optionally mark the question played. One editable pair per card; no automatic access to iMessage or partner sync.
- History includes Saved responses, independent of played status. Reset history keeps answers; deleting a card deletes its responses locally.
- Responses stay in browser storage in plain text. Backups omit responses by default; opt in to include them as unencrypted JSON. Never upload personal backups to the public repository. Old v0.1 backups merge without removing responses. Included response fields merge by newest edit timestamp (including intentional clears), with ties keeping the local field. Labels are from the exporting device’s perspective; do not import a partner’s private backup as if it were your own.
- Upgrade: export a v0.1 backup first. Replace the changed files (`index.html`, `app.js`, `storage.js`, `styles.css`, `sw.js`, `README.md`) in the same repository, commit, wait for Pages deployment, then reopen the existing home-screen app online. The storage key is unchanged. Do not uninstall or clear browser data. Avoid downgrading to v0.1 after entering answers, as it does not understand the added data.

## v0.2 — Card scanner
- Open Scan, select Start camera and allow camera access. On a PC, select a webcam after permission is granted. On iPhone, the rear camera is preferred. The camera stops when you leave the scanner or background the app. HTTPS or localhost is required for live capture.
- Hold one card in the frame, in good light, and select Capture & recognize. Alternatively choose one or several photos (one card per photo); review and save or skip each queued image. English text recognition uses Tesseract.js 5.1.1. The first use requires internet to download the OCR script, worker, language model and WebAssembly assets. OCR runs in the browser; the app does not send card images to an OCR server. Third-party assets are fetched from their respective CDNs, so they receive ordinary network request metadata. Offline OCR is not guaranteed.
- Review and correct the result before saving. Printed deck headings can suggest a category, but there is no color-based or semantic categorization in this release. Select the right deck manually if needed. Duplicate warnings compare normalized text across all decks; OCR errors or wording changes may evade detection.
- Save & scan next adds the card to the library as Physical game. Existing responses and history are preserved because storage.js and the storage key are unchanged. Images are held temporarily in memory, not in backups. No commercial questions are bundled.
- Upgrade from v0.1.1: export a backup first (include responses only if you want an unencrypted private backup), then replace/upload `index.html`, `styles.css`, `scanner.js`, `sw.js`, `README.md`. Reopen the existing app online after deployment; if v0.2 does not appear, close and reopen the app or reload the page. Do not uninstall or clear site data.

## v0.2.1 — recognition improvements
Select Let’s Get Deep layout for upright portrait cards on a dark plain background. The scanner attempts a light-card crop and reads the printed header and question separately, skipping the footer. It tries the opposite orientation when the header cannot be identified, and retries low-confidence question recognition. General mode reads the entire photo and removes the known game hashtag. Use Rotate left/right or Retry OCR after capture. Review every result: automatic cropping and orientation are heuristics and can fail on tilted cards, bright backgrounds or other layouts. Storage schema and response journal are unchanged. Update the five files together; reload normally after the new service worker activates. No card photographs or backups belong in the public repository.

## v0.2.2 — Automatic quarter-turn recognition
Card mode tries 0°, 90°, 270°, and 180° orientations, looking for the printed header before reading the question zone. Low-confidence results may require extra OCR passes. General fallback also checks other orientations if needed. Winning orientation is retained for manual rotation/retry. Portrait positioning guide is visual only; general mode retains a landscape guide. No storage or response schema changes. Back up before replacing files; verify with a sideways card and an upright card locally.

## v0.2.3 — Game collections
- Library → Manage game collections: create game titles and editions. Categories (decks) remain shared, independently of game and edition.
- Existing app originals and custom questions are assigned to Beyond the Surface and Personal questions. Old physical questions are deliberately assigned to Unassigned physical game, not guessed. Use Library filters and Move cards to a game / edition to classify them in bulk; IDs and answers stay attached.
- Play → Game collections: select any combination of games. Library filters by game, edition, deck and source. Scan and Add card retain independent collection/edition choices; scan defaults to Let’s Get Deep / Base game.
- Legacy backup imports preserve existing collection metadata on matching cards. New backups preserve game and edition information; older app versions cannot retain that new metadata. No cloud sync.
- Scanner now crops the light card before checking orientations, allowing landscape bounds; a second header pass helps on sideways cards. Actual device OCR still requires testing.
- Back up (include responses if desired) before replacing the seven changed files; refresh the same localhost origin and check the v0.2.3 header. Test locally before publishing. Keep private backups out of GitHub.

## v0.2.4 — Hands-free scanning
- Start camera, enable Hands-free capture, and place one light card on a plain dark background. The app checks motion and card-shaped regions about four times per second and captures after several stable samples. Review the OCR and select Save & scan next or Skip / clear. Nothing saves automatically.
- After reviewing, lift the previous card off the background until the status says ready, then place the next card. This intentional re-arm step prevents repeated captures of the same stationary card. Manual capture is always available outside OCR processing.
- Counts show scan attempts, successfully saved scans, skipped/discarded scans and scans with a detected duplicate. Retries do not add to scanned. Duplicates can overlap saved/skipped. Counters are per page session, not backed up. Reset is available when no review is pending.
- Captured images are temporary canvas/preview data. Save/skip clears them. Leaving the scanner or backgrounding the app stops the camera, clears queued uploads and clears preview data (after OCR finishes if busy). Unsaved recognized text stays in the editor while the page remains open. Uploaded originals are never deleted. Browser memory is not securely wiped; OCR engine files may remain cached, not card photos.
- Upgrade v0.2.3 by backing up cards and optionally responses, replacing index.html, styles.css, scanner.js, sw.js and README.md, then hard-refreshing the same origin. Data schema and existing card IDs unchanged. Test locally before publishing.

## v0.2.5 — Hands-free re-arm fix
- The scanner now observes card removal during OCR and review as well as after saving or skipping. No automatic capture occurs while a review is pending.
- If you already swapped cards and the scanner is still waiting for removal, press Arm next scan. This explicitly allows one new automatic capture after the scene stabilizes. Use only when ready to scan another card; duplicate checks still apply.
- Upgrade from v0.2.4 by replacing index.html, scanner.js, sw.js and README.md. No database changes. Test locally before publishing.

## v0.2.6 — Background-aware hands-free capture
- The hands-free detector now requires a bounded light region with strong card-edge contrast, rather than relying on the OCR crop alone. A covered or extremely dark camera does not re-arm the scanner.
- Optional calibration: start the camera, remove all cards, let the exposure settle, then tap Calibrate empty background. The temporary reference helps distinguish the next card from changes in background brightness. Recalibrate after changing camera or surface. It is not saved or uploaded.
- Existing review/duplicate checks, counters and manual capture are unchanged. Upgrade from v0.2.5 using the four changed files. Verify v0.2.6 in the header before testing.
- This is still a heuristic for light cards on darker surfaces; extreme glare, cards at frame edges, and textured backgrounds may require manual capture.

## v0.2.7 — Low-light OCR refinements
- Hands-free presence detection and calibration are unchanged. Use diffuse light from the side and recalibrate after any lighting change.
- OCR contrast uses card pixels only, excluding white padding. Header passes use a tighter center region and accept common Ice Breaker OCR substitutions. Card-layout full-image fallback strips known leading headings and may retry the question zone independently. General mode does not use this heading cleanup.
- Review every question and category before saving. Live recognition accuracy depends on focus, lighting and card layout; this update does not guarantee a particular confidence.
- Back up first; replace index.html, scanner.js, sw.js and README.md. Hard refresh at the same origin. No database changes.

## v0.2.8 — Development cache fix
- Use the complete release package to replace all application files in the SAME folder, after backing up cards and optional responses. Do not publish personal backups.
- Localhost intentionally has no offline service worker; keep Python running. In Chrome DevTools > Application > Service Workers, unregister the old worker and close other localhost tabs before reopening the same localhost address. If needed, delete only Beyond the Surface entries under Cache Storage, NOT Local Storage or site data.
- GitHub Pages retains offline support using a versioned release snapshot. All script and stylesheet URLs are release-versioned, and offline fallback is scoped to the active release cache.
- No changes to storage schema, questions, OCR or response journal in this release.
