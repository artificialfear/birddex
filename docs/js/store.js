// Data layer: species list, synced state, IndexedDB cache, offline outbox, Apps Script API.
import { uid, weekIndex, dayKey, RARITY_XP, toast } from './util.js';
import { note } from './diag.js';
let botdFn = null;
export const registerBotd = fn => { botdFn = fn; };

/* ---------------- IndexedDB (tiny key/value + outbox) ---------------- */
const DB_NAME = 'birddex';
let dbp;
function db() {
  if (!dbp) {
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore('kv');
        r.result.createObjectStore('outbox', { keyPath: 'seq', autoIncrement: true });
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  return dbp;
}
async function tx(store, mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const out = fn(t.objectStore(store));
    t.oncomplete = () => res(out && 'result' in out ? out.result : out);
    t.onerror = () => rej(t.error);
  });
}
export const kv = {
  get: k => tx('kv', 'readonly', s => s.get(k)),
  set: (k, v) => tx('kv', 'readwrite', s => s.put(v, k)),
  del: k => tx('kv', 'readwrite', s => s.delete(k))
};
const outbox = {
  all: () => tx('outbox', 'readonly', s => s.getAll()),
  add: op => tx('outbox', 'readwrite', s => s.add(op)),
  del: seq => tx('outbox', 'readwrite', s => s.delete(seq)),
  put: op => tx('outbox', 'readwrite', s => s.put(op)),
  clear: () => tx('outbox', 'readwrite', s => s.clear())
};

/* ---------------- Config (per device) ---------------- */
export const DEFAULT_HOME = { lat: 34.0029, lng: -84.1446, label: 'Duluth, GA' };
export const config = {
  api: localStorage.getItem('bd.api') || '',
  pass: localStorage.getItem('bd.pass') || '',
  theme: localStorage.getItem('bd.theme') || 'auto'
};
export function setConfig(k, v) {
  config[k] = v;
  localStorage.setItem('bd.' + k, v);
}

/* ---------------- State ---------------- */
export const state = {
  species: [],            // static Gwinnett list
  byName: new Map(),
  byNum: new Map(),
  taxonomy: {},           // name -> {sci, code}
  types: {},              // type id -> {label, icon, color}
  Sightings: [],
  Photos: [],
  Feeders: [],
  FeederLog: [],
  Settings: {},
  pending: 0,
  sync: 'idle',           // idle | syncing | offline | error | local
  lastSync: null
};
const listeners = new Set();
export const onChange = fn => (listeners.add(fn), () => listeners.delete(fn));
let version = 0;
const emit = () => { version++; listeners.forEach(fn => fn()); };

export async function loadSpecies() {
  const [res, types] = await Promise.all([fetch('data/species.json'), fetch('data/types.json').then(r => r.json()).catch(() => ({}))]);
  state.types = types;
  state.species = await res.json();
  state.species.forEach(s => { state.byName.set(s.name, s); state.byNum.set(s.n, s); });
}

export async function init() {
  await loadSpecies();
  const cached = await kv.get('state');
  if (cached) Object.assign(state, pickData(cached));
  state.taxonomy = (await kv.get('taxonomy')) || {};
  await recount();
  if (!config.api) state.sync = 'local';
  emit();
  sync();
  window.addEventListener('online', () => sync());
  setInterval(() => { if (state.pending) flush(); }, 30000);
}

function pickData(o) {
  return {
    Sightings: o.Sightings || [], Photos: o.Photos || [], Feeders: o.Feeders || [],
    FeederLog: o.FeederLog || [], Settings: o.Settings || {}, lastSync: o.lastSync || null
  };
}
const persist = () => kv.set('state', pickData(state));
async function recount() { state.pending = (await outbox.all()).length; }

/* ---------------- API ---------------- */
export async function api(action, payload = {}) {
  if (!config.api) throw Object.assign(new Error('No backend set up yet'), { offline: true });
  let res;
  try {
    res = await fetch(config.api, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ pass: config.pass, action, payload }),
      redirect: 'follow'
    });
  } catch (e) {
    throw Object.assign(new Error('Offline'), { offline: true });
  }
  let body;
  try { body = await res.json(); } catch { throw new Error('Backend returned an unexpected response'); }
  if (!body.ok) throw Object.assign(new Error(body.error === 'auth' ? 'Wrong passcode' : body.error), { auth: body.error === 'auth' });
  return body.data;
}

/* ---------------- Sync ---------------- */
let syncing = false;
export async function sync() {
  if (!config.api) { state.sync = 'local'; emit(); return; }
  if (syncing) return;
  syncing = true;
  state.sync = 'syncing'; emit();
  try {
    await flush(true);
    const data = await api('getData');
    data.Settings = data.Settings || {};
    Object.assign(state, pickData(data));
    // Re-apply anything still waiting to upload so it doesn't vanish from view.
    for (const op of await outbox.all()) applyLocal(op);
    state.lastSync = new Date().toISOString();
    state.sync = state.pending ? 'offline' : 'idle';
    await persist();
    if (!Object.keys(state.taxonomy).length) loadTaxonomy();
  } catch (e) {
    state.sync = e.offline ? 'offline' : 'error';
    state.syncError = e.message;
  } finally {
    syncing = false;
    emit();
  }
}

let flushing = false, flushAgain = false;
export async function flush(inner = false) {
  if (!config.api) return;
  if (flushing) { flushAgain = true; return; } // changes queued mid-upload get sent right after
  flushing = true;
  flushAgain = false;
  try {
    for (const op of await outbox.all()) {
      try {
        const result = await api(op.action, op.payload);
        if (op.action === 'uploadPhoto' && result) {
          const p = state.Photos.find(x => x.id === result.id);
          if (p) {
            // keep the phone's copy so the photo shows instantly (and offline) even if Drive is slow
            if (p.localData) await kv.set('pd:' + p.id, p.localData).catch(() => {});
            Object.assign(p, result); delete p.localData;
          }
        }
        await outbox.del(op.seq);
      } catch (e) {
        if (e.offline || e.auth) { state.sync = e.offline ? 'offline' : 'error'; state.syncError = e.message; break; }
        // Photos are precious: retry them on later syncs instead of throwing them away.
        op.tries = (op.tries || 0) + 1;
        if (op.action === 'uploadPhoto' && op.tries < 6) {
          await outbox.put(op);
          state.syncError = `A photo didn’t upload yet (${e.message}). It will retry.`;
          note('sync', `Photo upload try ${op.tries} failed (${op.payload.species}): ${e.message}`);
          continue;
        }
        console.warn('Dropping failed change', op.action, op.payload?.species || op.payload?.table || '', e.message);   // a bad request will never succeed; don't block the queue
        if (op.action === 'uploadPhoto') {
          toast(`A ${op.payload.species} photo couldn’t upload after several tries: ${e.message}`, 6000);
          state.Photos = state.Photos.filter(x => x.id !== op.payload.id);
        }
        await outbox.del(op.seq);
      }
    }
  } finally {
    flushing = false;
    await recount();
    await persist();
    if (!inner) { if (!state.pending && state.sync !== 'error') state.sync = 'idle'; emit(); }
  }
  if (flushAgain && state.sync !== 'offline' && state.sync !== 'error') return flush(inner);
}

function applyLocal(op) {
  const p = op.payload;
  if (op.action === 'save') upsert(p.table, p.record);
  else if (op.action === 'delete') state[p.table] = state[p.table].filter(r => r.id !== p.id);
  else if (op.action === 'setSetting') state.Settings[p.key] = typeof p.value === 'string' ? p.value : JSON.stringify(p.value);
  else if (op.action === 'uploadPhoto') {
    if (!state.Photos.some(x => x.id === p.id)) state.Photos.push({ id: p.id, species: p.species, takenAt: p.takenAt, sightingId: p.sightingId || '', caption: p.caption || '', sex: p.sex || '', localData: p.dataUrl, createdAt: new Date().toISOString() });
  } else if (op.action === 'deletePhoto') state.Photos = state.Photos.filter(r => r.id !== p.id);
}
function upsert(table, rec) {
  const i = state[table].findIndex(r => r.id === rec.id);
  const clean = Object.fromEntries(Object.entries(rec).map(([k, v]) => [k, v == null ? '' : String(v)]));
  if (i >= 0) state[table][i] = clean; else state[table].push(clean);
}

/** Apply a change immediately on this device, queue it for the backend. */
export async function mutate(action, payload) {
  const op = { action, payload, at: Date.now() };
  applyLocal(op);
  await outbox.add(op);
  await recount();
  await persist();
  if (config.api) state.sync = 'syncing';
  emit();
  flush();
}

export const save = (table, record) => mutate('save', { table, record: { ...record, updatedAt: new Date().toISOString() } });
export const remove = (table, id) => mutate('delete', { table, id });
export const setSetting = (key, value) => mutate('setSetting', { key, value });
export const newId = uid;

export async function loadTaxonomy() {
  try {
    const t = await api('taxonomy', { names: state.species.map(s => s.name) });
    state.taxonomy = t || {};
    await kv.set('taxonomy', state.taxonomy);
    emit();
  } catch (e) { /* retried next sync */ }
}

export async function resetLocal() {
  await kv.del('state'); await outbox.clear();
}
export async function pendingOps() { return outbox.all(); }

/* ---------------- Derived data ---------------- */
export function settingJSON(key, fallback) {
  try { return JSON.parse(state.Settings[key] || ''); } catch { return fallback; }
}
export const ownerName = () => state.Settings.ownerName || 'Chris';
export function home() {
  const h = settingJSON('home', null);
  return h && isFinite(h.lat) ? h : DEFAULT_HOME;
}

/** Zoomed crops are saved as their own photos with id "<full photo id>-crop". */
export const isCrop = p => !!p && /-crop$/.test(p.id);
export const fullIdOf = p => p.id.replace(/-crop$/, '');

/** Per-species stats built from sightings + photos. Memoized by data version. */
let memoVersion = -1, memo = null;
export function stats() {
  if (memoVersion === version && memo) return memo;
  const by = new Map();
  const get = name => {
    if (!by.has(name)) by.set(name, { sightings: [], photos: [], first: null, last: null });
    return by.get(name);
  };
  const sorted = [...state.Sightings].sort((a, b) => a.ts.localeCompare(b.ts));
  for (const s of sorted) {
    const g = get(s.species);
    g.sightings.push(s);
    if (!g.first) g.first = s;
    g.last = s;
  }
  for (const p of state.Photos) get(p.species).photos.push(p);
  const has = (v, x) => String(v || '').includes(x);
  const favs = settingJSON('favorites', {});
  for (const [name, g] of by) {
    // newest first; a zoomed crop sorts ahead of its own full frame so it becomes the Dex/card picture
    g.photos.sort((a, b) => (b.takenAt || b.createdAt || '').localeCompare(a.takenAt || a.createdAt || '') || isCrop(b) - isCrop(a));
    g.shots = g.photos.filter(p => !isCrop(p) || !g.photos.some(q => q.id === fullIdOf(p))).length; // a crop + its full frame = one shot
    g.cover = g.photos.find(p => p.id === favs[name]) || g.photos[0] || null;
    // seen = in the collection (seen or heard, like an eBird life list); sawIt = actually seen; heardOnly = only heard so far
    g.sawIt = g.sightings.some(s => !s.heard) || g.photos.length > 0;
    g.heard = g.sightings.some(s => s.heard);
    g.seen = g.sawIt || g.heard;
    g.heardOnly = g.seen && !g.sawIt;
    g.photographed = g.photos.length > 0;
    const sp = state.byName.get(name);
    g.dimorphic = !!sp?.dimorphic;
    g.maleSighting = g.sightings.find(s => has(s.sex, 'M')) || null;
    g.femaleSighting = g.sightings.find(s => has(s.sex, 'F')) || null;
    g.malePhoto = g.photos.find(p => has(p.sex, 'M')) || null;
    g.femalePhoto = g.photos.find(p => has(p.sex, 'F')) || null;
    g.male = !!(g.maleSighting || g.malePhoto);
    g.female = !!(g.femaleSighting || g.femalePhoto);
    g.complete = g.sawIt && (!g.dimorphic || (g.male && g.female)); // a heard-only bird needs a sighting to be complete
  }
  memoVersion = version;
  memo = by;
  return by;
}
export const speciesStat = name => stats().get(name) || { sightings: [], photos: [], seen: false, sawIt: false, heard: false, heardOnly: false, shots: 0, photographed: false, cover: null, dimorphic: !!state.byName.get(name)?.dimorphic, male: false, female: false, complete: false };

export function scopeList(scope) {
  if (scope === 'Backyard') return state.species.filter(s => s.scope === 'Backyard');
  if (scope === 'Local') return state.species.filter(s => s.scope !== 'County');
  return state.species;
}

/** How likely a bird is this week compared with its best week (0..1) and raw frequency. */
export function nowFreq(sp, d = new Date()) {
  const w = weekIndex(d);
  const f = sp.w[w] || 0;
  const peak = Math.max(...sp.w);
  return { f, rel: peak ? f / peak : 0, peak };
}
export function isOutOfSeason(sp, d) {
  const { f, peak } = nowFreq(sp, d);
  return peak > 0.01 && f < peak * 0.12;
}

/** XP and per-event breakdown. */
export function xpSummary() {
  const st = stats();
  let xp = 0;
  const events = [];
  for (const [name, g] of st) {
    const sp = state.byName.get(name);
    if (!sp) continue;
    if (g.seen) xp += g.sawIt ? RARITY_XP[sp.rarity] : Math.round(RARITY_XP[sp.rarity] / 2); // heard-only earns half until seen
    if (g.photographed) xp += Math.round(RARITY_XP[sp.rarity] / 2);
    xp += g.sightings.length; // 1 per sighting
    for (const s of g.sightings) if (isOutOfSeason(sp, new Date(s.ts))) xp += 20;
    if (g.dimorphic && g.male && g.female) xp += Math.round(RARITY_XP[sp.rarity] / 2); // pair bonus
  }
  // Bird of the Day bonus: once per day the day's bird was logged
  const days = new Set();
  for (const s of state.Sightings) {
    const k = s.ts.slice(0, 10);
    if (!days.has(k) && botdFn && botdFn(k)?.name === s.species) { days.add(k); xp += 15; }
  }
  return { xp, events, botdDays: days.size };
}
const TITLES = ['Fledgling', 'Feeder Watcher', 'Backyard Birder', 'Field Birder', 'Keen Lister', 'Ace Birder', 'Master Birder', 'Legendary Birder'];
export function levelFor(xp) {
  // Level n needs 100 * n(n-1)/2 XP: 0, 100, 300, 600, 1000...
  let n = 1;
  while (100 * (n * (n + 1)) / 2 <= xp) n++;
  const floor = 100 * (n * (n - 1)) / 2, next = 100 * (n * (n + 1)) / 2;
  return { level: n, title: TITLES[Math.min(TITLES.length - 1, Math.floor((n - 1) / 2))], floor, next, pct: (xp - floor) / (next - floor) };
}

export function daysLogged() {
  return new Set(state.Sightings.map(s => dayKey(s.ts))).size;
}
