# HANDOFF — Birddex

Personal birding app Mat built for his brother **Chris** (Duluth, GA; Android phone + Canon camera; uses Merlin).
Public repo `artificialfear/birddex`, GitHub Pages from `main` `/docs`.

## Status (v1.9.0, 2026-11-28)
- Live at artificialfear.github.io/birddex (Pages: main /docs).
- Backend deployed from Mat's personal Gmail: Sheet "Birddex Data", Apps Script project "Birddex Backend", web app deployment (Execute as Me, Anyone; now version 4 "Birddex v1.8.0 (heard + reports)", same URL). The /exec URL is deliberately not in this public repo; Mat has it.
- Test connections passed live: eBird OK, xeno-canto OK, passcode set, photo folder created. The live backend accepts requests from the github.io origin and rejects a wrong passcode.
- Next: Mat sends Chris the setup link (README step 3).

## Architecture
- Vanilla ES modules, no build step. `docs/js/app.js` is the router; views in `docs/js/views/`.
- `store.js` handles state, the IndexedDB cache and an **outbox**: every change applies locally, queues in IndexedDB and flushes to Apps Script, so the app works offline. Photos queue as data URLs.
- Backend `doPost` takes a JSON body `{pass, action, payload}` sent as `text/plain` to avoid a CORS preflight. Actions: ping, getData, save, saveMany, delete, setSetting, uploadPhoto, deletePhoto, taxonomy, calls, nearby.
- All sheet cells are plain text (`@` format) and read with getDisplayValues, so dates never auto-convert.
- Photos: the client resizes to 1600px JPEG and the backend saves to Drive (anyone with link can view). They display via `drive.google.com/thumbnail?id=…&sz=w…`.
- Reference images come from the Wikipedia REST summary, looked up by scientific name first (from eBird taxonomy), then common name, then "name (bird)". This stops "Merlin" from hitting the wizard page. Cached in IndexedDB.
- Calls: the backend queries xeno-canto v3 (`sp:"Genus species"`, US / quality A first) and caches results in the CallsCache tab for 30 days.
- Nearby: eBird `/data/obs/geo/recent` + `/notable`, cached 30 minutes in CacheService.
- Weather: Open-Meteo forecast (past 7 days) or archive API, at the home location's coordinates.
- Service worker is network-first and revalidates every same-origin request (`cache: 'no-cache'`), because GitHub Pages' 10-minute HTTP cache otherwise served stale ES modules. A new SW triggers one automatic reload. Bump `CACHE` in `docs/sw.js`, the `?v=` in index.html and the version in settings.js on every release.
- Wikipedia thumbnails (thumb.wikimedia.org) must be used exactly as returned. Rewriting the size in the URL makes them fail (v1.0.1 fix).

## Birddex cards (v1.1.0)
- `docs/js/card.js` draws an original card design on a 1080×1512 canvas, so the on-screen card and the PNG export match. It deliberately doesn't copy the Pokédex frame or Pokémon type names (Mat's request was "like Pokémon"; we agreed on an original design).
- Triggered in log.js when a save adds the first photo of a species (reveal flip). The bird page has "View Birddex card". Seen-only new species still get the old celebrate().
- Export needs a CORS-clean image: the just-taken local data URL, or the backend `photoData` action (returns the Drive file as a data URL, cached in IndexedDB `pd:<photoId>`). Drive thumbnail fallback is display-only.
- Types and facts live in `tools/card_data.py` → `tools/4_add_card_data.py` → species.json `types`/`fact` plus `docs/data/types.json`. Facts were written for Birddex; specific claims spot-checked (Savannah Sparrow naming, Red-eyed Vireo 22,197 songs, Brown Thrasher 1,100+ songs).

## v1.2.0 features
- **Bird of the Day** (`docs/js/botd.js`): FNV hash of the local date picks from Backyard+Local species with ≥2% frequency that eBird week, so every device shows the same bird. Merlin's Bird of the Day can't be mirrored: it's personalized per user and has no public feed (explained to Mat).
- **Sound ID** (`docs/birdnet/`, `docs/js/views/listen.js`): BirdNET acoustic model (CC BY-SA 4.0) and TF.js 4.14 vendored locally. The worker reuses BirdNET Live's MIT spectrogram layer and STFT kernel (credited in NOTICE.md). Predictions every 1.5 s on the last 3 s, limited to Gwinnett species via `gwinnett-map.json`. That map comes from tools/4_add_card_data.py, which handles name aliases (newer eBird names) and *stand-ins* (out-of-range sister species such as Black-capped → Carolina Chickadee). tests/soundid.py runs the real model on a chickadee clip (expects Carolina Chickadee >0.5).
- **Sexes**: `dimorphic` flag on 100 species (tools/card_data.py DIMORPHIC). Sightings and Photos have a `sex` column (`M`, `F`, `MF`, or blank). The backend adds missing header columns automatically (ensureHeaders_). Complete = seen, plus both sexes if dimorphic. The pair bonus is half the rarity XP. The card splits the photo when both sexes are photographed; a first photo of the second sex triggers an "upgrade" reveal.

## v1.3.0
- Single black/orange theme. Palette lives in the `:root` block of app.css (`--accent: #ff7a1a`, `--on-accent` for text on orange). Card colors are hard-coded in card.js. Legendary changed to bright gold (#ffd23f) so it doesn't read as the orange accent. theme.js always sets dark; the settings toggle was removed.
- Back button: `trackOverlay()` in util.js pushes a history entry per pop-up. popstate closes the top one, and closing in-app pops the entry (skipPops guard). Every pop-up must go through it (log sheets, lightbox, celebrate, card overlay, feeder/refill sheets); e2e covers it.

## v1.4.0 (Chris's first real use)
- Reported: no mic prompt, and asked to download the model every launch. Causes: getUserMedia ran after the model loaded (outside the tap); the status text always showed the download wording; the model was revalidated on every launch through the network-first SW.
- Fix: sw.js serves `/birdnet/` cache-first from `birddex-birdnet-v1`, which activate() never deletes. listen.js requests the mic first, captures audio while the worker loads, checks the cache to show "saved on this phone", calls navigator.storage.persist(), and has help panels (blocked / in-app browser / no mic). `inAppBrowser()` UA check in util.js; banner on the Dex. SW now registers on any secure context (including localhost for tests).
- tests/soundid_offline.py: download once → offline reload → model loads with no network; blocked mic shows help.

## v1.5.0 (photo fixes)
- Reported: Bird of the Day had no picture; Chris's first photo log showed a blank circle and no photo was saved (Sheet had the sighting, 0 Photos rows; live upload path tested fine from Mat's browser). Likely cause: an undecodable file (HEIC or Canon RAW) failed in resizePhoto at save time, the error was only a brief toast, and celebrate() got the raw object URL.
- dex.js mount never hydrated `.botd`; now hydrates it before the grid (otherwise it queues behind ~110 Wikipedia lookups).
- media.js `readPhoto(file)`: JPEG/PNG/WebP via createImageBitmap; HEIC via vendored heic2any 0.0.4 (MIT, `docs/vendor/`, loaded lazily, not in SW SHELL); RAW via scanning for embedded JPEG SOI markers and keeping the largest decodable one (stops at ≥1600px). Conversion happens on pick; log.js thumbs show reading/ok/bad states and save only `ok` photos.
- store.js flush: failed uploadPhoto ops get `tries` and stay in the outbox (up to 6), then drop with a toast. Successful uploads copy localData to kv `pd:<id>` first.
- `photoTag(p)` renders his photos with `data-pid`; a global capture-phase img error handler falls back Drive thumbnail → lh3 → kv `pd:` copy → backend `photoData`. hydratePhotos() swaps in the local copy when present.
- tests/photos.py covers HEIC (pillow-heif), a fake CR3, an unreadable file, Bird of the Day image, both fallbacks, and the local copy. Needs `pip install pillow-heif`.

## v1.6.0
- Journal gets a default **Photos** tab (Mat chose "new first tab" and all four stat groups). journal.js `photosView()`/`photoGrid()`, its own state `pui` (the scope is shared with the Dex via localStorage `bd.scope`). Cards use `photoTag(cover)`; the ♂/♀ marks show *photo* coverage, not sightings. e2e checks the count against Backyard photos, newest-first sort, search and A–Z sort.
- listen.js HELP.blocked detects Brave via `navigator.brave` and gives Brave's steps.

## v1.7.0 (auto-zoom + long-press crop)
- Mat chose: sharp crop + keep the original; long-press gives a tight rectangle (not a background cut-out, since there's no reliable free model for that); long-press crops save to the phone only (not into Birddex).
- Model: `docs/finder/centernet.{json,bin}` (MB3-CenterNet COCO, class 14 = bird; from @vladmandic/human-models, MIT; see finder/NOTICE.md). Input 512×512 RGB 0–255, output `tower_0/detections` [100×6: x1,y1,x2,y2,score,class] in 512 px. `finder-worker.js` loads the files itself because tf's default loader throws on its mixed float16/float32 weights. The SW serves `/finder/` cache-first from the permanent model cache, like `/birdnet/`.
- `js/finder.js`: `findBirds()` looks at the whole frame, then four overlapping 60% tiles if nothing scores ≥0.4 (for small, distant birds), then NMS. `zoomBox()` gives a 4:3 box with the bird filling ~62%, at least 640px, and skips the crop if the bird already fills >30% of the frame. `autoZoom()` crops from the full-resolution source (RAW: the largest embedded JPEG, no longer capped at 1600; HEIC: the decoded blob).
- Crops are saved as separate Photos rows with id `<fullId>-crop` (no backend change). store.js `isCrop`/`fullIdOf`; the sort puts a crop ahead of its own full frame, so it becomes the cover; `g.shots` counts a crop+full pair as one. Full frames are kept at up to 2400px (`FULL_MAX`).
- Save waits up to 8 s for the finder, then saves without the zoom.
- `js/cropper.js`: `onLongPress` (550 ms, cancelled by moving more than 12 px), `boxForPress` (the bird containing or nearest the press, plus 12% padding; otherwise a box centred on the press), and an editor with move and corner handles that saves to Downloads or opens the share sheet. The source image comes from `cleanPhotoUrl` (card.js) so the canvas isn't tainted.
- tests/zoom.py downloads darknet's eagle.jpg at test time (not committed), pastes it small into a 4000×2667 frame, and checks: zoomed thumbnail, 2400px full frame, 4:3 crop taken from the full resolution, one-shot counting, Full photo button, long-press box overlapping the bird, corner resize, and the downloaded JPEG.

## v1.8.0 (Mat picked improvements 1, 3, 6)
- **Backend (needs deploy):** Sightings gets a `heard` column (`'1'` = heard only); a new `report` action appends to a `Diagnostics` tab, created on first use, which is not returned by getData. **The frontend needs this backend.** An old backend silently drops `heard`, so deploy the backend before or with the frontend.
- **Heard semantics (store.js stats):** `sawIt` = a non-heard sighting or any photo; `heard`; `seen` = sawIt || heard (in the collection, like an eBird life list); `heardOnly`; `complete` now needs `sawIt`. XP: heard-only gets half the rarity XP until seen. log.js `howSeg` (Seen it / Heard only) hides sex and photos in heard mode (`.heard-mode`). The sighting editor can switch it. listen.js has a one-tap `logHeard()` plus "Saw it" (opens the log sheet).
- **Diagnostics:** `js/diag.js` keeps a 60-entry ring log in localStorage `bd.diag`. It records window errors, unhandled rejections and console.warn, plus `note()` calls from readPhoto, autoZoom (ms + tf backend), Sound ID load/fail and mic refusals, and photo upload retries. `snapshot()` collects browser, permissions, graphics, storage, whether the models are saved, the outbox and counts; it never includes the passcode or URL. `js/views/report.js` is the sheet (Send / Copy / preview). `VERSION` now lives in util.js.
- **Reading reports:** open the Birddex Data sheet → Diagnostics tab (newest at the bottom). The `details` column is JSON.
- **Cropper:** the view transform (translate + scale, with `--z` counter-scaling the handles) opens focused on the box. Pinch and pan run on the stage via a pointer map; there's also wheel zoom on desktop. setPointerCapture is wrapped in try.
- **Lightbox 🔍 Zoom in:** for a non-crop photo with no `-crop` sibling, runs autoZoom on cleanPhotoUrl(p) and uploads `<id>-crop`.
- Tests: tests/heard_report.py (feeds the chickadee clip in as a fake microphone WAV, then one-tap heard, log-sheet heard, the Dex/bird page, a later sighting, report send and an old-backend fallback); tests/zoom.py now also covers pinch, Whole photo and Zoom in on an older photo; backend tests for heard and report.

## v1.8.1 boot safety net
- Seen live right after the v1.8.0 push: Mat's Chrome loaded an old util.js with a new app.js (GitHub Pages' CDN caches for up to 10 min) and the page stayed blank. index.html now has an inline watchdog: if `window.__bdBooted` (set in app.js after imports) isn't set within 10 s, it deletes `birddex-v*` caches and reloads once (sessionStorage `bd.bootRetry`), then shows a Reload button. The model caches are left alone. tests/boot_safety.py simulates it.

## v1.9.0 logo
- Mat made the logo in Gemini (original saved in `design/logo-original-gemini.jpg`). I vectorized it with `design/trace-logo.py`: colour masks, then potracer, then SVG paths in the two brand colours (#FF7A1A, #F4F1EA). Note: potracer fills the False pixels, hence `~mask`.
- `docs/icons/logo.svg` (full lockup, transparent) is in the header (`h1.brand`, 30px tall, subtitle "<owner>’s · <page>" in `#title`). `icons/emblem.svg` is the favicon. PNG icons (192, 512, maskable-512 with 22% padding, apple-touch 180, favicon-32) are rendered with cairosvg.
- The logo spells **BirdDex** (capital D); the app's name is still "Birddex" in the manifest, title and text. Asked Mat whether to switch everywhere.

## Data decisions (Mat approved the tiers; overrides applied as defaults when he said "build it")
- Rarity = the species' **3rd-best week** (% of Gwinnett checklists). Cutoffs: ≥20% Common, ≥5% Uncommon, ≥1% Rare, ≥0.2% Epic, otherwise Legendary.
- Manual bumps: Eastern Screech-Owl → Uncommon; Whip-poor-will and Chuck-will's-widow → Rare (night birds are under-reported).
- Excluded escapes/domestics: Muscovy Duck, Swan Goose, Egyptian Goose, Red Junglefowl, Monk and Nanday Parakeets, Pin-tailed Whydah.
- Backyard list (110) is a hand-picked set in `tools/2_assign_scope_season.py`. It includes the winter feeder vagrants as backyard Legendaries.
- Scopes are nested: Local = Backyard + non-Legendary others; County = all 276.
- "Caught" = Seen (any sighting or photo) and Photographed. Chris chose no "heard-only" status.

## Open items / ideas
- Asked Mat (v1.5.0): which format Chris's photos are (phone HEIC, Canon RAW, or JPEG), to confirm the cause of the missing first photo. He needs to re-add that photo to the Cardinal sighting.
- Mat never answered whether the sanctuary has a pond or creek. If it does, move Wood Duck, Green Heron, Belted Kingfisher and Louisiana Waterthrush into Backyard.
- Chris logs in Merlin and Birddex separately. If he signs into eBird inside Merlin, an eBird "Download My Data" CSV import could pre-fill his life list (not built).
- Mat asked for Merlin's exact Bird of the Day; not possible (see above). Birddex has its own.
- Possible later additions: custom names for Local hotspots, sharing a "card" image of a new find, notifications for eBird rare alerts.
- The passcode is visible in the setup link and the client; it only keeps strangers out. The repo is public, so never commit keys.
