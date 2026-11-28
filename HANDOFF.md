# HANDOFF — Birddex

Personal birding app Mat built for his brother **Chris** (Duluth, GA; Android phone + Canon camera; uses Merlin).
Public repo `artificialfear/birddex`, GitHub Pages from `main` `/docs`.

## Status (v1.0.0, 2026-11-28)
- App, backend, data pipeline, tests all done. Backend tests 12/12; e2e passes with zero console errors.
- **Not yet done by Mat:** create the Apps Script deployment and send Chris the setup link (README steps 2–3).
- eBird and xeno-canto keys were tested only through mocks. The sandbox can't reach either API. First real check is **Birddex → 3. Test connections** in the Sheet.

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
- Service worker is network-first. Bump `CACHE` in `docs/sw.js` and the `?v=` in index.html on every release.

## Data decisions (Mat approved the tiers; overrides applied as defaults when he said "build it")
- Rarity = the species' **3rd-best week** (% of Gwinnett checklists). Cutoffs: ≥20% Common, ≥5% Uncommon, ≥1% Rare, ≥0.2% Epic, otherwise Legendary.
- Manual bumps: Eastern Screech-Owl → Uncommon; Whip-poor-will and Chuck-will's-widow → Rare (night birds are under-reported).
- Excluded escapes/domestics: Muscovy Duck, Swan Goose, Egyptian Goose, Red Junglefowl, Monk and Nanday Parakeets, Pin-tailed Whydah.
- Backyard list (110) is a hand-picked set in `tools/2_assign_scope_season.py`. It includes the winter feeder vagrants as backyard Legendaries.
- Scopes are nested: Local = Backyard + non-Legendary others; County = all 276.
- "Caught" = Seen (any sighting or photo) and Photographed. Chris chose no "heard-only" status.

## Open items / ideas
- Mat never answered whether the sanctuary has a pond or creek. If it does, move Wood Duck, Green Heron, Belted Kingfisher and Louisiana Waterthrush into Backyard.
- Chris logs in Merlin and Birddex separately. If he signs into eBird inside Merlin, an eBird "Download My Data" CSV import could pre-fill his life list (not built).
- Possible later additions: custom names for Local hotspots, sharing a "card" image of a new find, notifications for eBird rare alerts.
- The passcode is visible in the setup link and the client; it only keeps strangers out. The repo is public, so never commit keys.
