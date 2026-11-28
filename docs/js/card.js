// Birddex cards: an original collectible-card design drawn on <canvas>, so the on-screen card
// and the exported PNG are identical. Shown on a bird's first photo and from its species page.
import { state, api, kv, ownerName, speciesStat } from './store.js';
import { esc, icon, toast, MONTHS, trackOverlay } from './util.js';
import { stopAudio } from './media.js';

const W = 1080, H = 1512;
const RARITY = {
  Common:    { c: '#9a9a9a', d: '#4a4a4a', glow: 'rgba(170,170,170,.5)' },
  Uncommon:  { c: '#3fbf6a', d: '#1b5e33', glow: 'rgba(63,191,106,.6)' },
  Rare:      { c: '#3b8eea', d: '#174a85', glow: 'rgba(59,142,234,.65)' },
  Epic:      { c: '#a36bf0', d: '#4f2a8f', glow: 'rgba(163,107,240,.7)' },
  Legendary: { c: '#ffd23f', d: '#8a6a00', glow: 'rgba(255,210,63,.85)' }
};
const SEASON_LABEL = { 'Year-round': 'Year-round resident', Summer: 'Summer visitor', Winter: 'Winter visitor', Migrant: 'Migrant', Vagrant: 'Rare stray' };

let typesP;
const loadTypes = () => (typesP ||= (Object.keys(state.types || {}).length ? Promise.resolve(state.types) : fetch('data/types.json').then(r => r.json())));

/* ---------- photo source that canvas can export ---------- */
export async function cleanPhotoUrl(photo) {
  if (!photo) return '';
  if (photo.localData) return photo.localData;
  const key = 'pd:' + photo.id;
  const cached = await kv.get(key);
  if (cached) return cached;
  const r = await api('photoData', { id: photo.id });
  await kv.set(key, r.dataUrl);
  return r.dataUrl;
}
const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

/* ---------- drawing helpers ---------- */
function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
function fitText(ctx, text, maxW, size, weight = 800, min = 30) {
  let s = size;
  do { ctx.font = `${weight} ${s}px ${FONT}`; s -= 2; } while (ctx.measureText(text).width > maxW && s > min);
  return s + 2;
}
function wrap(ctx, text, maxW) {
  const words = text.split(' '), lines = [];
  let line = '';
  for (const w of words) {
    const t = line ? line + ' ' + w : w;
    if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}
function spaced(ctx, text, x, y, spacing) {
  for (const ch of text) { ctx.fillText(ch, x, y); x += ctx.measureText(ch).width + spacing; }
}

/** Draw a card. `img` may be null (shows a placeholder). Returns the canvas. */
export async function drawCard(canvas, sp, { img, img2 = null, captured, sexes = null } = {}) {
  const types = await loadTypes();
  const R = RARITY[sp.rarity];
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, W, H);

  // Outer frame: rarity gradient
  const fg = ctx.createLinearGradient(0, 0, W, H);
  fg.addColorStop(0, R.c); fg.addColorStop(.5, R.d); fg.addColorStop(1, R.c);
  rr(ctx, 0, 0, W, H, 56); ctx.fillStyle = fg; ctx.fill();

  // Inner body
  rr(ctx, 26, 26, W - 52, H - 52, 38); ctx.fillStyle = '#121212'; ctx.fill();
  ctx.save(); rr(ctx, 26, 26, W - 52, H - 52, 38); ctx.clip();

  // Header band with original arc ornament
  const hg = ctx.createLinearGradient(0, 26, 0, 330);
  hg.addColorStop(0, '#050505'); hg.addColorStop(1, '#1d1d1d');
  ctx.fillStyle = hg; ctx.fillRect(26, 26, W - 52, 330);
  ctx.strokeStyle = 'rgba(255,122,26,.16)'; ctx.lineWidth = 3;
  for (let r = 90; r < 520; r += 44) { ctx.beginPath(); ctx.arc(W - 60, 60, r, 0, Math.PI * 2); ctx.stroke(); }
  ctx.fillStyle = '#ff7a1a'; ctx.fillRect(26, 352, W - 52, 8);

  // Header text
  ctx.fillStyle = '#ff7a1a'; ctx.font = `800 28px ${FONT}`; ctx.textBaseline = 'alphabetic';
  spaced(ctx, 'BIRDDEX · GWINNETT CO.', 78, 98, 4);
  // rarity pill
  ctx.font = `800 30px ${FONT}`;
  const rl = sp.rarity.toUpperCase(), rw = ctx.measureText(rl).width + 86;
  rr(ctx, W - 78 - rw, 60, rw, 54, 27); ctx.fillStyle = R.c; ctx.fill();
  ctx.fillStyle = sp.rarity === 'Legendary' || sp.rarity === 'Common' ? '#0a0a0a' : '#fff';
  ctx.save(); ctx.translate(W - 78 - rw + 36, 87); ctx.rotate(Math.PI / 4); ctx.fillRect(-9, -9, 18, 18); ctx.restore();
  ctx.fillText(rl, W - 78 - rw + 60, 98);

  // Number + name
  ctx.fillStyle = '#ffffff'; ctx.font = `900 132px ${FONT}`;
  const num = 'No. ' + String(sp.n).padStart(3, '0');
  ctx.fillText(num, 72, 232);
  ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.font = `700 34px ${FONT}`;
  ctx.fillText(`of ${state.species.length}`, 72 + measureBig(ctx, num) + 18, 232);
  const ns = fitText(ctx, sp.name, W - 150, 74, 800, 40);
  ctx.fillStyle = '#ff8a33'; ctx.font = `800 ${ns}px ${FONT}`;
  ctx.fillText(sp.name, 74, 318);

  // Photo window with rarity glow
  const px = 70, py = 392, pw = W - 140, ph = 600;
  ctx.save();
  ctx.shadowColor = R.glow; ctx.shadowBlur = 40;
  rr(ctx, px - 10, py - 10, pw + 20, ph + 20, 36); ctx.fillStyle = R.c; ctx.fill();
  ctx.restore();
  ctx.save(); rr(ctx, px, py, pw, ph, 28); ctx.clip();
  ctx.fillStyle = '#1e1e1e'; ctx.fillRect(px, py, pw, ph);
  const cover = (im, x, w) => {
    const sc = Math.max(w / im.width, ph / im.height);
    const iw = im.width * sc, ih = im.height * sc;
    ctx.save(); ctx.beginPath(); ctx.rect(x, py, w, ph); ctx.clip();
    ctx.drawImage(im, x + (w - iw) / 2, py + (ph - ih) / 2, iw, ih); ctx.restore();
  };
  if (img && img2) {
    const half = pw / 2;
    cover(img, px, half); cover(img2, px + half, half);
    ctx.fillStyle = '#ff7a1a'; ctx.fillRect(px + half - 3, py, 6, ph);
    for (const [sym, x] of [['♂', px + 22], ['♀', px + half + 22]]) {
      rr(ctx, x, py + 20, 62, 62, 18); ctx.fillStyle = 'rgba(15,22,18,.72)'; ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = `900 48px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText(sym, x + 31, py + 68); ctx.textAlign = 'left';
    }
  } else if (img) {
    cover(img, px, pw);
  } else {
    ctx.fillStyle = '#6b6b6b'; ctx.font = `700 40px ${FONT}`; ctx.textAlign = 'center';
    ctx.fillText('Photo loading…', px + pw / 2, py + ph / 2); ctx.textAlign = 'left';
  }
  if (sp.rarity === 'Legendary' || sp.rarity === 'Epic') {
    const sh = ctx.createLinearGradient(px, py, px + pw, py + ph);
    sh.addColorStop(0.35, 'rgba(255,255,255,0)'); sh.addColorStop(0.5, sp.rarity === 'Legendary' ? 'rgba(255,230,150,.28)' : 'rgba(220,190,255,.22)'); sh.addColorStop(0.65, 'rgba(255,255,255,0)');
    ctx.fillStyle = sh; ctx.fillRect(px, py, pw, ph);
  }
  ctx.restore();

  // "Captured" label on the photo
  if (captured) {
    ctx.font = `800 30px ${FONT}`;
    const label = 'CAPTURED  ' + captured.toUpperCase();
    const lw = ctx.measureText(label).width + 48;
    rr(ctx, px + pw - lw - 20, py + ph - 72, lw, 52, 26); ctx.fillStyle = 'rgba(15,22,18,.72)'; ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(label, px + pw - lw + 4, py + ph - 35);
  }

  // Type badges (shrink to fit one row)
  const typeList = (sp.types || []).map(t => types[t]).filter(Boolean);
  let bs = 34;
  const badgeW = size => { ctx.font = `800 ${size}px ${FONT}`; return typeList.reduce((a, T) => a + ctx.measureText(T.label.toUpperCase()).width + size * 3 + 16, 0); };
  const room = W - 140 - (sp.dimorphic ? 170 : 0);
  while (badgeW(bs) > room && bs > 20) bs -= 2;
  let tx = 70; const ty = 1030, bh = Math.round(bs * 1.95);
  for (const T of typeList) {
    ctx.font = `800 ${bs}px ${FONT}`;
    const label = T.label.toUpperCase();
    const w = ctx.measureText(label).width + bs * 3;
    rr(ctx, tx, ty, w, bh, bh / 2); ctx.fillStyle = T.color; ctx.fill();
    ctx.font = `${Math.round(bs * 1.15)}px ${FONT}`; ctx.fillText(T.icon, tx + bs * 0.55, ty + bh * 0.71);
    ctx.font = `800 ${bs}px ${FONT}`; ctx.fillStyle = '#fff'; ctx.fillText(label, tx + bs * 2.2, ty + bh * 0.69);
    tx += w + 16;
  }

  // Male / female capture marks for species where they look different
  if (sexes && sexes.dimorphic) {
    let mx = W - 70 - 66;
    for (const [sym, on] of [['♀', sexes.female], ['♂', sexes.male]]) {
      ctx.beginPath(); ctx.arc(mx + 33, ty + 33, 31, 0, Math.PI * 2);
      ctx.fillStyle = on ? '#ff7a1a' : '#202020'; ctx.fill();
      ctx.lineWidth = 4; ctx.strokeStyle = on ? '#ff7a1a' : '#3a3a3a'; ctx.stroke();
      ctx.fillStyle = on ? '#0a0a0a' : '#6b6b6b'; ctx.font = `900 46px ${FONT}`; ctx.textAlign = 'center';
      ctx.fillText(sym, mx + 33, ty + 49); ctx.textAlign = 'left';
      mx -= 78;
    }
  }

  // Field note
  const fx = 70, fy = 1124, fw = W - 140, fh = 252;
  rr(ctx, fx, fy, fw, fh, 26); ctx.fillStyle = '#1c1c1c'; ctx.fill();
  ctx.fillStyle = R.c; rr(ctx, fx, fy, 12, fh, 6); ctx.fill();
  ctx.fillStyle = '#ff7a1a'; ctx.font = `800 24px ${FONT}`; spaced(ctx, 'FIELD NOTE', fx + 40, fy + 50, 3);
  let fs = 44, lines;
  do { ctx.font = `500 ${fs}px ${FONT}`; lines = wrap(ctx, sp.fact || '', fw - 80); fs -= 2; } while (lines.length * (fs + 14) > fh - 80 && fs > 24);
  ctx.fillStyle = '#ededed';
  lines.forEach((l, i) => ctx.fillText(l, fx + 40, fy + 102 + i * (fs + 14)));

  // Footer
  ctx.fillStyle = '#8c8c8c'; ctx.font = `700 28px ${FONT}`;
  ctx.fillText(`${ownerName()}’s Birddex`, 72, H - 66);
  ctx.textAlign = 'right';
  ctx.fillText(`${sp.scope} · ${SEASON_LABEL[sp.season] || sp.season}`, W - 72, H - 66);
  ctx.textAlign = 'left';
  ctx.restore();
  return canvas;
}
function measureBig(ctx, text) { const f = ctx.font; ctx.font = `900 132px ${FONT}`; const w = ctx.measureText(text).width; ctx.font = f; return w; }
function spacedRight(ctx, text, right, y, spacing) {
  ctx.textAlign = 'left';
  let w = 0; for (const ch of text) w += ctx.measureText(ch).width + spacing;
  spaced(ctx, text, right - w + spacing, y, spacing);
  ctx.textAlign = 'right';
}

/** The card back, shown before the flip. */
function drawBack(canvas, sp) {
  const R = RARITY[sp.rarity];
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const fg = ctx.createLinearGradient(0, 0, W, H);
  fg.addColorStop(0, R.c); fg.addColorStop(1, R.d);
  rr(ctx, 0, 0, W, H, 56); ctx.fillStyle = fg; ctx.fill();
  rr(ctx, 26, 26, W - 52, H - 52, 38); ctx.fillStyle = '#0a0a0a'; ctx.fill();
  ctx.save(); rr(ctx, 26, 26, W - 52, H - 52, 38); ctx.clip();
  ctx.strokeStyle = 'rgba(255,122,26,.2)'; ctx.lineWidth = 4;
  for (let r = 60; r < 900; r += 56) { ctx.beginPath(); ctx.arc(W / 2, H / 2, r, 0, Math.PI * 2); ctx.stroke(); }
  ctx.restore();
  ctx.beginPath(); ctx.arc(W / 2, H / 2 - 40, 190, 0, Math.PI * 2); ctx.fillStyle = '#ff7a1a'; ctx.fill();
  ctx.lineWidth = 12; ctx.strokeStyle = '#ffb36b'; ctx.stroke();
  // simple original bird emblem
  ctx.fillStyle = '#0a0a0a';
  ctx.beginPath(); ctx.ellipse(W / 2 - 20, H / 2 - 10, 105, 80, -0.2, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(W / 2 + 60, H / 2 - 105, 58, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(W / 2 + 110, H / 2 - 120); ctx.lineTo(W / 2 + 165, H / 2 - 100); ctx.lineTo(W / 2 + 110, H / 2 - 84); ctx.fillStyle = '#ffd23f'; ctx.fill();
  ctx.beginPath(); ctx.arc(W / 2 + 74, H / 2 - 114, 10, 0, Math.PI * 2); ctx.fillStyle = '#ff7a1a'; ctx.fill();
  ctx.fillStyle = '#ff7a1a'; ctx.font = `900 92px ${FONT}`; ctx.textAlign = 'center';
  ctx.fillText('BIRDDEX', W / 2, H / 2 + 290);
  ctx.font = `700 34px ${FONT}`; ctx.fillStyle = 'rgba(255,255,255,.65)';
  ctx.fillText('New card unlocked', W / 2, H / 2 + 350);
  ctx.textAlign = 'left';
}

function capturedDate(sp) {
  const ph = [...speciesStat(sp.name).photos].sort((a, b) => (a.takenAt || a.createdAt || '').localeCompare(b.takenAt || b.createdAt || ''))[0];
  const s = ph?.takenAt || ph?.createdAt;
  if (!s) return '';
  const d = new Date(s.length === 16 ? s + ':00' : s);
  return isNaN(d) ? '' : `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

/** Open the card overlay. reveal=true plays the flip; photo overrides the cover photo (for a just-taken shot). */
export async function openCard(sp, { reveal = false, photo = null, xp = 0, extra = '' } = {}) {
  stopAudio();
  const ov = document.createElement('div');
  ov.className = 'card-overlay';
  ov.innerHTML = `
    <div class="card-stage ${reveal ? 'reveal' : 'shown'} r-${sp.rarity}">
      <div class="card-flip">
        <canvas class="card-face front" aria-label="Birddex card for ${esc(sp.name)}"></canvas>
        <canvas class="card-face back"></canvas>
      </div>
      <div class="card-burst"></div>
    </div>
    ${xp ? `<div class="card-xp">${extra ? esc(extra) + ' · ' : ''}+${xp} XP</div>` : ''}
    <div class="card-actions">
      <button class="btn" data-a="share">${icon.ext} Share</button>
      <button class="btn" data-a="save">Save image</button>
      <button class="btn primary" data-a="close">Done</button>
    </div>`;
  document.body.appendChild(ov);
  const close = trackOverlay(() => { ov.remove(); document.body.style.overflow = ''; });
  document.body.style.overflow = 'hidden';
  const front = ov.querySelector('.front'), back = ov.querySelector('.back');
  drawBack(back, sp);
  const g = speciesStat(sp.name);
  const sexes = { dimorphic: !!sp.dimorphic, male: g.male || photo?.sex === 'M', female: g.female || photo?.sex === 'F' };
  let p = photo || g.cover, p2 = null;
  if (sp.dimorphic) {
    const m = photo?.sex === 'M' ? photo : g.malePhoto, f = photo?.sex === 'F' ? photo : g.femalePhoto;
    if (m && f) { p = m; p2 = f; }
  }
  const captured = photo?.takenAt ? fmtCaptured(photo.takenAt) : capturedDate(sp);
  await drawCard(front, sp, { img: null, captured, sexes });
  let exportable = false;
  try {
    const src = await cleanPhotoUrl(p);
    const src2 = p2 ? await cleanPhotoUrl(p2) : '';
    if (src) { await drawCard(front, sp, { img: await loadImg(src), img2: src2 ? await loadImg(src2) : null, captured, sexes }); exportable = true; }
  } catch (e) {
    // Fall back to Drive thumbnail for display only (can't be exported without the backend)
    try {
      if (p?.fileId) {
        const i = await loadImg(`https://drive.google.com/thumbnail?id=${encodeURIComponent(p.fileId)}&sz=w1600`);
        await drawCard(front, sp, { img: i, captured, sexes });
      }
    } catch { /* placeholder stays */ }
  }
  if (reveal) {
    setTimeout(() => ov.querySelector('.card-stage').classList.add('flipped'), 650);
    if (navigator.vibrate) setTimeout(() => navigator.vibrate(sp.rarity === 'Legendary' ? [60, 40, 60, 40, 140] : 50), 900);
  }

  const fileName = `birddex-${String(sp.n).padStart(3, '0')}-${sp.name.toLowerCase().replace(/[^a-z]+/g, '-')}.png`;
  const blob = () => new Promise((res, rej) => {
    if (!exportable) return rej(new Error('Connect to the backend to export this card'));
    try { front.toBlob(b => (b ? res(b) : rej(new Error('Could not create image'))), 'image/png'); } catch (e) { rej(e); }
  });
  ov.addEventListener('click', async e => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (e.target === ov || a === 'close') return close();
    if (a === 'save' || a === 'share') {
      try {
        const b = await blob();
        const file = new File([b], fileName, { type: 'image/png' });
        if (a === 'share' && navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: `${sp.name} — Birddex No. ${String(sp.n).padStart(3, '0')}` }).catch(() => {});
        } else {
          const url = URL.createObjectURL(b);
          const link = document.createElement('a');
          link.href = url; link.download = fileName; link.click();
          setTimeout(() => URL.revokeObjectURL(url), 4000);
          if (a === 'share') toast('Sharing isn’t supported here, so the image was downloaded');
        }
      } catch (err) { toast(err.message); }
    }
  });
}
function fmtCaptured(s) {
  const d = new Date(s.length === 16 ? s + ':00' : s);
  return isNaN(d) ? '' : `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}
