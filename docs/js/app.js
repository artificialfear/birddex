// Birddex — app shell, router and setup-link handling.
import { $, esc, icon, closeAllOverlays } from './util.js';
import { state, init, onChange, config, setConfig, ownerName, sync } from './store.js';
import { applyTheme } from './theme.js';
import { stopAudio } from './media.js';
import { openLog } from './views/log.js';
import * as dex from './views/dex.js';
import * as bird from './views/bird.js';
import * as journal from './views/journal.js';
import * as awards from './views/awards.js';
import * as nearby from './views/nearby.js';
import * as settings from './views/settings.js';
import * as listen from './views/listen.js';
import './botd.js';
import './diag.js';

window.__bdBooted = true; // the module graph loaded; see the safety net in index.html
sessionStorage.removeItem('bd.bootRetry');

const routes = [
  [/^#\/dex$/, dex, 'dex'],
  [/^#\/bird\/(?<id>\d+)$/, bird, 'dex'],
  [/^#\/journal$/, journal, 'journal'],
  [/^#\/awards$/, awards, 'awards'],
  [/^#\/nearby$/, nearby, 'nearby'],
  [/^#\/settings$/, settings, ''],
  [/^#\/listen$/, listen, 'dex']
];

// One-tap setup link: ...?api=<exec url>&code=<passcode>
(function readSetupLink() {
  const p = new URLSearchParams(location.search);
  if (p.get('api')) setConfig('api', p.get('api'));
  if (p.get('code')) setConfig('pass', p.get('code'));
  if (p.has('api') || p.has('code')) history.replaceState(null, '', location.pathname + (location.hash || '#/dex'));
})();

applyTheme();

function shell() {
  document.body.innerHTML = `
  <header class="topbar">
    <h1 class="brand"><a href="#/dex" aria-label="BirdDex home"><img src="icons/logo.svg" alt="BirdDex" width="132" height="40"></a><small id="title"></small></h1>
    <span class="sync-dot" id="syncDot" title=""></span>
    <a class="icon-btn" href="#/listen" aria-label="Sound ID" style="font-size:20px;text-decoration:none">🎙️</a>
    <a class="icon-btn" href="#/settings" aria-label="Settings">${icon.gear}</a>
  </header>
  <main id="view"></main>
  <nav class="nav">
    <a href="#/dex" data-nav="dex">${icon.dex}<span>Dex</span></a>
    <a href="#/nearby" data-nav="nearby">${icon.nearby}<span>Nearby</span></a>
    <a href="#/log" class="fab-wrap" aria-label="Log a sighting" id="fab"><span class="fab">${icon.plus}</span></a>
    <a href="#/journal" data-nav="journal">${icon.journal}<span>Journal</span></a>
    <a href="#/awards" data-nav="awards">${icon.trophy}<span>Awards</span></a>
  </nav>`;
  $('#fab').addEventListener('click', e => { e.preventDefault(); openLog(); });
}

let current = null;
let lastHash = '';
function render(force = false) {
  const hash = location.hash || '#/dex';
  if (hash === '#/log') { history.replaceState(null, '', '#/dex'); openLog(); return render(); }
  const match = routes.map(([re, mod, nav]) => [re.exec(hash), mod, nav]).find(([m]) => m);
  if (!match) { location.hash = '#/dex'; return; }
  const [m, mod, nav] = match;
  const view = $('#view');
  const keepScroll = !force ? 0 : window.scrollY;
  if (hash !== lastHash) { stopAudio(); if (current && current !== mod && current.unmount) current.unmount(); }
  const fresh = document.createElement('div');
  fresh.innerHTML = mod.render(m.groups || {});
  view.replaceChildren(fresh);
  mod.mount && mod.mount(fresh, () => render(true), m.groups || {});
  document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('active', a.dataset.nav === nav));
  $('#title').textContent = `${ownerName()}’s · ${hash.startsWith('#/listen') ? 'Sound ID' : hash.startsWith('#/bird') ? 'Species' : { dex: 'Gwinnett County, GA', nearby: 'Nearby reports', journal: 'Journal', awards: 'Awards' }[nav] || 'Settings'}`;
  if (hash !== lastHash) window.scrollTo(0, 0); else if (force) window.scrollTo(0, keepScroll);
  lastHash = hash;
  current = mod;
}

function drawSync() {
  const dot = $('#syncDot');
  if (!dot) return;
  const s = state.sync;
  dot.className = 'sync-dot ' + ({ syncing: 'pending', offline: 'offline', error: 'error', local: 'offline' }[s] || (state.pending ? 'pending' : ''));
  dot.title = s === 'local' ? 'Not connected to the backend yet' : s === 'error' ? 'Sync problem: ' + (state.syncError || '') : state.pending ? `${state.pending} change(s) waiting to upload` : 'Synced';
}

shell();
window.addEventListener('hashchange', () => { closeAllOverlays(); render(); });
let rerenderTimer;
onChange(() => {
  drawSync();
  // Re-render the current screen when data changes, unless the user is typing in it.
  clearTimeout(rerenderTimer);
  rerenderTimer = setTimeout(() => {
    const a = document.activeElement;
    if (a && $('#view').contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) return;
    if (current === settings || current === listen) return;
    render(true);
  }, 60);
});
init().then(() => render());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && config.api) sync(); });

if ('serviceWorker' in navigator && window.isSecureContext) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
  // When a new version takes over, reload once so every module is the new one.
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded) { reloaded = true; location.reload(); } });
}
