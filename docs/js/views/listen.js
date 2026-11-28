// Sound ID: listens through the microphone and runs BirdNET (in a worker, on the phone) every 1.5 s,
// showing only Gwinnett species. Tap "Log" on a match to record it.
import { esc, icon, toast, $, inAppBrowser } from '../util.js';
import { state, nowFreq, speciesStat, save, newId } from '../store.js';
import { note } from '../diag.js';
import { openReport } from './report.js';
import { RARITY_XP, localStamp } from '../util.js';
import { hydrateImages } from '../media.js';
import { thumb } from './common.js';
import { openLog } from './log.js';

const SR = 48000, WIN = 144000;
const S = {
  worker: null, ready: false, progress: 0, error: '',
  listening: false, heardLogged: new Set(), loadStart: 0, ctx: null, stream: null, node: null, analyser: null,
  ring: new Float32Array(SR * 6), filled: 0, busy: false, timer: null, raf: null,
  dets: new Map(), threshold: Number(localStorage.getItem('bd.sidth')) || 0.35, root: null,
  saved: null, micProblem: ''
};

const MODEL_CACHE = 'birddex-birdnet-v1';
async function modelSaved() {
  try {
    if (!('caches' in window)) return false;
    const c = await caches.open(MODEL_CACHE);
    return !!(await c.match(new URL('birdnet/model/group1-shard13of13.bin', location.href).pathname));
  } catch { return false; }
}

function ensureWorker() {
  if (S.worker) return;
  S.loadStart = performance.now();
  S.worker = new Worker('birdnet/birdnet-worker.js');
  S.worker.onmessage = ({ data }) => {
    if (data.message === 'progress') { S.progress = data.progress; drawStatus(); }
    if (data.message === 'ready') {
      S.ready = true; S.progress = 100;
      note('soundid', `Sound ID ready (${data.backend || 'backend ?'}, ${Math.round(performance.now() - (S.loadStart || 0))} ms)`);
      modelSaved().then(v => { S.saved = v; drawStatus(); });
      navigator.storage?.persist?.().catch(() => {}); // ask Android not to clear the saved model
      drawStatus();
    }
    if (data.message === 'error') { S.error = data.error; note('soundid', 'Sound ID failed: ' + data.error); drawStatus(); }
    if (data.message === 'results') { S.busy = false; onResults(data.results); }
  };
}

function onResults(results) {
  const now = Date.now();
  for (const r of results) {
    if (r.confidence < S.threshold) continue;
    const d = S.dets.get(r.name) || { name: r.name, best: 0, last: 0, hits: 0 };
    d.best = Math.max(d.best, r.confidence); d.last = now; d.hits++;
    S.dets.set(r.name, d);
    if (d.hits === 1 && navigator.vibrate) navigator.vibrate(30);
  }
  drawDets();
}

async function start() {
  if (S.listening) return;
  S.micProblem = '';
  // Ask for the microphone right away, while this still counts as Chris's tap.
  if (!navigator.mediaDevices?.getUserMedia) { S.micProblem = inAppBrowser() ? 'inapp' : 'unsupported'; drawStatus(); return; }
  try {
    S.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
  } catch (e) {
    S.micProblem = inAppBrowser() ? 'inapp' : e.name === 'NotFoundError' ? 'nomic' : 'blocked';
    note('mic', `Microphone refused: ${e.name} ${e.message}`);
    drawStatus();
    return;
  }
  ensureWorker(); // loads the model from the phone (or downloads it the first time) while we start listening
  S.ctx = new AudioContext({ sampleRate: SR });
  S.ctx.resume().catch(() => {});
  await S.ctx.audioWorklet.addModule('birdnet/audio-processor.js');
  const src = S.ctx.createMediaStreamSource(S.stream);
  S.node = new AudioWorkletNode(S.ctx, 'audio-processor');
  S.node.port.onmessage = ({ data }) => {
    const n = data.length;
    S.ring.copyWithin(0, n); S.ring.set(data, S.ring.length - n);
    S.filled = Math.min(S.ring.length, S.filled + n);
  };
  S.analyser = S.ctx.createAnalyser(); S.analyser.fftSize = 1024; S.analyser.smoothingTimeConstant = 0;
  src.connect(S.node); src.connect(S.analyser);
  S.listening = true; S.filled = 0;
  S.timer = setInterval(() => {
    if (!S.ready || S.busy || S.filled < WIN) return;
    S.busy = true;
    const pcm = S.ring.slice(S.ring.length - WIN);
    S.worker.postMessage({ message: 'predict', pcm, minConf: 0.15 }, [pcm.buffer]);
  }, 1500);
  drawSpectro();
  drawStatus();
}

export function stop() {
  S.listening = false;
  clearInterval(S.timer); cancelAnimationFrame(S.raf);
  S.stream?.getTracks().forEach(t => t.stop());
  S.ctx?.close().catch(() => {});
  S.ctx = S.stream = S.node = S.analyser = null;
  drawStatus();
}

function drawSpectro() {
  const cv = S.root && $('#spectro', S.root);
  if (!cv || !S.analyser) return;
  const g = cv.getContext('2d');
  const bins = new Uint8Array(S.analyser.frequencyBinCount);
  const step = () => {
    if (!S.listening || !cv.isConnected) return;
    S.analyser.getByteFrequencyData(bins);
    const w = cv.width, h = cv.height;
    g.drawImage(cv, -2, 0);
    const top = Math.floor(bins.length * 0.55); // up to ~13 kHz, where bird song lives
    for (let y = 0; y < h; y++) {
      const v = bins[Math.floor((1 - y / h) * top)] / 255;
      g.fillStyle = `hsl(${12 + v * 30}, 100%, ${3 + v * 58}%)`;
      g.fillRect(w - 2, y, 2, 1);
    }
    S.raf = requestAnimationFrame(step);
  };
  step();
}

const HELP = {
  inapp: `<b>Birddex is open inside another app's browser</b> (like Facebook, Messenger or a text app). Those browsers block the microphone and forget downloads.<ol><li>Tap <b>⋮</b> (or the share icon) → <b>Open in Chrome</b>.</li><li>In Chrome, tap <b>⋮ → Add to Home screen</b> and use Birddex from that icon from now on.</li></ol>`,
  blocked: (navigator.brave ? `<b>Brave is blocking the microphone for Birddex.</b> It won't ask again until it's allowed:<ol><li>Tap the <b>icon left of the web address</b> → <b>Site settings</b> (or <b>Permissions</b>) → <b>Microphone</b> → <b>Allow</b>.</li><li>If that's not there: Brave <b>⋮ → Settings → Site settings → Microphone</b>. Make sure it's set to <b>Ask first</b>, then open the <b>Blocked</b> list, tap <b>artificialfear.github.io</b> and choose <b>Allow</b>.</li><li>Check <b>Android Settings → Apps → Brave → Permissions → Microphone → Allow</b>. If that's set to “Don't allow”, Brave can't ask at all.</li><li>Close the Birddex tab completely, reopen it, and tap the mic again.</li></ol>Still stuck? Open the same link in <b>Chrome</b>, which is already on every Android phone.`
    : `<b>The microphone is blocked for Birddex.</b> Chrome won't ask again until it's allowed:<ol><li>In Chrome, tap the <b>settings icon left of the web address</b> → <b>Permissions</b> → <b>Microphone</b> → <b>Allow</b>. (Using the home-screen app? Open Chrome → <b>⋮ → Settings → Site settings → Microphone</b>, find <b>artificialfear.github.io</b>, set it to <b>Allow</b>.)</li><li>Also check <b>Android Settings → Apps → Chrome → Permissions → Microphone → Allow</b>.</li><li>Come back and tap the mic again.</li></ol>`),
  nomic: `<b>No microphone was found.</b> Check that nothing else (a call or recorder app) is using it, then try again.`,
  unsupported: `<b>This browser can't use the microphone.</b> Open Birddex in Chrome.`
};
function statusHtml() {
  const rep = '<div style="margin-top:8px"><button class="btn small" data-report>Still stuck? Report a problem</button></div>';
  if (S.micProblem) return `<div class="banner warn" style="text-align:left">${icon.info}<div>${HELP[S.micProblem]}${rep}</div></div>`;
  if (S.error) return `<div class="banner warn">${icon.info}<div>Sound ID couldn’t start: ${esc(S.error)}. It needs a recent Chrome with WebGL.${rep}</div></div>`;
  const loading = S.worker && !S.ready;
  const loadLine = loading ? `<div class="small muted">${S.saved ? 'Loading Sound ID from this phone…' : 'Downloading the bird-sound model (one time only)…'} ${S.progress}%</div><div class="bar" style="margin-top:6px"><i style="width:${S.progress}%"></i></div>` : '';
  if (S.listening) return `<div class="small" style="color:var(--danger);font-weight:700">Listening… point the phone toward the bird</div>${loadLine}`;
  if (loading) return loadLine;
  if (S.saved) return '<div class="small muted">✓ Sound ID is saved on this phone, no download needed. Tap the mic to listen.</div>';
  if (S.saved === false) return '<div class="small muted">The first time you tap the mic, Birddex downloads a 52 MB sound model (Wi-Fi recommended). It’s saved on the phone after that, works offline, and nothing you record leaves the phone.</div>';
  return '<div class="small muted">Tap the mic to listen.</div>';
}
function drawStatus() {
  if (!S.root || !S.root.isConnected) return;
  $('#sidStatus', S.root).innerHTML = statusHtml();
  const b = $('#micBtn', S.root);
  b.classList.toggle('on', S.listening);
  b.textContent = S.listening ? '■' : '🎙️';
}
function ago(t) { const s = Math.round((Date.now() - t) / 1000); return s < 60 ? `${s}s ago` : `${Math.round(s / 60)}m ago`; }
function drawDets() {
  if (!S.root || !S.root.isConnected) return;
  const list = [...S.dets.values()].sort((a, b) => b.last - a.last || b.best - a.best);
  $('#dets', S.root).innerHTML = list.length ? `<div class="list">${list.map(d => {
    const sp = state.byName.get(d.name);
    const g = speciesStat(d.name);
    const unusual = sp && nowFreq(sp).f < 0.005;
    return `<div class="item det">${thumb(d.name)}<div class="body"><b>${esc(d.name)}</b>
      <div class="small muted"><span class="gem r-${sp?.rarity}"></span> ${sp?.rarity || ''} · ${ago(d.last)}${g.seen ? '' : ' · <b style="display:inline;color:var(--accent)">new!</b>'}${unusual ? ' · <span class="out-season">unusual this time of year — double-check</span>' : ''}</div>
      <div class="conf"><i style="width:${Math.round(d.best * 100)}%"></i></div></div>
      <div class="end"><div class="row" style="gap:6px">${S.heardLogged.has(d.name) ? '<span class="btn small" aria-disabled="true">✓ Heard</span>' : `<button class="btn small primary" data-heard="${esc(d.name)}" data-conf="${Math.round(d.best * 100)}">🔊 Heard</button>`}<button class="btn small" data-log="${esc(d.name)}">Saw it</button></div><div class="tiny">${Math.round(d.best * 100)}%</div></div></div>`;
  }).join('')}</div>` : `<div class="empty small">${S.listening ? 'Nothing recognized yet. Songs work better than single chips.' : 'Birds you hear will appear here.'}</div>`;
  hydrateImages($('#dets', S.root));
}

export function render() {
  return `
  <div class="card listen-stage">
    <button class="mic-btn ${S.listening ? 'on' : ''}" id="micBtn" aria-label="Start or stop listening">${S.listening ? '■' : '🎙️'}</button>
    <canvas class="spectro" id="spectro" width="600" height="120"></canvas>
    <div id="sidStatus">${statusHtml()}</div>
    <label class="field" style="margin-top:12px;text-align:left"><span>Sensitivity — show matches above <b id="thv">${Math.round(S.threshold * 100)}%</b></span>
      <input type="range" id="th" min="0.15" max="0.8" step="0.05" value="${S.threshold}" style="width:100%"></label>
  </div>
  <div class="section-title">Heard <button class="btn ghost small" id="clearDets">Clear</button></div>
  <div id="dets"></div>
  <p class="tiny muted" style="margin-top:14px">Matches are suggestions — confirm with your eyes (or Merlin) before logging. Sound ID uses the BirdNET model by the Cornell Lab of Ornithology and Chemnitz University of Technology (CC BY-SA 4.0), limited to Gwinnett’s ${state.species.length} species.</p>`;
}

export function mount(root) {
  S.root = root;
  if (S.saved === null) modelSaved().then(v => { S.saved = v; drawStatus(); });
  if (inAppBrowser()) { S.micProblem = 'inapp'; }
  navigator.permissions?.query({ name: 'microphone' }).then(p => {
    if (p.state === 'denied') { S.micProblem = 'blocked'; drawStatus(); }
    p.onchange = () => { if (p.state !== 'denied' && S.micProblem === 'blocked') { S.micProblem = ''; drawStatus(); } };
  }).catch(() => {});
  setTimeout(drawStatus);
  drawDets();
  if (S.listening) drawSpectro();
  $('#micBtn', root).addEventListener('click', () => (S.listening ? stop() : start()));
  $('#th', root).addEventListener('input', e => { S.threshold = Number(e.target.value); localStorage.setItem('bd.sidth', S.threshold); $('#thv', root).textContent = Math.round(S.threshold * 100) + '%'; });
  $('#clearDets', root).addEventListener('click', () => { S.dets.clear(); drawDets(); });
  root.addEventListener('click', e => {
    if (e.target.closest('[data-report]')) return openReport(`Sound ID: ${S.micProblem || S.error || ''}`);
    const h = e.target.closest('[data-heard]');
    if (h) return logHeard(h.dataset.heard, h.dataset.conf);
    const b = e.target.closest('[data-log]');
    if (b) openLog({ species: b.dataset.log, notes: 'Heard and seen — identified with Sound ID' });
  });
}
export function unmount() { stop(); }

/** One tap: log the bird as heard right now. */
async function logHeard(name, conf) {
  const sp = state.byName.get(name);
  if (!sp) return;
  const before = speciesStat(name);
  await save('Sightings', { id: newId(), ts: localStamp(), species: name, count: 1, feederId: '', notes: `Identified with Sound ID (${conf}% match)`, tempF: '', weather: '', createdAt: new Date().toISOString(), sex: '', heard: '1' });
  S.heardLogged.add(name);
  drawDets();
  const xp = 1 + (before.seen ? 0 : Math.round(RARITY_XP[sp.rarity] / 2));
  toast(before.seen ? `Logged ${name} as heard · +${xp} XP` : `New species, heard! ${name} 🔊 · +${xp} XP`, 3200);
}
