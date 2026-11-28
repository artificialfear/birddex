// Sound ID: listens through the microphone and runs BirdNET (in a worker, on the phone) every 1.5 s,
// showing only Gwinnett species. Tap "Log" on a match to record it.
import { esc, icon, toast, $ } from '../util.js';
import { state, nowFreq, speciesStat } from '../store.js';
import { hydrateImages } from '../media.js';
import { thumb } from './common.js';
import { openLog } from './log.js';

const SR = 48000, WIN = 144000;
const S = {
  worker: null, ready: false, progress: 0, error: '',
  listening: false, ctx: null, stream: null, node: null, analyser: null,
  ring: new Float32Array(SR * 6), filled: 0, busy: false, timer: null, raf: null,
  dets: new Map(), threshold: Number(localStorage.getItem('bd.sidth')) || 0.35, root: null
};

function ensureWorker() {
  if (S.worker) return;
  S.worker = new Worker('birdnet/birdnet-worker.js');
  S.worker.onmessage = ({ data }) => {
    if (data.message === 'progress') { S.progress = data.progress; drawStatus(); }
    if (data.message === 'ready') { S.ready = true; S.progress = 100; drawStatus(); if (S.wantStart) start(); }
    if (data.message === 'error') { S.error = data.error; drawStatus(); }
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
  if (!S.ready) { S.wantStart = true; ensureWorker(); drawStatus(); return; }
  S.wantStart = false;
  try {
    S.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
  } catch (e) { toast('Microphone permission is needed for Sound ID'); return; }
  S.ctx = new AudioContext({ sampleRate: SR });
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
    if (S.busy || S.filled < WIN) return;
    S.busy = true;
    const pcm = S.ring.slice(S.ring.length - WIN);
    S.worker.postMessage({ message: 'predict', pcm, minConf: 0.15 }, [pcm.buffer]);
  }, 1500);
  drawSpectro();
  drawStatus();
}

export function stop() {
  S.listening = false; S.wantStart = false;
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
      g.fillStyle = `hsl(${150 - v * 110}, 80%, ${8 + v * 55}%)`;
      g.fillRect(w - 2, y, 2, 1);
    }
    S.raf = requestAnimationFrame(step);
  };
  step();
}

function statusHtml() {
  if (S.error) return `<div class="banner warn">${icon.info}<div>Sound ID couldn’t start: ${esc(S.error)}. It needs a recent Chrome with WebGL.</div></div>`;
  if (S.worker && !S.ready) return `<div class="small muted">Loading the bird-sound model… ${S.progress}%</div><div class="bar" style="margin-top:6px"><i style="width:${S.progress}%"></i></div>`;
  if (!S.worker) return `<div class="small muted">First time: downloads a 52 MB sound model once (Wi-Fi recommended). After that it works offline and nothing you record leaves the phone.</div>`;
  return S.listening ? '<div class="small" style="color:var(--danger);font-weight:700">Listening… point the phone toward the bird</div>' : '<div class="small muted">Ready. Tap the mic to start listening.</div>';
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
      <div class="end"><button class="btn primary" data-log="${esc(d.name)}">Log</button><div class="tiny">${Math.round(d.best * 100)}%</div></div></div>`;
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
  drawDets();
  if (S.listening) drawSpectro();
  $('#micBtn', root).addEventListener('click', () => (S.listening ? stop() : start()));
  $('#th', root).addEventListener('input', e => { S.threshold = Number(e.target.value); localStorage.setItem('bd.sidth', S.threshold); $('#thv', root).textContent = Math.round(S.threshold * 100) + '%'; });
  $('#clearDets', root).addEventListener('click', () => { S.dets.clear(); drawDets(); });
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-log]');
    if (b) openLog({ species: b.dataset.log, notes: 'Heard — identified with Sound ID' });
  });
}
export function unmount() { stop(); }
