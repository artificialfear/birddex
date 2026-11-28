// Images (Wikipedia reference + Drive photos), bird calls, weather, EXIF, resizing.
import { kv, state, api, home } from './store.js';
import { icon } from './util.js';

/* ---------------- Photos stored in Drive ---------------- */
export function photoUrl(p, size = 600) {
  if (!p) return '';
  if (p.localData) return p.localData;
  return p.fileId ? `https://drive.google.com/thumbnail?id=${encodeURIComponent(p.fileId)}&sz=w${size}` : '';
}

/* ---------------- Wikipedia reference images ---------------- */
let refCache = null;
const inflight = new Map();
const queue = [];
let active = 0;

async function loadRefCache() {
  if (!refCache) refCache = (await kv.get('refimg2')) || {};
  return refCache;
}
let saveTimer;
const saveRefCache = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => kv.set('refimg2', refCache), 800); };

async function wikiSummary(title) {
  const r = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`);
  if (!r.ok) return null;
  return r.json();
}
const looksLikeBird = j => j && j.type !== 'disambiguation' && /bird|species|genus|family|passerine|warbler|duck|hawk|owl|sparrow|finch|heron|gull|tern|sandpiper/i.test(`${j.description || ''} ${j.extract || ''}`);

async function fetchRef(name) {
  const sci = state.taxonomy[name]?.sci;
  const tries = [sci, name, `${name} (bird)`].filter(Boolean);
  for (const t of tries) {
    try {
      const j = await wikiSummary(t);
      if (looksLikeBird(j) && j.thumbnail?.source) {
        // Use Wikimedia's URLs exactly as given: rewritten thumbnail sizes are rejected by thumb.wikimedia.org.
        const thumb = j.thumbnail.source;
        const big = j.originalimage?.source && j.originalimage.width <= 2600 ? j.originalimage.source : j.thumbnail.source;
        return { thumb, big, page: j.content_urls?.desktop?.page || '' };
      }
    } catch { /* try next */ }
  }
  return { thumb: '', big: '', page: '' };
}

function pump() {
  while (active < 4 && queue.length) {
    const { name, resolve } = queue.shift();
    active++;
    fetchRef(name).then(v => {
      refCache[name] = v; saveRefCache(); resolve(v);
    }).finally(() => { active--; inflight.delete(name); pump(); });
  }
}

export async function refImage(name) {
  const c = await loadRefCache();
  if (c[name]) return c[name];
  if (!inflight.has(name)) inflight.set(name, new Promise(resolve => { queue.push({ name, resolve }); pump(); }));
  return inflight.get(name);
}

/** Fill every <img data-ref="Bird Name" data-size="thumb|big"> as it scrolls into view. */
let io;
export function hydrateImages(root = document) {
  if (!io) {
    io = new IntersectionObserver(entries => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        io.unobserve(e.target);
        const el = e.target;
        refImage(el.dataset.ref).then(v => {
          const src = el.dataset.size === 'big' ? v.big : v.thumb;
          if (src) { el.onload = () => { el.classList.remove('pending'); if (el.nextElementSibling?.classList.contains('ph')) el.nextElementSibling.remove(); }; el.src = src; }
        });
      }
    }, { rootMargin: '300px' });
  }
  root.querySelectorAll('img[data-ref]:not([src])').forEach(el => io.observe(el));
}

/* ---------------- Calls (xeno-canto via backend) ---------------- */
const callsMem = {};
export async function getCalls(name) {
  if (callsMem[name]) return callsMem[name];
  const cached = await kv.get('calls:' + name);
  if (cached) return (callsMem[name] = cached);
  const sci = state.taxonomy[name]?.sci || '';
  const list = await api('calls', { name, sci });
  await kv.set('calls:' + name, list);
  return (callsMem[name] = list);
}

const audio = new Audio();
audio.preload = 'none';
let current = null; // {btn, bar}
function resetCurrent() {
  if (current) { current.btn.innerHTML = icon.play; current.bar.style.width = '0'; }
  current = null;
}
audio.addEventListener('timeupdate', () => {
  if (current && audio.duration) current.bar.style.width = (audio.currentTime / audio.duration) * 100 + '%';
});
audio.addEventListener('ended', resetCurrent);
audio.addEventListener('error', () => { if (current) current.btn.closest('.call')?.querySelector('.tiny')?.insertAdjacentHTML('beforeend', ' · couldn’t load'); resetCurrent(); });

export function toggleCall(btn) {
  const src = btn.dataset.src;
  const bar = btn.closest('.call').querySelector('.prog i');
  if (current && current.btn === btn) {
    if (audio.paused) { audio.play(); btn.innerHTML = icon.pause; } else { audio.pause(); btn.innerHTML = icon.play; }
    return;
  }
  resetCurrent();
  current = { btn, bar };
  audio.src = src;
  audio.play().catch(() => resetCurrent());
  btn.innerHTML = icon.pause;
}
export function stopAudio() { audio.pause(); resetCurrent(); }

/* ---------------- Weather (Open-Meteo, no key) ---------------- */
const WMO = {
  0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Overcast', 45: 'Fog', 48: 'Fog',
  51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle', 61: 'Light rain', 63: 'Rain', 65: 'Heavy rain',
  66: 'Freezing rain', 67: 'Freezing rain', 71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow grains',
  80: 'Showers', 81: 'Showers', 82: 'Heavy showers', 85: 'Snow showers', 86: 'Snow showers', 95: 'Thunderstorm', 96: 'Thunderstorm', 99: 'Thunderstorm'
};
export async function weatherAt(stamp) {
  const d = new Date(stamp.length === 16 ? stamp + ':00' : stamp);
  const ageDays = (Date.now() - d) / 86400000;
  if (isNaN(d) || ageDays < -0.1) return null;
  const { lat, lng } = home();
  const day = stamp.slice(0, 10);
  const common = `latitude=${lat}&longitude=${lng}&hourly=temperature_2m,weather_code&temperature_unit=fahrenheit&timezone=auto`;
  const url = ageDays <= 6
    ? `https://api.open-meteo.com/v1/forecast?${common}&past_days=7&forecast_days=1`
    : `https://archive-api.open-meteo.com/v1/archive?${common}&start_date=${day}&end_date=${day}`;
  try {
    const j = await (await fetch(url)).json();
    const hourKey = stamp.slice(0, 13) + ':00';
    const i = j.hourly.time.indexOf(hourKey);
    if (i < 0 || j.hourly.temperature_2m[i] == null) return null;
    return { tempF: Math.round(j.hourly.temperature_2m[i]), weather: WMO[j.hourly.weather_code[i]] || '' };
  } catch { return null; }
}

/* ---------------- Photos: EXIF date + resize ---------------- */
export async function exifDate(file) {
  try {
    const buf = await file.slice(0, 256 * 1024).arrayBuffer();
    const v = new DataView(buf);
    if (v.getUint16(0) !== 0xFFD8) return null;
    let off = 2;
    while (off + 4 < v.byteLength) {
      const marker = v.getUint16(off);
      const len = v.getUint16(off + 2);
      if (marker === 0xFFE1 && v.getUint32(off + 4) === 0x45786966) return readTiffDate(v, off + 10);
      if ((marker & 0xFF00) !== 0xFF00) break;
      off += 2 + len;
    }
  } catch { /* not a JPEG with EXIF */ }
  return null;
}
function readTiffDate(v, t) {
  const le = v.getUint16(t) === 0x4949;
  const u16 = o => v.getUint16(t + o, le), u32 = o => v.getUint32(t + o, le);
  const readIfd = (o, want) => {
    const n = u16(o);
    for (let i = 0; i < n; i++) {
      const e = o + 2 + i * 12;
      if (want.includes(u16(e))) return { tag: u16(e), val: u32(e + 8), count: u32(e + 4) };
    }
    return null;
  };
  const ifd0 = u32(4);
  const exifPtr = readIfd(ifd0, [0x8769]);
  let hit = exifPtr && readIfd(exifPtr.val, [0x9003, 0x9004]);
  if (!hit) hit = readIfd(ifd0, [0x0132]);
  if (!hit) return null;
  let s = '';
  for (let i = 0; i < 19; i++) s += String.fromCharCode(v.getUint8(t + hit.val + i));
  const m = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2})/.exec(s);
  return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}` : null;
}

/** Downscale to max 1600px JPEG data URL — keeps Drive storage and uploads small. */
export async function resizePhoto(file, max = 1600, quality = 0.85) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  let w, h, src;
  if (bmp) { w = bmp.width; h = bmp.height; src = bmp; } else {
    src = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
    w = src.naturalWidth; h = src.naturalHeight;
  }
  const scale = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * scale); c.height = Math.round(h * scale);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', quality);
}
