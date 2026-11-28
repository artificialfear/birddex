import { esc, icon, MONTHS, weekIndex, fmtDate, fmtTime, $, toast } from '../util.js';
import { state, speciesStat, nowFreq, isOutOfSeason, settingJSON, setSetting, config } from '../store.js';
import { hydrateImages, getCalls, toggleCall, photoUrl, photoTag, refImage } from '../media.js';
import { pad3, rarityPill } from './common.js';
import { openLog, openLightbox, openSightingEditor } from './log.js';
import { openCard } from '../card.js';
import { birdOfDay } from '../botd.js';
import { localStamp } from '../util.js';

const SEASON_NOTE = {
  'Year-round': 'Here all year', Summer: 'Spring & summer visitor', Winter: 'Winter visitor',
  Migrant: 'Passes through on migration', Vagrant: 'Rare stray — very few records'
};

export function render(params) {
  const sp = state.byNum.get(Number(params.id));
  if (!sp) return `<div class="empty">Bird not found. <a href="#/dex">Back to the Dex</a></div>`;
  const g = speciesStat(sp.name);
  const tax = state.taxonomy[sp.name] || {};
  const now = nowFreq(sp);
  const peakW = sp.w.indexOf(now.peak);
  const max = now.peak || 1;
  const wk = weekIndex();
  const aab = sp.name.replace(/'/g, '').replace(/ /g, '_');
  const heroSrc = g.cover
    ? photoTag(g.cover, 1600, `alt="${esc(sp.name)}"`)
    : `<img data-ref="${esc(sp.name)}" data-size="big" alt="${esc(sp.name)}" class="pending">`;
  const likelyText = now.f >= 0.2 ? 'Very likely right now' : now.f >= 0.05 ? 'Fairly likely right now' : now.f > 0.005 ? 'Possible right now' : 'Unlikely right now';

  return `
  <div class="hero r-${sp.rarity}">
    ${heroSrc}
    <button class="icon-btn back" data-act="back" aria-label="Back">${icon.back}</button>
    ${g.cover ? '<span class="ref-note">Your photo</span>' : '<a class="ref-note hidden" id="refCredit" target="_blank" rel="noopener">Reference: Wikipedia</a>'}
  </div>
  <div class="bird-head">
    <div class="num">#${pad3(sp.n)}</div>
    <h2>${esc(sp.name)}</h2>
    ${tax.sci ? `<div class="sci">${esc(tax.sci)}</div>` : ''}
    <div class="tags">${birdOfDay(localStamp().slice(0, 10)).n === sp.n ? '<span class="pill" style="background:var(--accent);color:var(--on-accent)">★ Bird of the Day</span>' : ''}${rarityPill(sp.rarity)}<span class="pill">${sp.scope}</span><span class="pill">${esc(sp.season)}</span></div>
    <div class="type-badges">${(sp.types || []).map(t => state.types[t]).filter(Boolean).map(T => `<span class="type-badge" style="background:${T.color}">${T.icon} ${esc(T.label)}</span>`).join('')}</div>
  </div>

  <div class="status-row">
    <div class="status-box ${g.sawIt ? 'done' : g.heardOnly ? 'heard' : ''}"><div class="ic">${g.heardOnly ? '🔊' : icon.eye}</div><div><b>${g.sawIt ? 'Seen' : g.heardOnly ? 'Heard only' : 'Not seen yet'}</b><span>${g.heardOnly ? 'See it to complete · ' : ''}${g.first ? 'First: ' + fmtDate(g.first.ts, { year: true }) : g.seen ? 'From a photo' : 'Keep watching!'}${g.sightings.length > 1 ? ` · ${g.sightings.length} logs` : ''}</span></div></div>
    <div class="status-box cam ${g.photographed ? 'done' : ''}"><div class="ic">${icon.camera}</div><div><b>${g.photographed ? 'Photographed' : 'No photo yet'}</b><span>${g.photos.length ? g.photos.length + ' photo' + (g.photos.length > 1 ? 's' : '') : 'Snap one for bonus XP'}</span></div></div>
  </div>
  ${sp.dimorphic ? `<div class="sex-row">
    <div class="sex-box ${g.male ? 'on' : ''}"><div class="sym">♂</div><div><b>${g.male ? 'Male found' : 'Male needed'}</b><span>${g.malePhoto ? 'Photographed' : g.male ? 'Seen' : 'Males and females look different'}</span></div></div>
    <div class="sex-box ${g.female ? 'on' : ''}"><div class="sym">♀</div><div><b>${g.female ? 'Female found' : 'Female needed'}</b><span>${g.femalePhoto ? 'Photographed' : g.female ? 'Seen' : 'Find both to complete'}</span></div></div>
  </div>` : ''}
  <div class="row" style="margin-bottom:6px">
    <button class="btn primary grow" data-act="log">${icon.plus} Log sighting</button>
    <button class="btn grow" data-act="photo">${icon.camera} Add photo</button>
  </div>
  ${g.photographed ? `<button class="btn block" data-act="card" style="margin-bottom:6px">${icon.star} View Birddex card</button>` : ''}
  ${sp.fact ? `<div class="card fact-card r-${sp.rarity}" style="margin-top:12px"><div class="k">FIELD NOTE</div><div>${esc(sp.fact)}</div></div>` : ''}

  <div class="section-title">Songs & calls <span class="tiny muted">from xeno-canto</span></div>
  <div class="card calls" id="calls"><div class="spinner"></div></div>

  <div class="section-title">When to look <span class="tiny muted">Gwinnett eBird data</span></div>
  <div class="card r-${sp.rarity}">
    <div class="season-chart">${sp.w.map((f, i) => `<i style="height:${Math.max(2, (f / max) * 100)}%" class="${i === wk ? 'now' : ''}" title="${MONTHS[Math.floor(i / 4)]}: ${(f * 100).toFixed(1)}% of checklists"></i>`).join('')}</div>
    <div class="season-months">${MONTHS.map(m => `<span>${m[0]}</span>`).join('')}</div>
    <p class="small" style="margin:12px 0 0"><b>${SEASON_NOTE[sp.season] || sp.season}.</b> Best in ${MONTHS[Math.floor(peakW / 4)]}, when it’s on ${(now.peak * 100).toFixed(now.peak < 0.01 ? 2 : 0)}% of local checklists.
    <br><span class="${isOutOfSeason(sp) ? 'out-season' : ''}">${likelyText}${isOutOfSeason(sp) ? ' — log one now for an out-of-season bonus!' : ''}</span> <span class="muted">(${(now.f * 100).toFixed(1)}% this week)</span></p>
  </div>

  ${g.photos.length ? `<div class="section-title">Photos <span class="tiny muted">tap to view</span></div>
  <div class="photo-grid">${g.photos.map(p => `<button class="ph" data-photo="${esc(p.id)}">${photoTag(p, 500, 'alt=""')}${g.cover && g.cover.id === p.id ? `<span class="star">${icon.star}</span>` : ''}${p.sex ? `<span class="pending" style="left:5px;right:auto">${{ M: '♂', F: '♀', MF: '♂♀' }[p.sex] || ''}</span>` : ''}${p.localData ? '<span class="pending">Uploading</span>' : ''}</button>`).join('')}</div>` : ''}

  ${g.sightings.length ? `<div class="section-title">Your sightings</div>
  <div class="list">${[...g.sightings].reverse().map(s => {
    const feeder = state.Feeders.find(f => f.id === s.feederId);
    const bits = [{ M: '♂', F: '♀', MF: '♂♀' }[s.sex] || '', fmtTime(s.ts), s.count > 1 ? `×${s.count}` : '', feeder ? 'at ' + feeder.name : '', s.tempF ? `${s.tempF}°F ${s.weather || ''}` : ''].filter(Boolean).join(' · ');
    return `<button class="item" data-sighting="${esc(s.id)}"><div class="body"><b>${fmtDate(s.ts, { year: true })}</b><div class="small muted">${esc(bits)}${s.notes ? ' — ' + esc(s.notes) : ''}</div></div><div class="end">${icon.edit}</div></button>`;
  }).join('')}</div>` : ''}

  <div class="section-title">Learn more</div>
  <div class="links">
    ${tax.code ? `<a class="btn" target="_blank" rel="noopener" href="https://ebird.org/species/${esc(tax.code)}/US-GA-135">eBird ${icon.ext}</a>` : ''}
    <a class="btn" target="_blank" rel="noopener" href="https://www.allaboutbirds.org/guide/${esc(aab)}">All About Birds ${icon.ext}</a>
    <a class="btn" target="_blank" rel="noopener" id="wikiLink" href="https://en.wikipedia.org/wiki/${esc(sp.name.replace(/ /g, '_'))}">Wikipedia ${icon.ext}</a>
  </div>`;
}

async function drawCalls(root, sp) {
  const box = $('#calls', root);
  if (!config.api) { box.innerHTML = '<p class="small muted" style="margin:0">Bird calls load once the backend is connected (Settings).</p>'; return; }
  try {
    const list = await getCalls(sp.name);
    if (!list.length) { box.innerHTML = '<p class="small muted" style="margin:0">No recordings found.</p>'; return; }
    box.innerHTML = list.map(c => {
      const lic = (c.license || '').replace(/^\/\//, 'https://');
      return `<div class="call"><button class="play" data-src="${esc(c.file)}" aria-label="Play">${icon.play}</button>
      <div class="meta"><b>${esc((c.type || 'recording').split(',')[0])}</b> <span class="small muted">${esc(c.length || '')}</span>
        <div class="tiny muted">${esc(c.loc || '')} · <a href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.recordist || 'xeno-canto')}</a> · <a href="${esc(lic)}" target="_blank" rel="noopener">license</a></div>
        <div class="prog"><i></i></div></div></div>`;
    }).join('');
  } catch (e) {
    box.innerHTML = `<p class="small muted" style="margin:0">Couldn’t load calls (${esc(e.message)}). <button class="btn ghost" data-act="retryCalls">Retry</button></p>`;
  }
}

export function mount(root, rerender, params) {
  const sp = state.byNum.get(Number(params.id));
  if (!sp) return;
  hydrateImages(root);
  refImage(sp.name).then(v => {
    const c = $('#refCredit', root);
    if (c && v.page) { c.href = v.page; c.classList.remove('hidden'); }
    const w = $('#wikiLink', root);
    if (w && v.page) w.href = v.page;
  });
  drawCalls(root, sp);
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-act],[data-photo],[data-sighting],.play');
    if (!t) return;
    if (t.classList.contains('play')) return toggleCall(t);
    if (t.dataset.photo) return openLightbox(sp.name, t.dataset.photo);
    if (t.dataset.sighting) return openSightingEditor(t.dataset.sighting);
    const a = t.dataset.act;
    if (a === 'back') history.length > 1 ? history.back() : (location.hash = '#/dex');
    if (a === 'log') openLog({ species: sp.name });
    if (a === 'photo') openLog({ species: sp.name, photoFirst: true });
    if (a === 'retryCalls') drawCalls(root, sp);
    if (a === 'card') openCard(sp);
  });
}

export async function setCover(species, photoId) {
  const favs = settingJSON('favorites', {});
  favs[species] = photoId;
  await setSetting('favorites', favs);
  toast('Dex photo updated');
}
