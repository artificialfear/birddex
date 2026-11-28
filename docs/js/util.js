export const VERSION = '1.8.0';
// Small shared helpers: escaping, dates, ids, icons, toasts.

export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export const RARITIES = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary'];
export const RARITY_XP = { Common: 10, Uncommon: 25, Rare: 50, Epic: 100, Legendary: 250 };
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Local "YYYY-MM-DDTHH:MM" for datetime-local inputs. */
export function localStamp(d = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
export const parseStamp = s => (s ? new Date(s.length === 16 ? s + ':00' : s) : null);
export const dayKey = s => String(s || '').slice(0, 10);

export function fmtDate(s, opts = {}) {
  const d = parseStamp(s);
  if (!d || isNaN(d)) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: opts.year ? 'numeric' : undefined });
}
export function fmtTime(s) {
  const d = parseStamp(s);
  if (!d || isNaN(d) || String(s).length < 16) return '';
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}
export function fmtDay(key) {
  const d = new Date(key + 'T12:00:00');
  const today = dayKey(localStamp());
  const y = new Date(); y.setDate(y.getDate() - 1);
  if (key === today) return 'Today';
  if (key === dayKey(localStamp(y))) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric', year: d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined });
}

/** eBird bar-chart week index 0..47 (4 "weeks" per month; the 4th runs to month end). */
export function weekIndex(d = new Date()) {
  const q = Math.min(3, Math.floor((d.getDate() - 1) / 7));
  return d.getMonth() * 4 + q;
}

export function seasonOf(d = new Date()) {
  const m = d.getMonth();
  if (m === 11 || m <= 1) return 'Winter';
  if (m <= 4) return 'Spring';
  if (m <= 7) return 'Summer';
  return 'Fall';
}
/** Season key like "Winter 2026–27" plus its start/end dates. */
export function seasonWindow(d = new Date()) {
  const s = seasonOf(d);
  const y = d.getFullYear(), m = d.getMonth();
  let start, end, label;
  if (s === 'Winter') {
    const sy = m === 11 ? y : y - 1;
    start = new Date(sy, 11, 1); end = new Date(sy + 1, 2, 1);
    label = `Winter ${sy}–${String(sy + 1).slice(2)}`;
  } else {
    const sm = { Spring: 2, Summer: 5, Fall: 8 }[s];
    start = new Date(y, sm, 1); end = new Date(y, sm + 3, 1);
    label = `${s} ${y}`;
  }
  return { season: s, label, start, end };
}

export function toast(msg, ms = 2600) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}

export function debounce(fn, ms = 200) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

const P = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const icon = {
  dex: P('<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>'),
  nearby: P('<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'),
  plus: P('<path d="M12 5v14M5 12h14"/>'),
  journal: P('<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11"/><path d="M9 8h6"/>'),
  trophy: P('<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>'),
  gear: P('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  back: P('<path d="M15 18l-6-6 6-6"/>'),
  close: P('<path d="M18 6L6 18M6 6l12 12"/>'),
  play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>',
  camera: P('<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>'),
  eye: P('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  check: P('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  search: P('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>'),
  star: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/></svg>',
  bird: '<svg viewBox="0 0 64 64" fill="currentColor" aria-hidden="true"><path d="M46 14c-4 0-7 2.4-8.3 5.8L24 26c-8 3.6-13 10-13 18 0 2 .3 3.8.8 5.4L4 56h19c9.5 0 18-5.5 21-14l2-6.5 3-3.5h7l-6-5V22l6-3-6-1.6C49 15 47.7 14 46 14zm1.5 5.5a1.6 1.6 0 1 1 0 3.2 1.6 1.6 0 0 1 0-3.2z"/></svg>',
  feeder: P('<path d="M12 3l8 5H4z"/><path d="M6 8v9h12V8"/><path d="M4 17h16M9 12h6"/>'),
  sun: P('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  info: P('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>'),
  edit: P('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>'),
  trash: P('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
  ext: P('<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>')
};

/* ---------- Back button closes the top pop-up ----------
   Each pop-up pushes a history entry when it opens. Android's back button (or browser back)
   pops that entry, and we close the top pop-up instead of leaving the page. Closing a pop-up
   with its own button removes its history entry, so the history stays in step. */
const overlayStack = [];
let skipPops = 0;
window.addEventListener('popstate', () => {
  if (skipPops > 0) { skipPops--; return; }
  const top = overlayStack.pop();
  if (top) top.close(true);
});
/** Register a pop-up. `remove` takes it off the page. Returns close(), which also tidies history. */
export function trackOverlay(remove) {
  const entry = { closed: false };
  entry.close = fromBack => {
    if (entry.closed) return;
    entry.closed = true;
    const i = overlayStack.indexOf(entry);
    if (i >= 0) overlayStack.splice(i, 1);
    remove();
    if (!fromBack && history.state && history.state.bdOverlay) { skipPops++; history.back(); }
  };
  overlayStack.push(entry);
  history.pushState({ bdOverlay: true }, '');
  return () => entry.close(false);
}
/** Close every open pop-up (used before navigating to another screen). */
export function closeAllOverlays() {
  while (overlayStack.length) overlayStack[overlayStack.length - 1].close(false);
}

/** True inside another app's built-in browser (Facebook, Messenger, Instagram, Google app, Android WebView),
 *  which often blocks the microphone and doesn't keep downloads. */
export const inAppBrowser = () => /FBAN|FBAV|FB_IAB|Instagram|Messenger|Line\/|Snapchat|; wv\)|GSA\//.test(navigator.userAgent);
