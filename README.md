# Birddex

A Pokédex-style bird collection app for Chris's backyard sanctuary in Duluth, GA (Gwinnett County).

- **Dex** of 276 Gwinnett species in three scopes (Backyard 110 · Local 216 · County 276), each with seen/photographed completion
- **Rarity tiers** (Common → Legendary) from real eBird checklist frequency, plus out-of-season bonuses
- **Songs & calls** for every bird (xeno-canto, credited)
- **Sighting log** with photos (auto-resized, EXIF date), counts, feeders, notes, auto weather
- **Feeders** — refill log and which foods bring which birds
- **Awards** — XP, levels, 33 achievements, a seasonal challenge every quarter
- **Nearby** — recent eBird reports within a radius, birds still needed listed first
- Syncs across devices through a Google Sheet + Drive folder (Apps Script backend); works offline and uploads later

Live app: `https://artificialfear.github.io/birddex/`

## One-time setup (Mat)

### 1. Turn on GitHub Pages
Repo **Settings → Pages → Build and deployment → Deploy from a branch → `main` / `/docs` → Save.**
The site is live 1–2 minutes later.

### 2. Create the backend (personal Google account, not SCCPSS)
1. Make a new Google Sheet named **Birddex Data**.
2. **Extensions → Apps Script.** Delete the starter code, paste all of [`backend/Code.gs`](backend/Code.gs), click **Save**.
3. Reload the Sheet. A **Birddex** menu appears.
4. **Birddex → 1. Set up sheets & photo folder.** Google asks you to authorize (Sheets, Drive, external requests). Choose your account → Advanced → Go to project → Allow.
5. **Birddex → 2. Set API keys & passcode.** Paste the eBird key, the xeno-canto key, and pick a passcode for Chris.
6. **Birddex → 3. Test connections.** You should see "eBird: OK" and "xeno-canto: OK".
7. In the Apps Script editor: **Deploy → New deployment → ⚙ Select type: Web app.**
   - Execute as: **Me**
   - Who has access: **Anyone**
   - Deploy, then copy the **Web app URL** (ends in `/exec`).

> Later code updates: paste the new Code.gs, then **Deploy → Manage deployments → ✏️ → Version: New version → Deploy.** Never "New deployment" — that changes the URL.

### 3. Give Chris a one-tap setup link
```
https://artificialfear.github.io/birddex/?api=PASTE_EXEC_URL&code=PASSCODE
```
Opening it saves the connection on that device and removes it from the address bar. On his Android in Chrome: **⋮ → Add to Home screen → Install**, and it runs like a normal app.

The Canon photos: Canon Camera Connect (Wi-Fi) sends JPEGs to his phone, then he adds them from the gallery. RAW-only (.CR3) files can't be read by a browser — set the camera to JPEG or RAW+JPEG.

## Where things live
| What | Where |
|---|---|
| App (static site) | `docs/` → GitHub Pages |
| Backend | `backend/Code.gs` → Apps Script bound to the Birddex Data sheet |
| Sightings, feeders, settings | Tabs in the Birddex Data sheet |
| Photos | Drive folder **Birddex Photos** (view-by-link, so the app can show them) |
| API keys, passcode | Apps Script → Project Settings → Script Properties (never in this repo) |
| Species list & rarity | `docs/data/species.json`, built by `tools/` from `data/ebird-barchart-US-GA-135.txt` |

## Tests
```
node tests/backend.test.js     # Apps Script backend with mocked Google services
python3 tests/e2e.py           # full app in Chromium with mocked backend; screenshots in tests/shots/
```

## Credits
eBird (Cornell Lab of Ornithology) · xeno-canto recordists (CC licenses, credited per recording) · Wikipedia/Wikimedia Commons reference images · Open-Meteo weather.
