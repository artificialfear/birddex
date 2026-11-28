import { esc, icon, toast, $ } from '../util.js';
import { state, config, setConfig, sync, api, setSetting, ownerName, home, DEFAULT_HOME, resetLocal, pendingOps, loadTaxonomy } from '../store.js';
import { applyTheme } from '../theme.js';

export function render() {
  const h = home();
  return `
  <div class="card stack">
    <h2>Profile</h2>
    <label class="field"><span>Birder’s name</span><input class="input" id="owner" value="${esc(ownerName())}"></label>
    <label class="field"><span>Home location (for weather & nearby reports)</span>
      <div class="row"><input class="input grow" id="homeLabel" value="${esc(h.label || '')}"><button class="btn" id="useLoc">${icon.nearby} Use here</button></div>
      <div class="tiny muted" style="margin-top:4px" id="homeCoords">${h.lat.toFixed(4)}, ${h.lng.toFixed(4)}</div></label>
    <button class="btn primary" id="saveProfile">Save profile</button>
  </div>

  <div class="card stack">
    <h2>Appearance</h2>
    <div class="seg" id="themeSeg">${['auto', 'light', 'dark'].map(t => `<button data-theme-set="${t}" class="${config.theme === t ? 'on' : ''}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div>
  </div>

  <div class="card stack">
    <h2>Sync connection</h2>
    <p class="small muted" style="margin:0">Connects this device to the Birddex Google Sheet so sightings and photos sync everywhere. Stored on this device only.</p>
    <label class="field"><span>Backend URL</span><input class="input" id="apiUrl" value="${esc(config.api)}" placeholder="https://script.google.com/macros/s/.../exec" autocomplete="off"></label>
    <label class="field"><span>Passcode</span><input class="input" id="pass" type="password" value="${esc(config.pass)}" autocomplete="off"></label>
    <div class="row"><button class="btn primary grow" id="saveConn">Save & test</button><button class="btn grow" id="syncNow">Sync now</button></div>
    <div class="small" id="connStatus">${statusLine()}</div>
  </div>

  <div class="card stack">
    <h2>Data</h2>
    <button class="btn" id="export">Download a backup (JSON)</button>
    <button class="btn danger" id="reset">Clear this device’s cache</button>
    <p class="tiny muted" style="margin:0">Clearing only removes the copy on this device. Synced data stays in the Google Sheet and comes back on the next sync. Anything not yet uploaded would be lost.</p>
  </div>

  <div class="card small muted">
    <h2 style="color:var(--text)">Credits</h2>
    Frequency data and nearby reports: <a href="https://ebird.org" target="_blank" rel="noopener">eBird</a> (Cornell Lab of Ornithology).
    Recordings: <a href="https://xeno-canto.org" target="_blank" rel="noopener">xeno-canto</a> — each credited to its recordist under its Creative Commons license.
    Reference images: <a href="https://www.wikipedia.org" target="_blank" rel="noopener">Wikipedia / Wikimedia Commons</a>.
    Weather: <a href="https://open-meteo.com" target="_blank" rel="noopener">Open-Meteo</a>.
    Sound ID: <a href="https://birdnet.cornell.edu" target="_blank" rel="noopener">BirdNET</a> model (CC BY-SA 4.0) via TensorFlow.js.
    <div style="margin-top:8px">Built for ${esc(ownerName())} by Mat. v1.2.0</div>
  </div>`;
}

function statusLine() {
  if (!config.api) return '<span class="muted">Not connected — everything is saved on this device for now and will upload once connected.</span>';
  const map = { idle: 'Synced', syncing: 'Syncing…', offline: 'Offline — changes will upload when back online', error: 'Problem: ' + esc(state.syncError || ''), local: 'Local only' };
  return `<b>${map[state.sync] || state.sync}</b>${state.pending ? ` · ${state.pending} change${state.pending > 1 ? 's' : ''} waiting` : ''}${state.lastSync ? `<div class="tiny muted">Last synced ${new Date(state.lastSync).toLocaleString()}</div>` : ''}`;
}

export function mount(root) {
  let coords = null;
  $('#useLoc', root).addEventListener('click', () => {
    if (!navigator.geolocation) return toast('Location not available');
    navigator.geolocation.getCurrentPosition(p => {
      coords = { lat: +p.coords.latitude.toFixed(4), lng: +p.coords.longitude.toFixed(4) };
      $('#homeCoords', root).textContent = `${coords.lat}, ${coords.lng} (unsaved)`;
    }, () => toast('Couldn’t get your location'), { enableHighAccuracy: true, timeout: 10000 });
  });
  $('#saveProfile', root).addEventListener('click', async () => {
    const name = $('#owner', root).value.trim() || 'Chris';
    const h = home();
    await setSetting('ownerName', name);
    await setSetting('home', { lat: coords?.lat ?? h.lat, lng: coords?.lng ?? h.lng, label: $('#homeLabel', root).value.trim() || DEFAULT_HOME.label });
    toast('Profile saved');
  });
  root.querySelectorAll('[data-theme-set]').forEach(b => b.addEventListener('click', () => {
    setConfig('theme', b.dataset.themeSet);
    applyTheme();
    root.querySelectorAll('[data-theme-set]').forEach(x => x.classList.toggle('on', x === b));
  }));
  $('#saveConn', root).addEventListener('click', async () => {
    setConfig('api', $('#apiUrl', root).value.trim());
    setConfig('pass', $('#pass', root).value.trim());
    $('#connStatus', root).innerHTML = 'Testing…';
    try {
      await api('ping');
      $('#connStatus', root).innerHTML = '<b style="color:var(--accent)">Connected ✓</b>';
      await sync();
      loadTaxonomy();
    } catch (e) {
      $('#connStatus', root).innerHTML = `<b style="color:var(--danger)">${esc(e.message)}</b>`;
    }
  });
  $('#syncNow', root).addEventListener('click', async () => { await sync(); $('#connStatus', root).innerHTML = statusLine(); });
  $('#export', root).addEventListener('click', async () => {
    const data = { exportedAt: new Date().toISOString(), Sightings: state.Sightings, Photos: state.Photos.map(({ localData, ...p }) => p), Feeders: state.Feeders, FeederLog: state.FeederLog, Settings: state.Settings, pending: (await pendingOps()).length };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = `birddex-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  });
  $('#reset', root).addEventListener('click', async () => {
    const n = (await pendingOps()).length;
    if (!confirm(n ? `${n} change(s) haven’t uploaded yet and will be lost. Clear anyway?` : 'Clear the cached copy on this device?')) return;
    await resetLocal();
    location.reload();
  });
}
