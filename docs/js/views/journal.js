import { esc, icon, dayKey, fmtDay, fmtTime, fmtDate, MONTHS, RARITIES, toast, $, localStamp, trackOverlay } from '../util.js';
import { state, save, remove, newId, speciesStat, stats } from '../store.js';
import { hydrateImages } from '../media.js';
import { thumb } from './common.js';
import { openSightingEditor, openLog } from './log.js';

let tab = 'log';
let showDays = 14;
const FOODS = ['Black oil sunflower', 'Sunflower hearts', 'Safflower', 'Nyjer (thistle)', 'Mixed seed', 'Suet', 'Peanuts', 'Mealworms', 'Nectar', 'Fruit / jelly', 'Millet', 'Corn'];
const FEEDER_TYPES = ['Tube', 'Hopper', 'Platform / tray', 'Suet cage', 'Nyjer sock', 'Hummingbird', 'Window', 'Ground', 'Water / bird bath', 'Other'];

export function render() {
  return `
  <div class="seg" id="jtabs">${[['log', 'Sightings'], ['feeders', 'Feeders'], ['stats', 'Stats']].map(([k, l]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>
  <div id="jbody" style="margin-top:12px">${tab === 'log' ? logView() : tab === 'feeders' ? feedersView() : statsView()}</div>`;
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
  root.addEventListener('click', async e => {
    const t = e.target.closest('[data-tab],[data-act],[data-sighting],[data-editfeeder],[data-refill]');
    if (!t) return;
    if (t.dataset.tab) { tab = t.dataset.tab; return rerender(); }
    if (t.dataset.sighting) return openSightingEditor(t.dataset.sighting);
    if (t.dataset.editfeeder) return feederSheet(state.Feeders.find(f => f.id === t.dataset.editfeeder));
    if (t.dataset.refill) { if (confirm('Delete this refill entry?')) await remove('FeederLog', t.dataset.refill); return; }
    const a = t.dataset.act;
    if (a === 'more') { showDays += 14; rerender(); }
    if (a === 'log') openLog();
    if (a === 'addFeeder') feederSheet(null);
    if (a === 'refill') refillSheet();
  });
}
