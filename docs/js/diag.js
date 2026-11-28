// "Report a problem": a short on-device log of what happened, plus a snapshot of the phone/browser state,
// sent to the Diagnostics tab of the Birddex Sheet so Mat (and Claude) can see what went wrong.
import { VERSION } from './util.js';

const KEY = 'bd.diag';
const MAX = 60;
let log = [];
try { log = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { log = []; }
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(log.slice(-MAX))); } catch { /* storage full */ } };

/** Record an event. kind: short tag like 'photo', 'mic', 'finder', 'error', 'sync'. */
export function note(kind, msg, data) {
  log.push({ t: new Date().toISOString(), v: VERSION, kind, msg: String(msg).slice(0, 300), ...(data ? { data } : {}) });
  if (log.length > MAX) log = log.slice(-MAX);
  persist();
}
export const recent = () => [...log];

window.addEventListener('error', e => { if (e.message) note('error', e.message, { at: `${(e.filename || '').split('/').pop()}:${e.lineno}` }); });
window.addEventListener('unhandledrejection', e => note('error', 'Unhandled: ' + (e.reason?.message || e.reason)));
const warn = console.warn.bind(console);
console.warn = (...a) => { note('warn', a.map(x => x instanceof Error ? x.message : typeof x === 'string' ? x : JSON.stringify(x)).join(' ')); warn(...a); };

export function browserName() {
  const ua = navigator.userAgent;
  const b = navigator.brave ? 'Brave' : /SamsungBrowser\/[\d.]+/.exec(ua)?.[0] || /EdgA?\/[\d.]+/.exec(ua)?.[0] || /Firefox\/[\d.]+/.exec(ua)?.[0] || /Chrome\/[\d.]+/.exec(ua)?.[0] || 'Unknown browser';
  const os = /Android [\d.]+/.exec(ua)?.[0] || (/iPhone|iPad/.test(ua) ? 'iOS' : /Windows|Mac OS X|Linux/.exec(ua)?.[0] || '');
  const model = /Android [\d.]+; ([^;)]+)/.exec(ua)?.[1] || '';
  return [b, os, model].filter(Boolean).join(' · ');
}

async function permission(name) {
  try { return (await navigator.permissions.query({ name })).state; } catch { return 'unknown'; }
}

/** Snapshot of everything useful for diagnosing a problem. Never includes the passcode or photo data. */
export async function snapshot({ state, config, pendingOps }) {
  const pend = await pendingOps().catch(() => []);
  const est = await navigator.storage?.estimate?.().catch(() => null);
  const keys = await caches.keys().catch(() => []);
  const modelFiles = async name => (keys.includes('birddex-birdnet-v1') ? (await (await caches.open('birddex-birdnet-v1')).keys()).filter(r => r.url.includes(name)).length : 0);
  let gl = 'none';
  try { const c = document.createElement('canvas'); gl = c.getContext('webgl2') ? 'webgl2' : c.getContext('webgl') ? 'webgl' : 'none'; } catch { /* ignore */ }
  return {
    version: VERSION,
    browser: browserName(),
    userAgent: navigator.userAgent,
    installedApp: matchMedia('(display-mode: standalone)').matches,
    online: navigator.onLine,
    secure: window.isSecureContext,
    screen: `${innerWidth}x${innerHeight}@${devicePixelRatio}`,
    microphone: await permission('microphone'),
    camera: await permission('camera'),
    hasMediaDevices: !!navigator.mediaDevices?.getUserMedia,
    graphics: gl,
    serviceWorker: !!navigator.serviceWorker?.controller,
    storageMB: est ? { used: Math.round(est.usage / 1e6), quota: Math.round(est.quota / 1e6) } : null,
    persisted: await navigator.storage?.persisted?.().catch(() => null),
    soundIdFiles: await modelFiles('/birdnet/'),
    birdFinderFiles: await modelFiles('/finder/'),
    backend: config.api ? 'connected' : 'not set',
    sync: state.sync, syncError: state.syncError || '', lastSync: state.lastSync,
    waitingToUpload: pend.map(o => ({ action: o.action, species: o.payload?.species || o.payload?.record?.species || '', tries: o.tries || 0 })),
    counts: { sightings: state.Sightings.length, photos: state.Photos.length, photosOnPhoneOnly: state.Photos.filter(p => p.localData).length },
    log: recent()
  };
}

/** One-line summary for the Sheet's "summary" column. */
export function summarize(s) {
  const errs = s.log.filter(l => l.kind === 'error' || l.kind === 'warn' || /fail|couldn|bad/i.test(l.msg)).length;
  return [`mic=${s.microphone}`, `camera=${s.camera}`, `gfx=${s.graphics}`, s.installedApp ? 'installed' : 'browser tab', s.online ? 'online' : 'OFFLINE',
    `sync=${s.sync}${s.syncError ? ' (' + s.syncError + ')' : ''}`, `waiting=${s.waitingToUpload.length}`,
    `soundId=${s.soundIdFiles ? 'saved' : 'not saved'}`, `finder=${s.birdFinderFiles ? 'saved' : 'not saved'}`, `${errs} problem log entries`].join(' · ');
}
