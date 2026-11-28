import { esc, icon, dayKey, fmtDay, fmtTime, fmtDate, MONTHS, RARITIES, toast, $, localStamp, trackOverlay } from '../util.js';
import { state, save, remove, newId, speciesStat, stats, scopeList } from '../store.js';
import { hydrateImages, photoTag } from '../media.js';
import { thumb, pad3 } from './common.js';
import { openSightingEditor, openLog } from './log.js';

let tab = 'photos';
const pui = { scope: localStorage.getItem('bd.scope') || 'Backyard', rarity: '', sort: 'new', q: '' };
const PSORTS = [['new', 'Newest'], ['num', 'Dex #'], ['rarity', 'Rarity'], ['most', 'Most photos'], ['az', 'A–Z']];
let showDays = 14;
const FOODS = ['Black oil sunflower', 'Sunflower hearts', 'Safflower', 'Nyjer (thistle)', 'Mixed seed', 'Suet', 'Peanuts', 'Mealworms', 'Nectar', 'Fruit / jelly', 'Millet', 'Corn'];
const FEEDER_TYPES = ['Tube', 'Hopper', 'Platform / tray', 'Suet cage', 'Nyjer sock', 'Hummingbird', 'Window', 'Ground', 'Water / bird bath', 'Other'];

export function render() {
  return `
  <div class="seg" id="jtabs">${[['photos', 'Photos'], ['log', 'Sightings'], ['feeders', 'Feeders'], ['stats', 'Stats']].map(([k, l]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>
  <div id="jbody" style="margin-top:12px">${tab === 'photos' ? photosView() : tab === 'log' ? logView() : tab === 'feeders' ? feedersView() : statsView()}</div>`;
}

/* ---------------- Photos: his photographed birds, Dex-style ---------------- */
const newest = g => g.photos[0]?.takenAt || g.photos[0]?.createdAt || '';

function photosView() {
  const st = stats();
  const all = [...st].filter(([, g]) => g.photographed);
  if (!all.length) return `<div class="empty">${icon.camera}<div>No photos yet. Birds you photograph show up here with your own pictures.</div><button class="btn primary" style="margin-top:12px" data-act="logphoto">${icon.camera} Log a photo</button></div>`;
  const list = scopeList(pui.scope);
  const inScope = list.filter(sp => speciesStat(sp.name).photographed);
  const pct = list.length ? (inScope.length / list.length) * 100 : 0;
  const dimo = list.filter(sp => sp.dimorphic);
  const pairs = dimo.filter(sp => { const g = speciesStat(sp.name); return g.malePhoto && g.femalePhoto; }).length;
  const needPhoto = list.filter(sp => { const g = speciesStat(sp.name); return g.seen && !g.photographed; }).length;
  const totalPhotos = state.Photos.length;
  const latest = all.map(([n, g]) => [n, newest(g)]).sort((a, b) => b[1].localeCompare(a[1]))[0];
  const most = [...all].sort((a, b) => b[1].photos.length - a[1].photos.length)[0];
  const counts = ['Backyard', 'Local', 'County'].map(sc => [sc, scopeList(sc).filter(sp => speciesStat(sp.name).photographed).length, scopeList(sc).length]);
  return `
  <div class="seg" id="pscope">${counts.map(([sc, got, n]) => `<button data-pscope="${sc}" class="${pui.scope === sc ? 'on' : ''}">${sc} <span class="muted small">${got}/${n}</span></button>`).join('')}</div>
  <div class="card progress-card" style="margin-top:12px">
    <div><div class="muted small" style="font-weight:600">${pui.scope} photo collection</div>
      <div class="big">${inScope.length}<small> / ${list.length} photographed</small></div></div>
    <span class="pill">${pct.toFixed(1)}%</span>
    <div style="grid-column:1/-1;margin-top:10px">
      <div class="bar stacked"><i class="photo" style="width:${pct}%"></i></div>
      <div class="legend">
        <span><span class="sw" style="background:var(--accent)"></span><b>${pairs}</b> / ${dimo.length} ♂♀ photo pairs</span>
        ${needPhoto ? `<span><span class="sw" style="background:var(--surface-2)"></span><b>${needPhoto}</b> seen, still need a photo</span>` : ''}
      </div>
    </div>
  </div>
  <div class="stat-tiles two">
    <div class="t"><b>${totalPhotos}</b><span>Photos</span></div>
    <div class="t"><b>${all.length}</b><span>Species photographed</span></div>
    <div class="t"><b>${latest ? fmtDate(latest[1]) : '–'}</b><span>Newest${latest ? ' · ' + esc(latest[0]) : ''}</span></div>
    <div class="t"><b>${most[1].photos.length}</b><span>Most photos · ${esc(most[0])}</span></div>
  </div>
  <div class="search"><span>${icon.search}</span><input class="input" id="photoSearch" type="search" placeholder="Search photographed birds" value="${esc(pui.q)}" autocomplete="off"></div>
  <div class="chips" style="margin-top:10px">
    ${RARITIES.map(r => {
      const tot = list.filter(sp => sp.rarity === r).length;
      const got = inScope.filter(sp => sp.rarity === r).length;
      return tot ? `<button class="chip r-${r} ${pui.rarity === r ? 'on' : ''}" data-prarity="${r}"><span class="gem"></span>${r} <span class="muted">${got}/${tot}</span></button>` : '';
    }).join('')}
    <span style="flex:1"></span>
    <select class="chip" id="psort" aria-label="Sort">${PSORTS.map(([k, l]) => `<option value="${k}" ${pui.sort === k ? 'selected' : ''}>Sort: ${l}</option>`).join('')}</select>
  </div>
  <div id="photoGrid" class="dex-grid" style="margin-top:6px">${photoGrid(inScope)}</div>`;
}

function photoGrid(inScope) {
  let list = inScope;
  const q = pui.q.trim().toLowerCase().replace(/^#/, '');
  if (q) list = list.filter(sp => sp.name.toLowerCase().includes(q) || String(sp.n) === q.replace(/^0+/, ''));
  if (pui.rarity) list = list.filter(sp => sp.rarity === pui.rarity);
  const g = sp => speciesStat(sp.name), ri = sp => RARITIES.indexOf(sp.rarity);
  const sorts = {
    new: (a, b) => newest(g(b)).localeCompare(newest(g(a))),
    num: (a, b) => a.n - b.n,
    rarity: (a, b) => ri(b) - ri(a) || a.n - b.n,
    most: (a, b) => g(b).photos.length - g(a).photos.length || a.n - b.n,
    az: (a, b) => a.name.localeCompare(b.name)
  };
  list = [...list].sort(sorts[pui.sort] || sorts.new);
  if (!list.length) return `<div class="empty" style="grid-column:1/-1">${icon.camera}<div>${inScope.length ? 'No photographed birds match.' : `No ${pui.scope} birds photographed yet.`}</div></div>`;
  return list.map(sp => {
    const s = g(sp);
    return `<a class="dex-card photo-card r-${sp.rarity} seen ${sp.rarity === 'Legendary' ? 'legendary' : ''}" href="#/bird/${sp.n}">
      <div class="img">${photoTag(s.cover, 500, `alt="${esc(sp.name)}"`)}
        <span class="num">#${pad3(sp.n)}</span>
        <span class="status"><i class="cam count" title="${s.photos.length} photo${s.photos.length > 1 ? 's' : ''}">${icon.camera}<em>${s.photos.length}</em></i></span>
        ${sp.dimorphic ? `<span class="sexes"><b class="${s.malePhoto ? 'on' : ''}" title="Male photo">♂</b><b class="${s.femalePhoto ? 'on' : ''}" title="Female photo">♀</b></span>` : ''}
      </div>
      <div class="nm"><span class="gem"></span><span>${esc(sp.name)}<small class="pdate">${fmtDate(newest(s), { year: true })}</small></span></div>
    </a>`;
  }).join('');
}

function drawPhotoGrid(root) {
  const box = $('#photoGrid', root);
  if (!box) return;
  box.innerHTML = photoGrid(scopeList(pui.scope).filter(sp => speciesStat(sp.name).photographed));
  hydrateImages(box);
}

function logView() {
  if (!state.Sightings.length) return `<div class="empty">${icon.journal}<div>No sightings yet.</div><button class="btn primary" style="margin-top:12px" data-act="log">${icon.plus} Log your first bird</button></div>`;
  const byDay = new Map();
  [...state.Sightings].sort((a, b) => b.ts.localeCompare(a.ts)).forEach(s => {
    const k = dayKey(s.ts);
    if (!byDay.has(k)) byDay.set(k, []);
    byDay.get(k).push(s);
  });
  const days = [...byDay].slice(0, showDays);
  const st = stats();
  return days.map(([k, list]) => `<div class="day-head">${fmtDay(k)} · ${new Set(list.map(x => x.species)).size} species</div>
    <div class="list">${list.map(s => {
      const g = st.get(s.species);
      const first = g && g.first && g.first.id === s.id;
      const feeder = state.Feeders.find(f => f.id === s.feederId);
      const sp = state.byName.get(s.species);
      return `<button class="item" data-sighting="${esc(s.id)}">${thumb(s.species)}<div class="body"><b>${esc(s.species)}${first ? ' <span class="pill rarity r-' + (sp?.rarity || 'Common') + '" style="font-size:10.5px;padding:2px 7px">FIRST</span>' : ''}</b>
      <div class="small muted">${[fmtTime(s.ts), s.count > 1 ? '×' + s.count : '', feeder ? feeder.name : '', s.tempF ? s.tempF + '°F' : '', s.notes].filter(Boolean).map(esc).join(' · ')}</div></div></button>`;
    }).join('')}</div>`).join('') + (byDay.size > showDays ? `<button class="btn block" style="margin-top:14px" data-act="more">Show older days</button>` : '');
}

function lastFoodFor(feederId, beforeTs) {
  return state.FeederLog.filter(l => l.feederId === feederId && (!beforeTs || l.date <= beforeTs.slice(0, 10)))
    .sort((a, b) => b.date.localeCompare(a.date))[0];
}

function feedersView() {
  const feeders = state.Feeders;
  const foodStats = new Map();
  for (const s of state.Sightings) {
    if (!s.feederId) continue;
    const f = lastFoodFor(s.feederId, s.ts);
    if (!f) continue;
    if (!foodStats.has(f.food)) foodStats.set(f.food, new Set());
    foodStats.get(f.food).add(s.species);
  }
  return `
  <div class="row" style="margin-bottom:12px"><button class="btn primary grow" data-act="refill" ${feeders.length ? '' : 'disabled'}>${icon.feeder} Log a refill</button><button class="btn grow" data-act="addFeeder">${icon.plus} Add feeder</button></div>
  ${feeders.length ? feeders.map(f => {
    const visits = state.Sightings.filter(s => s.feederId === f.id);
    const top = [...visits.reduce((m, s) => m.set(s.species, (m.get(s.species) || 0) + 1), new Map())].sort((a, b) => b[1] - a[1]);
    const last = lastFoodFor(f.id);
    return `<div class="card">
      <div class="row"><div class="grow"><b style="font-size:16px">${esc(f.name)}</b><div class="small muted">${esc(f.type)}${f.active === 'false' ? ' · retired' : ''}</div></div>
      <button class="icon-btn" data-editfeeder="${esc(f.id)}" aria-label="Edit">${icon.edit}</button></div>
      <div class="small" style="margin-top:8px">${last ? `Last filled <b>${fmtDate(last.date, { year: true })}</b> with <b>${esc(last.food)}</b>` : '<span class="muted">No refills logged yet</span>'}</div>
      <div class="small" style="margin-top:6px">${top.length ? `<b>${top.length}</b> species logged here: ${top.slice(0, 8).map(([n, c]) => `${esc(n)} <span class="muted">(${c})</span>`).join(', ')}` : '<span class="muted">Pick this feeder when logging a bird to see who visits.</span>'}</div>
    </div>`;
  }).join('') : `<div class="empty">${icon.feeder}<div>Add the feeders in the sanctuary to track what food brings in which birds.</div></div>`}
  ${foodStats.size ? `<div class="section-title">Which food brings who</div><div class="card hbars">${[...foodStats].sort((a, b) => b[1].size - a[1].size).map(([food, set]) => `<div class="hb"><span>${esc(food)}</span><div class="bar"><i style="width:${(set.size / Math.max(...[...foodStats.values()].map(x => x.size))) * 100}%"></i></div><b>${set.size}</b></div>`).join('')}<div class="tiny muted">Species seen at a feeder, by the food it last had.</div></div>` : ''}
  ${state.FeederLog.length ? `<div class="section-title">Refill history</div><div class="list">${[...state.FeederLog].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 25).map(l => {
    const f = state.Feeders.find(x => x.id === l.feederId);
    return `<button class="item" data-refill="${esc(l.id)}"><div class="body"><b>${esc(l.food)}</b><div class="small muted">${fmtDate(l.date, { year: true })} · ${esc(f ? f.name : 'Removed feeder')}${l.notes ? ' · ' + esc(l.notes) : ''}</div></div><div class="end">${icon.trash}</div></button>`;
  }).join('')}</div>` : ''}`;
}

function statsView() {
  const st = stats();
  const seen = [...st].filter(([, g]) => g.seen);
  if (!seen.length) return `<div class="empty">${icon.trophy}<div>Stats appear once you start logging.</div></div>`;
  const year = new Date().getFullYear();
  const yearSightings = state.Sightings.filter(s => s.ts.startsWith(String(year)));
  const months = MONTHS.map((_, i) => new Set(yearSightings.filter(s => Number(s.ts.slice(5, 7)) === i + 1).map(s => s.species)).size);
  const mx = Math.max(1, ...months);
  const days = new Map();
  state.Sightings.forEach(s => { const k = dayKey(s.ts); days.set(k, (days.get(k) || new Set()).add(s.species)); });
  const best = [...days].sort((a, b) => b[1].size - a[1].size)[0];
  const byRarity = RARITIES.map(r => [r, seen.filter(([n]) => state.byName.get(n)?.rarity === r).length]);
  const mostLogged = [...st].filter(([, g]) => g.sightings.length).sort((a, b) => b[1].sightings.length - a[1].sightings.length).slice(0, 8);
  const topMax = mostLogged[0]?.[1].sightings.length || 1;
  const yearList = new Set(yearSightings.map(s => s.species)).size;
  return `
  <div class="stat-tiles">
    <div class="t"><b>${seen.length}</b><span>Life list</span></div>
    <div class="t"><b>${yearList}</b><span>${year} list</span></div>
    <div class="t"><b>${state.Sightings.length}</b><span>Sightings</span></div>
    <div class="t"><b>${[...st].filter(([, g]) => g.photographed).length}</b><span>Photographed</span></div>
    <div class="t"><b>${days.size}</b><span>Days out</span></div>
    <div class="t"><b>${best ? best[1].size : 0}</b><span>Best day${best ? ' · ' + fmtDate(best[0]) : ''}</span></div>
  </div>
  <div class="card"><h2>Species per month, ${year}</h2>
    <div class="month-bars">${months.map(v => `<i style="height:${(v / mx) * 100}%" title="${v}"></i>`).join('')}</div>
    <div class="season-months">${MONTHS.map(m => `<span>${m[0]}</span>`).join('')}</div></div>
  <div class="card hbars"><h2>By rarity</h2>${byRarity.map(([r, n]) => `<div class="hb r-${r}"><span><span class="gem"></span> ${r}</span><div class="bar"><i style="width:${(n / Math.max(1, ...byRarity.map(x => x[1]))) * 100}%;background:var(--c)"></i></div><b>${n}</b></div>`).join('')}</div>
  <div class="card hbars"><h2>Most-logged birds</h2>${mostLogged.map(([n, g]) => `<div class="hb"><span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(n)}</span><div class="bar"><i style="width:${(g.sightings.length / topMax) * 100}%"></i></div><b>${g.sightings.length}</b></div>`).join('')}</div>`;
}

function feederSheet(f) {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = `<div class="sheet"><div class="grab"></div>
    <div class="sheet-head"><h3>${f ? 'Edit feeder' : 'Add a feeder'}</h3><button class="icon-btn" data-close>${icon.close}</button></div>
    <div class="stack">
      <label class="field"><span>Name</span><input class="input" id="fn" value="${esc(f?.name || '')}" placeholder="e.g. Big tube by the oak"></label>
      <label class="field"><span>Type</span><select class="input" id="ft">${FEEDER_TYPES.map(t => `<option ${f?.type === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      ${f ? `<label class="row small"><input type="checkbox" id="fa" ${f.active === 'false' ? 'checked' : ''}> Retired (hide when logging)</label>` : ''}
      <div class="row">${f ? `<button class="btn danger" id="fdel">${icon.trash} Delete</button>` : ''}<span class="grow"></span><button class="btn primary" id="fsave">Save</button></div>
    </div></div>`;
  document.body.appendChild(wrap);
  const close = trackOverlay(() => wrap.remove());
  wrap.addEventListener('click', e => { if (e.target === wrap || e.target.closest('[data-close]')) close(); });
  $('#fsave', wrap).addEventListener('click', async () => {
    const name = $('#fn', wrap).value.trim();
    if (!name) return toast('Give the feeder a name');
    await save('Feeders', { id: f?.id || newId(), name, type: $('#ft', wrap).value, active: $('#fa', wrap)?.checked ? 'false' : 'true', createdAt: f?.createdAt || new Date().toISOString() });
    close();
  });
  $('#fdel', wrap)?.addEventListener('click', async () => {
    if (!confirm(`Delete "${f.name}"? Past sightings keep their record but lose the feeder link.`)) return;
    await remove('Feeders', f.id); close();
  });
}

function refillSheet() {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  const active = state.Feeders.filter(f => f.active !== 'false');
  wrap.innerHTML = `<div class="sheet"><div class="grab"></div>
    <div class="sheet-head"><h3>Log a refill</h3><button class="icon-btn" data-close>${icon.close}</button></div>
    <div class="stack">
      <label class="field"><span>Feeder</span><select class="input" id="rf">${active.map(f => `<option value="${esc(f.id)}">${esc(f.name)}</option>`).join('')}</select></label>
      <label class="field"><span>Food</span><input class="input" id="rfood" list="foods" placeholder="Pick or type"><datalist id="foods">${FOODS.map(x => `<option value="${x}">`).join('')}</datalist></label>
      <label class="field"><span>Date</span><input class="input" type="date" id="rd" value="${localStamp().slice(0, 10)}"></label>
      <label class="field"><span>Notes</span><input class="input" id="rn" placeholder="Brand, amount, etc. (optional)"></label>
      <button class="btn primary block" id="rsave">Save refill</button>
    </div></div>`;
  document.body.appendChild(wrap);
  const closeR = trackOverlay(() => wrap.remove());
  const prev = () => { const l = lastFoodFor($('#rf', wrap).value); if (l && !$('#rfood', wrap).value) $('#rfood', wrap).value = l.food; };
  prev();
  $('#rf', wrap).addEventListener('change', () => { $('#rfood', wrap).value = ''; prev(); });
  wrap.addEventListener('click', e => { if (e.target === wrap || e.target.closest('[data-close]')) closeR(); });
  $('#rsave', wrap).addEventListener('click', async () => {
    const food = $('#rfood', wrap).value.trim();
    if (!food) return toast('What food went in?');
    await save('FeederLog', { id: newId(), date: $('#rd', wrap).value, feederId: $('#rf', wrap).value, food, notes: $('#rn', wrap).value.trim(), createdAt: new Date().toISOString() });
    toast('Refill logged'); closeR();
  });
}

export function mount(root, rerender) {
  hydrateImages(root);
  $('#photoSearch', root)?.addEventListener('input', e => { pui.q = e.target.value; drawPhotoGrid(root); });
  $('#psort', root)?.addEventListener('change', e => { pui.sort = e.target.value; drawPhotoGrid(root); });
  root.addEventListener('click', async e => {
    const t = e.target.closest('[data-tab],[data-act],[data-sighting],[data-editfeeder],[data-refill],[data-pscope],[data-prarity]');
    if (!t) return;
    if (t.dataset.tab) { tab = t.dataset.tab; return rerender(); }
    if (t.dataset.pscope) { pui.scope = t.dataset.pscope; localStorage.setItem('bd.scope', pui.scope); pui.rarity = ''; return rerender(); }
    if (t.dataset.prarity) { pui.rarity = pui.rarity === t.dataset.prarity ? '' : t.dataset.prarity; root.querySelectorAll('[data-prarity]').forEach(x => x.classList.toggle('on', x.dataset.prarity === pui.rarity)); return drawPhotoGrid(root); }
    if (t.dataset.sighting) return openSightingEditor(t.dataset.sighting);
    if (t.dataset.editfeeder) return feederSheet(state.Feeders.find(f => f.id === t.dataset.editfeeder));
    if (t.dataset.refill) { if (confirm('Delete this refill entry?')) await remove('FeederLog', t.dataset.refill); return; }
    const a = t.dataset.act;
    if (a === 'more') { showDays += 14; rerender(); }
    if (a === 'log') openLog();
    if (a === 'logphoto') openLog({ photoFirst: true });
    if (a === 'addFeeder') feederSheet(null);
    if (a === 'refill') refillSheet();
  });
}
