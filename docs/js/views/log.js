// Log-a-sighting sheet, sighting editor, photo lightbox, and the "new bird!" celebration.
import { esc, icon, localStamp, toast, $, $$, RARITY_XP, fmtDate, trackOverlay } from '../util.js';
import { state, save, remove, mutate, newId, speciesStat, nowFreq, isOutOfSeason, scopeList } from '../store.js';
import { autoZoom } from '../finder.js';
import { onLongPress, openCropper } from '../cropper.js';
import { cleanPhotoUrl } from '../card.js';
import { isCrop, fullIdOf } from '../store.js';
import { hydrateImages, weatherAt, readPhoto, photoUrl, photoTag, refImage, stopAudio } from '../media.js';
import { rarityPill, thumb } from './common.js';
import { setCover } from './bird.js';
import { openCard } from '../card.js';

const SEXES = [['', 'Not sure'], ['M', '♂ Male'], ['F', '♀ Female'], ['MF', '♂♀ Both']];
const howSeg = (sel = '') => `<div class="seg" id="howSeg"><button type="button" data-how="" class="${sel ? '' : 'on'}">👁 Seen it</button><button type="button" data-how="1" class="${sel ? 'on' : ''}">🔊 Heard only</button></div>`;
const sexSeg = (sel = '') => `<div class="seg" id="sexSeg">${SEXES.map(([k, l]) => `<button type="button" data-sex="${k}" class="${sel === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;

export function sheet(html, { onClose } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
  document.body.appendChild(wrap);
  document.body.style.overflow = 'hidden';
  const close = trackOverlay(() => { wrap.remove(); document.body.style.overflow = ''; onClose && onClose(); });
  wrap.addEventListener('click', e => { if (e.target === wrap || e.target.closest('[data-close]')) close(); });
  hydrateImages(wrap);
  return { el: wrap, close };
}

const feederOptions = sel => `<option value="">None / not at a feeder</option>` +
  state.Feeders.filter(f => f.active !== 'false').map(f => `<option value="${esc(f.id)}" ${sel === f.id ? 'selected' : ''}>${esc(f.name)}</option>`).join('');

function pickerRow(sp) {
  const g = speciesStat(sp.name);
  return `<button class="item" data-pick="${esc(sp.name)}">${thumb(sp.name)}<div class="body"><b>${esc(sp.name)}</b><div class="small muted"><span class="gem r-${sp.rarity}"></span> ${sp.rarity}${g.seen ? ' · seen' : ' · <b style="display:inline;color:var(--accent)">new!</b>'}</div></div></button>`;
}

export function openLog(opts = {}) {
  stopAudio();
  let species = opts.species || '';
  let sex = '';
  let heard = opts.heard ? '1' : '';
  let photos = []; // {name, status:'reading'|'ok'|'bad', dataUrl, exif, error}
  let tsTouched = false;

  const s = sheet(`
    <div class="sheet-head"><h3>Log a sighting</h3><button class="icon-btn" data-close aria-label="Close">${icon.close}</button></div>
    <div class="stack ${opts.heard ? 'heard-mode' : ''}" id="logStack">
      <div id="pickedBox"></div>
      <div id="pickerBox">
        <div class="search"><span>${icon.search}</span><input class="input" id="pickQ" placeholder="Which bird? Type a name" autocomplete="off"></div>
        <div class="list picker-list" id="pickList"></div>
      </div>
      <div class="field"><span>How did you find it?</span>${howSeg(heard)}</div>
      <div class="field hidden" id="sexField"><span>Male or female? <span class="muted">(this bird looks different by sex)</span></span>${sexSeg()}</div>
      <div class="row">
        <label class="field grow"><span>When</span><input class="input" type="datetime-local" id="ts" value="${localStamp()}"></label>
        <label class="field"><span>How many</span><div class="stepper"><button type="button" data-step="-1">−</button><input id="count" inputmode="numeric" value="1"><button type="button" data-step="1">+</button></div></label>
      </div>
      ${state.Feeders.length ? `<label class="field"><span>Feeder</span><select class="input" id="feeder">${feederOptions(opts.feederId || '')}</select></label>` : ''}
      <label class="field"><span>Notes</span><textarea class="input" id="notes" placeholder="Behavior, where it was, anything memorable">${esc(opts.notes || '')}</textarea></label>
      <div class="field" id="photoField"><span>Photos</span>
        <div class="thumbs" id="thumbs"><label class="add-photo" title="Add photos">${icon.camera}<input type="file" id="file" accept="image/*" multiple hidden></label></div>
        <div class="tiny muted" style="margin-top:6px">Birddex zooms in on the bird for the Dex photo and keeps the full photo too. Tap <b>Zoomed</b> to use just the full photo. The photo’s own date/time is used when it has one.</div>
      </div>
      <div class="weather-chip" id="wx"></div>
      <div class="row"><button class="btn grow" id="saveMore">Save & log another</button><button class="btn primary grow" id="saveBtn">Save</button></div>
    </div>`);
  const el = s.el;

  const drawPicker = () => {
    const q = $('#pickQ', el)?.value.trim().toLowerCase() || '';
    let list;
    if (q) list = state.species.filter(sp => sp.name.toLowerCase().includes(q)).slice(0, 30);
    else {
      const recent = [...new Set([...state.Sightings].sort((a, b) => b.ts.localeCompare(a.ts)).map(x => x.species))].slice(0, 6).map(n => state.byName.get(n)).filter(Boolean);
      const likely = scopeList('Backyard').filter(sp => !recent.includes(sp)).sort((a, b) => nowFreq(b).f - nowFreq(a).f).slice(0, 14);
      $('#pickList', el).innerHTML = (recent.length ? `<div class="day-head" style="margin:10px 14px 4px">Recently logged</div>${recent.map(pickerRow).join('')}` : '') +
        `<div class="day-head" style="margin:10px 14px 4px">Likely in the yard this week</div>${likely.map(pickerRow).join('')}`;
      hydrateImages(el);
      return;
    }
    $('#pickList', el).innerHTML = list.length ? list.map(pickerRow).join('') : '<div class="empty small">No Gwinnett bird by that name.</div>';
    hydrateImages(el);
  };
  const drawPicked = () => {
    const sp = state.byName.get(species);
    $('#pickerBox', el).classList.toggle('hidden', !!sp);
    $('#sexField', el).classList.toggle('hidden', !sp?.dimorphic);
    if (!sp?.dimorphic) sex = '';
    $('#pickedBox', el).innerHTML = sp ? `<div class="picked">${thumb(sp.name)}<div class="grow"><b>${esc(sp.name)}</b><div style="margin-top:4px">${rarityPill(sp.rarity)}</div></div><button class="btn ghost" data-act="change">Change</button></div>` : '';
    hydrateImages(el);
    if (!sp) drawPicker();
  };
  const drawThumbs = () => {
    const box = $('#thumbs', el);
    $$('.t', box).forEach(t => t.remove());
    box.insertAdjacentHTML('afterbegin', photos.map((p, i) => `<div class="t ${p.status}">${p.status === 'ok' ? `<img src="${p.zoom && p.useZoom ? p.zoom.dataUrl : p.dataUrl}" alt="">` : `<div class="t-msg">${p.status === 'reading' ? 'Reading…' : 'Can’t read'}</div>`}${p.finding ? '<span class="t-tag">Finding bird…</span>' : p.zoom ? `<button class="t-zoom ${p.useZoom ? 'on' : ''}" data-zoom="${i}" aria-label="Toggle zoom">${p.useZoom ? 'Zoomed' : 'Full'}</button>` : ''}<button data-rm="${i}" aria-label="Remove">×</button></div>`).join(''));
  };
  let wxTimer;
  const previewWx = () => {
    clearTimeout(wxTimer);
    wxTimer = setTimeout(async () => {
      const w = await weatherAt($('#ts', el).value);
      $('#wx', el).innerHTML = w ? `${icon.sun.replace('<svg', '<svg style="width:15px;height:15px;vertical-align:-3px"')} ${w.tempF}°F · ${esc(w.weather)} — saved with the sighting` : '';
    }, 400);
  };

  drawPicked();
  previewWx();
  $('#pickQ', el)?.addEventListener('input', drawPicker);
  $('#ts', el).addEventListener('input', () => { tsTouched = true; previewWx(); });
  $('#file', el).addEventListener('change', async e => {
    const files = [...e.target.files];
    e.target.value = '';
    const added = files.map(f => ({ name: f.name, status: 'reading', file: f }));
    photos.push(...added);
    drawThumbs();
    for (const p of added) {
      const job = readPhoto(p.file).then(r => { p.dataUrl = r.dataUrl; p.exif = r.exif; p.status = 'ok'; p.source = r.source; },
        err => { p.status = 'bad'; p.error = err.message; toast(err.message, 5000); });
      p.job = job;
      await job;
      delete p.file;
      if (!photos.includes(p)) continue;
      if (p.exif && !tsTouched && photos.filter(x => x.status === 'ok')[0] === p) { $('#ts', el).value = p.exif; previewWx(); toast('Using the photo’s date & time'); }
      if (p.status === 'ok' && p.source) {
        // Zoom in on the bird, cropping from the full-resolution file so it stays sharp. The full frame is kept too.
        p.finding = true;
        p.zoomJob = autoZoom(p.source).then(z => { if (z) { p.zoom = z; p.useZoom = true; } })
          .catch(err => console.warn('Bird finder', err))
          .finally(() => { p.finding = false; delete p.source; if (photos.includes(p)) drawThumbs(); });
      }
      drawThumbs();
    }
  });
  el.addEventListener('click', e => {
    const t = e.target.closest('[data-pick],[data-act],[data-step],[data-rm],[data-sex],[data-zoom],[data-how]');
    if (!t) return;
    if (t.dataset.pick) { species = t.dataset.pick; drawPicked(); }
    if (t.dataset.how !== undefined) { heard = t.dataset.how; $$('#howSeg button', el).forEach(b => b.classList.toggle('on', b === t)); $('#logStack', el).classList.toggle('heard-mode', !!heard); }
    if (t.dataset.sex !== undefined) { sex = t.dataset.sex; $$('#sexSeg button', el).forEach(b => b.classList.toggle('on', b === t)); }
    if (t.dataset.act === 'change') { species = ''; drawPicked(); $('#pickQ', el).focus(); }
    if (t.dataset.step) { const c = $('#count', el); c.value = Math.max(1, (parseInt(c.value) || 1) + Number(t.dataset.step)); }
    if (t.dataset.rm) { photos.splice(Number(t.dataset.rm), 1); drawThumbs(); }
    if (t.dataset.zoom) { const p = photos[Number(t.dataset.zoom)]; p.useZoom = !p.useZoom; drawThumbs(); toast(p.useZoom ? 'Zoomed in on the bird (full photo kept too)' : 'Using the full photo only'); }
  });

  const doSave = async more => {
    const sp = state.byName.get(species);
    if (!sp) { toast('Pick a bird first'); return; }
    const btns = $$('#saveBtn,#saveMore', el);
    btns.forEach(b => (b.disabled = true));
    const ts = $('#ts', el).value || localStamp();
    const before = speciesStat(sp.name);
    const wasFound = before.seen, wasSeen = before.sawIt, hadPhoto = before.photographed;
    if (heard) { sex = ''; photos = []; } // heard only: no sex or photos
    const hadSexPhoto = { M: !!before.malePhoto, F: !!before.femalePhoto };
    const hadSex = { M: !!before.male, F: !!before.female };
    const wx = await Promise.race([weatherAt(ts), new Promise(r => setTimeout(() => r(null), 3500))]);
    const rec = {
      id: newId(), ts, species: sp.name, count: Math.max(1, parseInt($('#count', el).value) || 1),
      feederId: $('#feeder', el)?.value || '', notes: $('#notes', el).value.trim(),
      tempF: wx?.tempF ?? '', weather: wx?.weather || '', createdAt: new Date().toISOString(), sex, heard
    };
    await Promise.all(photos.map(p => p.job));
    if (photos.some(p => p.finding)) {
      // give the bird finder a few seconds; if it's still working, save the full photos without the zoom
      toast('Zooming in on the bird…', 2000);
      await Promise.race([Promise.all(photos.map(p => p.zoomJob)), new Promise(r => setTimeout(r, 8000))]);
    }
    const good = photos.filter(p => p.status === 'ok');
    await save('Sightings', rec);
    let firstShot = null;
    for (const p of good) {
      try {
        const shot = { id: newId(), species: sp.name, takenAt: p.exif || ts, sightingId: rec.id, caption: '', dataUrl: p.dataUrl, sex: sex === 'MF' ? '' : sex };
        // The zoomed crop is its own photo (id "<full id>-crop") so it can be the Dex/card picture; the full frame is kept.
        const crop = p.zoom && p.useZoom ? { ...shot, id: shot.id + '-crop', dataUrl: p.zoom.dataUrl } : null;
        const lead = crop || shot;
        if (!firstShot) firstShot = { id: lead.id, takenAt: lead.takenAt, localData: lead.dataUrl, sex: lead.sex };
        await mutate('uploadPhoto', shot);
        if (crop) await mutate('uploadPhoto', crop);
      } catch (err) { toast('A photo couldn’t be saved: ' + err.message, 4500); }
    }
    const oos = isOutOfSeason(sp, new Date(ts));
    let xp = 1 + (oos ? 20 : 0);
    const half = Math.round(RARITY_XP[sp.rarity] / 2);
    if (heard) { if (!wasFound) xp += half; }
    else if (!wasSeen) xp += wasFound ? RARITY_XP[sp.rarity] - half : RARITY_XP[sp.rarity];
    if (!hadPhoto && firstShot) xp += Math.round(RARITY_XP[sp.rarity] / 2);
    const newSexes = sp.dimorphic ? ['M', 'F'].filter(k => sex.includes(k) && !hadSex[k]) : [];
    const pairDone = sp.dimorphic && wasSeen && newSexes.length && ['M', 'F'].every(k => hadSex[k] || sex.includes(k));
    if (pairDone) xp += Math.round(RARITY_XP[sp.rarity] / 2);
    const sexPhotoUpgrade = sp.dimorphic && hadPhoto && firstShot && firstShot.sex && !hadSexPhoto[firstShot.sex];
    const sexWord = k => (k === 'M' ? '♂ Male' : '♀ Female');
    if (!hadPhoto && firstShot) {
      openCard(sp, { reveal: true, photo: firstShot, xp, extra: (!wasSeen ? (sp.rarity === 'Legendary' ? 'Legendary find!' : 'New species!') : 'New card!') + (pairDone ? ' Pair complete!' : '') + (oos ? ' Out-of-season bonus' : '') });
    } else if (sexPhotoUpgrade) {
      openCard(sp, { reveal: true, xp, extra: `${sexWord(firstShot.sex)} added to your card!` + (pairDone ? ' Pair complete!' : '') });
    } else if (pairDone) {
      toast(`${sp.name}: both sexes found! Pair complete · +${xp} XP`, 3600);
    } else if (heard) {
      if (!wasFound) celebrate(sp, { xp, newSpecies: true, newPhoto: false, oos, heard: true });
      else toast(`Logged ${sp.name} as heard · +${xp} XP`);
    } else if (!wasSeen) {
      if (wasFound) toast(`${sp.name}: seen at last! It was heard-only before · +${xp} XP`, 3600);
      else celebrate(sp, { xp, newSpecies: true, newPhoto: false, oos, img: firstShot?.localData });
    } else toast(`Logged ${sp.name} · +${xp} XP${oos ? ' (out-of-season bonus!)' : ''}`);
    if (more) {
      species = ''; photos = []; sex = ''; drawThumbs(); drawPicked();
      $('#notes', el).value = ''; $('#count', el).value = 1;
      btns.forEach(b => (b.disabled = false));
    } else s.close();
  };
  $('#saveBtn', el).addEventListener('click', () => doSave(false));
  $('#saveMore', el).addEventListener('click', () => doSave(true));
  if (opts.photoFirst) setTimeout(() => $('#file', el).click(), 250);
  else if (!species) setTimeout(() => $('#pickQ', el)?.focus(), 250);
}

export function openSightingEditor(id) {
  const rec = state.Sightings.find(x => x.id === id);
  if (!rec) return;
  const s = sheet(`
    <div class="sheet-head"><h3>${esc(rec.species)}</h3><button class="icon-btn" data-close aria-label="Close">${icon.close}</button></div>
    <div class="stack">
      <div class="row">
        <label class="field grow"><span>When</span><input class="input" type="datetime-local" id="ts" value="${esc(rec.ts.slice(0, 16))}"></label>
        <label class="field"><span>How many</span><input class="input" id="count" inputmode="numeric" value="${esc(rec.count || 1)}" style="width:90px"></label>
      </div>
      ${state.Feeders.length ? `<label class="field"><span>Feeder</span><select class="input" id="feeder">${feederOptions(rec.feederId)}</select></label>` : ''}
      <div class="field"><span>How did you find it?</span>${howSeg(rec.heard || '')}</div>
      ${state.byName.get(rec.species)?.dimorphic ? `<div class="field"><span>Male or female?</span>${sexSeg(rec.sex || '')}</div>` : ''}
      <label class="field"><span>Notes</span><textarea class="input" id="notes">${esc(rec.notes)}</textarea></label>
      ${rec.tempF ? `<div class="weather-chip">${esc(rec.tempF)}°F · ${esc(rec.weather)}</div>` : ''}
      <div class="row"><button class="btn danger" id="del">${icon.trash} Delete</button><span class="grow"></span><button class="btn primary" id="save">Save changes</button></div>
    </div>`);
  let esex = rec.sex || '', eheard = rec.heard || '';
  s.el.addEventListener('click', e => {
    const b = e.target.closest('[data-sex]'); if (b) { esex = b.dataset.sex; $$('#sexSeg button', s.el).forEach(x => x.classList.toggle('on', x === b)); }
    const h = e.target.closest('[data-how]'); if (h) { eheard = h.dataset.how; $$('#howSeg button', s.el).forEach(x => x.classList.toggle('on', x === h)); }
  });
  $('#save', s.el).addEventListener('click', async () => {
    await save('Sightings', { ...rec, sex: eheard ? '' : esex, heard: eheard, ts: $('#ts', s.el).value || rec.ts, count: Math.max(1, parseInt($('#count', s.el).value) || 1), feederId: $('#feeder', s.el)?.value ?? rec.feederId, notes: $('#notes', s.el).value.trim() });
    toast('Sighting updated'); s.close();
  });
  $('#del', s.el).addEventListener('click', async () => {
    if (!confirm(`Delete this ${rec.species} sighting from ${fmtDate(rec.ts, { year: true })}? Photos stay.`)) return;
    await remove('Sightings', rec.id);
    toast('Sighting deleted'); s.close();
  });
}

export function openLightbox(species, photoId) {
  const p = state.Photos.find(x => x.id === photoId);
  if (!p) return;
  const lb = document.createElement('div');
  lb.className = 'lightbox';
  const full = isCrop(p) ? state.Photos.find(x => x.id === fullIdOf(p)) : null;
  lb.innerHTML = `<div class="lb-img">${photoTag(p, 2000, `alt="${esc(species)}" class="lb-photo"`)}</div>
    <div class="lb-hint">${isCrop(p) ? 'Zoomed-in copy · ' : ''}Long-press a bird to crop it</div>
    <div class="lb-bar"><div class="grow"><b>${esc(species)}</b><div class="small" style="opacity:.75">${p.takenAt ? fmtDate(p.takenAt, { year: true }) : ''}</div></div>
    ${full ? '<button class="btn" data-a="full">Full photo</button>' : ''}
    ${!isCrop(p) && !state.Photos.some(x => x.id === p.id + '-crop') ? '<button class="btn" data-a="autozoom">🔍 Zoom in</button>' : ''}
    ${state.byName.get(species)?.dimorphic ? `<button class="btn ${p.sex === 'M' ? 'primary' : ''}" data-a="sexM">♂</button><button class="btn ${p.sex === 'F' ? 'primary' : ''}" data-a="sexF">♀</button>` : ''}
    <button class="btn" data-a="cover">${icon.star} Dex photo</button>
    ${p.fileId ? `<a class="btn" target="_blank" rel="noopener" href="https://drive.google.com/file/d/${esc(p.fileId)}/view">Full size</a>` : ''}
    <button class="btn" data-a="del" aria-label="Delete">${icon.trash}</button>
    <button class="btn" data-a="close" aria-label="Close">${icon.close}</button></div>`;
  document.body.appendChild(lb);
  const closeLb = trackOverlay(() => lb.remove());
  onLongPress(lb.querySelector('.lb-photo'), pt => openCropper(species, p, pt));
  lb.addEventListener('click', async e => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (e.target.classList.contains('lb-img') || a === 'close') return closeLb();
    if (a === 'cover') { await setCover(species, p.id); closeLb(); }
    if (a === 'full') { closeLb(); setTimeout(() => openLightbox(species, full.id), 50); }
    if (a === 'autozoom') {
      const btn = e.target.closest('[data-a]'); btn.disabled = true; btn.textContent = 'Finding the bird…';
      try {
        const img = await new Promise(async (res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Couldn’t load the photo')); i.src = await cleanPhotoUrl(p); });
        const z = await autoZoom(img);
        if (!z) { toast('Couldn’t find a bird to zoom in on. Long-press it to crop by hand.', 4000); btn.remove(); return; }
        await mutate('uploadPhoto', { id: p.id + '-crop', species: p.species, takenAt: p.takenAt, sightingId: p.sightingId || '', caption: '', sex: p.sex || '', dataUrl: z.dataUrl });
        toast('Zoomed-in copy added. It’s now the Dex photo', 3500);
        closeLb(); setTimeout(() => openLightbox(species, p.id + '-crop'), 50);
      } catch (err) { toast('Zoom failed: ' + err.message, 4000); btn.disabled = false; btn.textContent = '🔍 Zoom in'; }
    }
    if (a === 'sexM' || a === 'sexF') {
      if (!p.fileId) return toast('Wait for the photo to finish uploading, then tag it');
      const v = a === 'sexM' ? 'M' : 'F';
      const { localData, ...rec } = p;
      await save('Photos', { ...rec, sex: p.sex === v ? '' : v });
      toast(p.sex === v ? 'Sex tag removed' : `Tagged as ${v === 'M' ? 'male ♂' : 'female ♀'}`); closeLb();
    }
    if (a === 'del') {
      if (!confirm('Delete this photo? It will be moved to the Drive trash.')) return;
      await mutate('deletePhoto', { id: p.id }); toast('Photo deleted'); closeLb();
    }
  });
}

export async function celebrate(sp, { xp, newSpecies, newPhoto, oos, img, heard }) {
  const ref = img || (await refImage(sp.name)).thumb;
  const c = document.createElement('div');
  c.className = 'celebrate';
  c.innerHTML = `<div class="box r-${sp.rarity}">
    <div class="ring">${ref ? `<img src="${esc(ref)}" alt="">` : ''}</div>
    <div class="kicker">${heard ? 'New species, heard! 🔊' : newSpecies ? (sp.rarity === 'Legendary' ? 'Legendary find!' : 'New species!') : 'New photo!'}</div>
    <h3>${esc(sp.name)}</h3>
    ${rarityPill(sp.rarity)}
    <div class="xp">+${xp} XP</div>
    ${newSpecies && newPhoto ? '<div class="extra">Seen and photographed in one go 📸</div>' : ''}
    ${heard ? '<div class="extra">Heard-only counts toward your Dex. See it to complete the entry and earn the rest of the XP.</div>' : ''}
    ${oos ? '<div class="extra out-season">Out-of-season bonus +20</div>' : ''}
    <button class="btn primary block" style="margin-top:10px">Nice!</button></div>`;
  document.body.appendChild(c);
  const closeC = trackOverlay(() => c.remove());
  if (navigator.vibrate) navigator.vibrate(sp.rarity === 'Legendary' ? [60, 40, 60, 40, 120] : 40);
  c.addEventListener('click', e => { if (e.target === c || e.target.closest('button')) closeC(); });
}
