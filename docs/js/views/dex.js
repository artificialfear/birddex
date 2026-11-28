import { esc, icon, RARITIES, $ } from '../util.js';
import { state, scopeList, speciesStat, nowFreq, xpSummary, levelFor, ownerName } from '../store.js';
import { hydrateImages } from '../media.js';
import { dexCard, rarityPill, birdImg } from './common.js';
import { birdOfDay, BOTD_XP } from '../botd.js';
import { localStamp, inAppBrowser } from '../util.js';

const ui = {
  scope: localStorage.getItem('bd.scope') || 'Backyard',
  filter: 'all',
  rarity: '',
  sort: 'num',
  q: ''
};

const FILTERS = [['all', 'All'], ['unseen', 'Not seen'], ['seen', 'Seen'], ['heard', '🔊 Heard only'], ['needsex', 'Need ♂/♀'], ['nophoto', 'Need photo'], ['photo', 'Photographed'], ['now', 'Likely now']];
const SORTS = [['num', 'Dex #'], ['rarity', 'Rarity'], ['now', 'Likely now'], ['az', 'A–Z']];

export function render() {
  const list = scopeList(ui.scope);
  const seen = list.filter(s => speciesStat(s.name).seen).length;
  const complete = list.filter(s => speciesStat(s.name).complete).length;
  const heardOnly = list.filter(s => speciesStat(s.name).heardOnly).length;
  const needSex = seen - complete - heardOnly;
  const today = localStamp().slice(0, 10);
  const bd = birdOfDay(today);
  const bdFound = state.Sightings.some(x => x.species === bd.name && x.ts.startsWith(today));
  const photo = list.filter(s => speciesStat(s.name).photographed).length;
  const pct = n => (list.length ? (n / list.length) * 100 : 0).toFixed(1);
  const { xp } = xpSummary();
  const lv = levelFor(xp);
  const counts = ['Backyard', 'Local', 'County'].map(s => [s, scopeList(s).length]);

  return `
  ${inAppBrowser() ? `<div class="banner warn">${icon.info}<div><b>Open Birddex in Chrome.</b> You’re inside another app’s browser, which blocks the microphone and may forget downloads. Tap <b>⋮ → Open in Chrome</b>, then <b>⋮ → Add to Home screen</b>.</div></div>` : ''}
  <a class="botd r-${bd.rarity}" href="#/bird/${bd.n}">
    <div class="botd-img">${birdImg(bd.name)}</div>
    <div class="botd-body">
      <div class="botd-k">BIRD OF THE DAY · ${new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</div>
      <div class="botd-name">${esc(bd.name)}</div>
      <div class="row" style="gap:6px;margin-top:4px">${rarityPill(bd.rarity)}${bdFound ? '<span class="pill" style="background:var(--accent-2);color:var(--accent)">Found today ✓</span>' : `<span class="pill">Log it today: +${BOTD_XP} XP</span>`}</div>
    </div>
  </a>
  <a class="btn block listen-cta" href="#/listen">🎙️ Listen for birds <span class="muted small">Sound ID</span></a>
  <div class="seg" id="scopeSeg">${counts.map(([s, n]) => `<button data-scope="${s}" class="${ui.scope === s ? 'on' : ''}">${s} <span class="muted small">${n}</span></button>`).join('')}</div>

  <div class="card progress-card" style="margin-top:12px">
    <div>
      <div class="muted small" style="font-weight:600">${esc(ownerName())}’s ${ui.scope} Dex</div>
      <div class="big">${complete}<small> / ${list.length} complete</small></div>
    </div>
    <a class="pill" href="#/awards" style="text-decoration:none">Lv ${lv.level} · ${xp.toLocaleString()} XP</a>
    <div style="grid-column:1/-1;margin-top:10px">
      <div class="bar stacked"><i class="seen" style="width:${pct(seen)}%"></i><i class="complete" style="width:${pct(complete)}%"></i><i class="photo" style="width:${pct(photo)}%"></i></div>
      <div class="legend">
        <span><span class="sw" style="background:var(--accent)"></span><b>${complete}</b> complete</span>
        <span><span class="sw" style="background:color-mix(in srgb,var(--accent) 35%,transparent)"></span><b>${seen}</b> found${heardOnly ? ` · ${heardOnly} 🔊 heard only` : ''}${needSex ? ` · ${needSex} need ♂/♀` : ''}</span>
        <span><span class="sw" style="background:var(--legendary)"></span><b>${photo}</b> photographed (${pct(photo)}%)</span>
      </div>
    </div>
  </div>

  <div class="search"><span>${icon.search}</span><input class="input" id="dexSearch" type="search" placeholder="Search ${list.length} birds or #number" value="${esc(ui.q)}" autocomplete="off"></div>
  <div class="chips" id="filterChips" style="margin-top:10px">${FILTERS.map(([k, l]) => `<button class="chip ${ui.filter === k ? 'on' : ''}" data-filter="${k}">${l}</button>`).join('')}</div>
  <div class="chips" id="rarityChips">
    ${RARITIES.map(r => {
      const tot = list.filter(s => s.rarity === r).length;
      const got = list.filter(s => s.rarity === r && speciesStat(s.name).seen).length;
      return tot ? `<button class="chip r-${r} ${ui.rarity === r ? 'on' : ''}" data-rarity="${r}"><span class="gem"></span>${r} <span class="muted">${got}/${tot}</span></button>` : '';
    }).join('')}
    <span style="flex:1"></span>
    <select class="chip" id="sortSel" aria-label="Sort">${SORTS.map(([k, l]) => `<option value="${k}" ${ui.sort === k ? 'selected' : ''}>Sort: ${l}</option>`).join('')}</select>
  </div>
  <div id="dexGrid" class="dex-grid" style="margin-top:6px"></div>`;
}

function filtered() {
  let list = scopeList(ui.scope);
  const q = ui.q.trim().toLowerCase().replace(/^#/, '');
  if (q) list = list.filter(s => s.name.toLowerCase().includes(q) || String(s.n) === q.replace(/^0+/, ''));
  if (ui.rarity) list = list.filter(s => s.rarity === ui.rarity);
  const st = s => speciesStat(s.name);
  if (ui.filter === 'seen') list = list.filter(s => st(s).seen);
  if (ui.filter === 'unseen') list = list.filter(s => !st(s).seen);
  if (ui.filter === 'photo') list = list.filter(s => st(s).photographed);
  if (ui.filter === 'nophoto') list = list.filter(s => st(s).seen && !st(s).photographed);
  if (ui.filter === 'needsex') list = list.filter(s => st(s).sawIt && !st(s).complete);
  if (ui.filter === 'heard') list = list.filter(s => st(s).heardOnly);
  if (ui.filter === 'now') list = list.filter(s => nowFreq(s).f >= 0.05);
  const r = s => RARITIES.indexOf(s.rarity);
  if (ui.sort === 'rarity') list = [...list].sort((a, b) => r(b) - r(a) || a.n - b.n);
  if (ui.sort === 'az') list = [...list].sort((a, b) => a.name.localeCompare(b.name));
  if (ui.sort === 'now' || ui.filter === 'now') list = [...list].sort((a, b) => nowFreq(b).f - nowFreq(a).f);
  return list;
}

function drawGrid(root) {
  const grid = $('#dexGrid', root);
  const list = filtered();
  grid.innerHTML = list.length
    ? list.map(s => dexCard(s, { showLikely: true })).join('')
    : `<div class="empty" style="grid-column:1/-1">${icon.bird}<div>No birds match.</div></div>`;
  hydrateImages(grid);
}

export function mount(root, rerender) {
  const botd = root.querySelector('.botd'); if (botd) hydrateImages(botd); // first, so it isn't queued behind the grid
  drawGrid(root);
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-scope],[data-filter],[data-rarity]');
    if (!b) return;
    if (b.dataset.scope) { ui.scope = b.dataset.scope; localStorage.setItem('bd.scope', ui.scope); return rerender(); }
    if (b.dataset.filter) ui.filter = b.dataset.filter;
    if (b.dataset.rarity) ui.rarity = ui.rarity === b.dataset.rarity ? '' : b.dataset.rarity;
    root.querySelectorAll('[data-filter]').forEach(x => x.classList.toggle('on', x.dataset.filter === ui.filter));
    root.querySelectorAll('[data-rarity]').forEach(x => x.classList.toggle('on', x.dataset.rarity === ui.rarity));
    drawGrid(root);
  });
  $('#dexSearch', root).addEventListener('input', e => { ui.q = e.target.value; drawGrid(root); });
  $('#sortSel', root).addEventListener('change', e => { ui.sort = e.target.value; drawGrid(root); });
}
