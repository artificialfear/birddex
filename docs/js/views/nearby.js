import { esc, icon, RARITIES, $ } from '../util.js';
import { state, api, config, home, speciesStat } from '../store.js';
import { hydrateImages } from '../media.js';
import { thumb, rarityPill } from './common.js';

const ui = { dist: Number(localStorage.getItem('bd.ndist')) || 10, back: Number(localStorage.getItem('bd.nback')) || 7, data: null, err: '', loading: false, key: '' };

export function render() {
  const h = home();
  return `
  <div class="card">
    <h2>Reported near ${esc(h.label || 'home')}</h2>
    <p class="small muted" style="margin:0 0 10px">Recent eBird reports around the sanctuary. Birds you still need are listed first.</p>
    <div class="row">
      <label class="field grow"><span>Within</span><select class="input" id="ndist">${[5, 10, 15, 25, 40].map(d => `<option value="${d}" ${ui.dist === d ? 'selected' : ''}>${d} km (${Math.round(d * 0.621)} mi)</option>`).join('')}</select></label>
      <label class="field grow"><span>Last</span><select class="input" id="nback">${[3, 7, 14, 30].map(d => `<option value="${d}" ${ui.back === d ? 'selected' : ''}>${d} days</option>`).join('')}</select></label>
    </div>
  </div>
  <div id="nbody">${body()}</div>`;
}

function body() {
  if (!config.api) return `<div class="banner">${icon.info}<div>Nearby reports need the backend connection (it keeps the eBird key private). Set it up in <a href="#/settings">Settings</a>.</div></div>`;
  if (ui.loading && !ui.data) return '<div class="spinner"></div>';
  if (ui.err) return `<div class="banner warn">${icon.info}<div>Couldn’t load eBird reports: ${esc(ui.err)}</div></div>`;
  if (!ui.data) return '';
  const groups = new Map();
  for (const o of ui.data.recent) {
    if (!groups.has(o.name)) groups.set(o.name, { name: o.name, reports: [], max: 0 });
    const g = groups.get(o.name);
    g.reports.push(o);
    g.max = Math.max(g.max, Number(o.count) || 1);
  }
  const notable = new Set(ui.data.notable.map(o => o.name));
  const rows = [...groups.values()].map(g => ({ ...g, sp: state.byName.get(g.name), seen: speciesStat(g.name).seen, notable: notable.has(g.name) }));
  const r = x => (x.sp ? RARITIES.indexOf(x.sp.rarity) : 5);
  rows.sort((a, b) => (b.notable - a.notable) || r(b) - r(a) || b.reports.length - a.reports.length);
  const need = rows.filter(x => !x.seen);
  const have = rows.filter(x => x.seen);
  const row = x => {
    const latest = x.reports.map(o => o.date).sort().pop() || '';
    const locs = [...new Set(x.reports.map(o => o.loc))];
    const href = x.sp ? `#/bird/${x.sp.n}` : `https://ebird.org/species/${encodeURIComponent(x.reports[0].code)}`;
    return `<a class="item" href="${href}" ${x.sp ? '' : 'target="_blank" rel="noopener"'}>${x.sp ? thumb(x.name) : `<div class="thumb"></div>`}
      <div class="body"><b>${esc(x.name)} ${x.notable ? '<span class="pill rarity r-Legendary" style="font-size:10.5px;padding:2px 7px">eBird rare alert</span>' : ''}</b>
      <div class="small muted">${x.reports.length} report${x.reports.length > 1 ? 's' : ''} · latest ${esc(latest.slice(5, 10).replace('-', '/'))} · ${esc(locs[0] || '')}${locs.length > 1 ? ` +${locs.length - 1} more` : ''}</div></div>
      <div class="end">${x.sp ? `<span class="gem r-${x.sp.rarity}"></span>` : '<span class="tiny">not in dex</span>'}</div></a>`;
  };
  return `
    <div class="section-title">You still need <span class="small muted">${need.length}</span></div>
    ${need.length ? `<div class="list">${need.map(row).join('')}</div>` : '<div class="card small muted">You’ve seen every bird reported nearby. Impressive!</div>'}
    <div class="section-title">Already in your dex <span class="small muted">${have.length}</span></div>
    <details class="list"><summary class="item" style="cursor:pointer"><div class="body"><b>Show ${have.length} species</b></div></summary>${have.map(row).join('')}</details>
    <p class="tiny muted" style="margin-top:14px">Data from eBird, updated ${new Date(ui.data.fetchedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}. Reports can include unconfirmed sightings.</p>`;
}

async function load(root) {
  if (!config.api) return;
  const h = home();
  const key = `${h.lat},${h.lng},${ui.dist},${ui.back}`;
  if (ui.data && ui.key === key) return;
  ui.loading = true; ui.err = '';
  $('#nbody', root).innerHTML = body();
  try {
    ui.data = await api('nearby', { lat: h.lat, lng: h.lng, dist: ui.dist, back: ui.back });
    ui.key = key;
  } catch (e) { ui.err = e.message; }
  ui.loading = false;
  const nb = $('#nbody', root);
  if (nb) { nb.innerHTML = body(); hydrateImages(nb); }
}

export function mount(root) {
  hydrateImages(root);
  load(root);
  $('#ndist', root).addEventListener('change', e => { ui.dist = Number(e.target.value); localStorage.setItem('bd.ndist', ui.dist); load(root); });
  $('#nback', root).addEventListener('change', e => { ui.back = Number(e.target.value); localStorage.setItem('bd.nback', ui.back); load(root); });
}
