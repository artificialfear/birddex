# Changelog

## 1.9.0 — 2026-11-28
- **New BirdDex logo** in the header, plus a new home-screen icon and browser-tab icon. The bird is orange on black.

## 1.8.1 — 2026-11-28
- **No more blank screen after an update.** For a few minutes after an update, GitHub can serve a mix of old and new files, which could stop the app from starting. If it hasn't started after 10 seconds, it now clears its cache and reloads once, and after that shows a Reload button.

## 1.8.0 — 2026-11-28
- **Heard only.** Log a bird you heard but didn't see: use the new **Seen it / Heard only** switch when logging, or tap **🔊 Heard** next to a Sound ID match to log it in one tap. Heard birds count toward the Dex with a 🔊 marker and half the XP. Seeing one later completes it and earns the rest. There's a new **🔊 Heard only** filter in the Dex.
- **Report a problem** (Settings, and on Sound ID's microphone help): sends Mat a short technical report with the app version, browser, microphone and storage status, uploads still waiting, and recent photo, Sound ID and bird-finder events. It never includes photos or the passcode. **Copy report** works even without a connection.
- **Crop screen:** opens zoomed in on the bird. Pinch to zoom, drag to pan, and **Whole photo** zooms back out.
- **🔍 Zoom in** in the photo viewer makes a zoomed-in copy of older photos.

## 1.7.0 — 2026-11-28
- **Auto-zoom on the bird.** When a photo is added, a small bird-finder model (4 MB, downloaded once, runs on the phone) finds the bird and saves a sharp close-up cut from the full-resolution file. The close-up becomes the Dex and card photo, and the full photo is kept too (now saved at up to 2400px). Tap **Zoomed** on a thumbnail to use the full photo instead.
- **Long-press to crop.** In the photo viewer, long-press a bird to get a tight box around it. Drag the box or its corners to adjust, then **Save to phone** (or **Share**). Zoomed photos have a **Full photo** button.
- A close-up and its full photo count as one photo in the Journal.

## 1.6.0 — 2026-11-28
- **Journal → Photos** (new first tab): every bird Chris has photographed, shown with his own pictures in a Dex-style grid. It has the Backyard/Local/County switch, an X-of-Y photographed progress bar, ♂♀ photo pairs, photos by rarity, total photos, newest photo, and most-photographed bird. It can be searched and sorted (newest, Dex #, rarity, most photos, A–Z). Tap a bird to open its page and photos.
- **Brave help:** if Brave blocks the microphone, Sound ID now shows Brave's own steps instead of Chrome's.

## 1.5.0 — 2026-11-28
- **Bird of the Day shows a picture.** It was never loading its image; now it loads first, before the Dex grid.
- **Any photo format.** Photos are converted the moment they're picked, so iPhone/Android HEIC photos and Canon RAW files (.CR3/.CR2, using the camera's built-in preview) now work. Each photo shows "Reading…" then its preview.
- **No more silent drops.** A file that can't be opened is outlined in red with a message instead of quietly vanishing. Photos that fail to upload retry on later syncs instead of being thrown away.
- **Photos always show.** The phone keeps its own copy of each photo, and if a Google Drive link fails the app tries a second Drive address, then the saved copy.

## 1.4.0 — 2026-11-28
- **Sound ID downloads once.** The 52 MB model is now kept on the phone in its own storage that app updates don't clear, and works offline. The Listen screen says when it's already saved.
- **Microphone prompt fixed.** The app now asks for the mic the moment you tap, and starts listening while the model loads. If the mic is blocked, Listen shows how to allow it.
- Warning when Birddex is opened inside another app's browser (Facebook, Messenger and the like), which blocks the mic and may forget downloads.

## 1.3.0 — 2026-11-28
- **Black and orange theme** across the whole app and the Birddex cards (Chris's pick). New orange-on-black app icon. The light/dark switch was removed.
- **Back button closes pop-ups.** On Android, Back now closes the open sheet, photo viewer, card or form instead of leaving the screen.

## 1.2.0 — 2026-11-28
- **Bird of the Day:** one featured Gwinnett bird each day, on the Dex. Logging it that day earns +15 XP.
- **Sound ID:** tap 🎙️ to listen. BirdNET runs on the phone (52 MB one-time download, then offline) and lists Gwinnett birds it hears, each with a Log button.
- **Male and female:** for the 100 species where they look different, log which you saw. Those Dex entries complete only once both are found, with a pair bonus. Cards show ♂/♀ marks and a side-by-side photo once both are photographed. Photos can be tagged ♂/♀.
- New achievements: Pair Up, Matchmaker, Backyard Master, Daily Find, Daily Devotee, Good Ears.

## 1.1.0 — 2026-11-28
- **Birddex cards.** The first photo of a new species reveals a collectible card: dex number, original bird-life types, capture date and a field note. Cards can be saved as an image or shared.
- Every bird page now shows its types and a field note, plus "View Birddex card" once photographed.
- 19 original types (Songbird, Raptor, Night, Nectar-sipper, Tree-climber, Mimic…) and a hand-written fact for all 276 species.

## 1.0.3 — 2026-11-28
- Photos saved right after a sighting now upload immediately instead of waiting up to 30 seconds.

## 1.0.2 — 2026-11-28
- Updates now reach phones right away instead of after a cache delay.

## 1.0.1 — 2026-11-28
- Fixed reference bird photos not loading (Wikipedia changed its image host).

## 1.0.0 — 2026-11-28
- First release for Chris: Gwinnett Birddex with Backyard / Local / County scopes and Common → Legendary rarity.
- Songs & calls on every bird, "when to look" season chart, reference images.
- Log sightings with photos, counts, feeders, notes and automatic weather; edit or delete later.
- Feeders with refill log and "which food brings who".
- XP, levels, 33 achievements and a seasonal challenge.
- Nearby eBird reports with birds you still need listed first.
- Syncs through Google Sheets + Drive; works offline. Light/dark theme.
