// Long-press crop: snap a box around the bird he pressed, let him adjust it, save the crop to the phone.
import { esc, icon, toast, trackOverlay } from './util.js';
import { findBirds, cropJpeg } from './finder.js';
import { cleanPhotoUrl } from './card.js';

const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Couldn’t load the photo')); i.src = src; });

/** Attach long-press to an <img>; calls fn({x,y}) with the press point as 0..1 of the image. */
export function onLongPress(img, fn, ms = 550) {
  let timer = null, start = null;
  const cancel = () => { clearTimeout(timer); timer = null; };
  img.addEventListener('contextmenu', e => e.preventDefault());
  img.addEventListener('pointerdown', e => {
    start = { x: e.clientX, y: e.clientY };
    cancel();
    timer = setTimeout(() => {
      timer = null;
      const r = img.getBoundingClientRect();
      navigator.vibrate?.(30);
      fn({ x: (start.x - r.left) / r.width, y: (start.y - r.top) / r.height });
    }, ms);
  });
  img.addEventListener('pointermove', e => { if (timer && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 12) cancel(); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => img.addEventListener(t, cancel));
}

/** Pick the bird under (or nearest to) the press; otherwise a box centred on the press. Pixels of the image. */
export function boxForPress(birds, px, py, w, h) {
  const inside = birds.filter(b => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h);
  let b = inside.sort((a, c) => c.score - a.score)[0];
  if (!b && birds.length) {
    const d = q => Math.hypot(q.x + q.w / 2 - px, q.y + q.h / 2 - py);
    const near = [...birds].sort((a, c) => d(a) - d(c))[0];
    if (d(near) < Math.max(near.w, near.h)) b = near;
  }
  let box;
  if (b) {
    const pad = 0.12 * Math.max(b.w, b.h);
    box = { x: b.x - pad, y: b.y - pad, w: b.w + 2 * pad, h: b.h + 2 * pad };
  } else {
    const s = 0.3 * Math.min(w, h);
    box = { x: px - s / 2, y: py - s / 2, w: s, h: s };
  }
  box.x = Math.max(0, box.x); box.y = Math.max(0, box.y);
  box.w = Math.min(w - box.x, box.w); box.h = Math.min(h - box.y, box.h);
  return { box, found: !!b };
}

export async function openCropper(species, photo, press) {
  const wrap = document.createElement('div');
  wrap.className = 'cropper';
  wrap.innerHTML = `<div class="crop-stage"><div class="crop-msg">Finding the bird…</div></div>
    <div class="lb-bar"><div class="grow small" id="cropHint" style="opacity:.8">Drag the box or its corners to adjust.</div>
      <button class="btn" data-a="cancel">Cancel</button>
      <button class="btn" data-a="share" hidden>Share</button>
      <button class="btn primary" data-a="save" disabled>${icon.download || ''} Save to phone</button></div>`;
  document.body.appendChild(wrap);
  let fit = () => {};
  const close = trackOverlay(() => { wrap.remove(); window.removeEventListener('resize', fit); });
  wrap.addEventListener('click', e => { if (e.target.closest('[data-a="cancel"]')) close(); });

  let img;
  try { img = await loadImg(await cleanPhotoUrl(photo)); } catch (e) { toast(e.message); close(); return; }
  const w = img.naturalWidth, h = img.naturalHeight;
  let birds = [];
  try { birds = await findBirds(img); } catch (e) { console.warn('Bird finder', e); }
  const { box, found } = boxForPress(birds, press.x * w, press.y * h, w, h);
  if (!wrap.isConnected) return;

  const stage = wrap.querySelector('.crop-stage');
  stage.innerHTML = `<div class="crop-frame"><img alt="${esc(species)}" draggable="false"><div class="crop-box"><i data-h="nw"></i><i data-h="ne"></i><i data-h="sw"></i><i data-h="se"></i></div></div>`;
  const frame = stage.querySelector('.crop-frame'), view = frame.querySelector('img'), cb = frame.querySelector('.crop-box');
  view.src = img.src;
  if (!found) wrap.querySelector('#cropHint').textContent = 'Couldn’t spot a bird there, so drag the box over it.';
  fit = () => {
    const sw = stage.clientWidth - 28, sh = stage.clientHeight - 28, s = Math.min(sw / w, sh / h);
    frame.style.width = w * s + 'px'; frame.style.height = h * s + 'px';
  };
  const draw = () => {
    Object.assign(cb.style, { left: (box.x / w) * 100 + '%', top: (box.y / h) * 100 + '%', width: (box.w / w) * 100 + '%', height: (box.h / h) * 100 + '%' });
  };
  fit(); draw();
  window.addEventListener('resize', fit);

  // drag to move, corner handles to resize
  let drag = null;
  cb.addEventListener('pointerdown', e => {
    e.preventDefault(); cb.setPointerCapture(e.pointerId);
    drag = { h: e.target.dataset.h || 'move', x: e.clientX, y: e.clientY, b: { ...box }, s: w / frame.clientWidth };
  });
  cb.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = (e.clientX - drag.x) * drag.s, dy = (e.clientY - drag.y) * drag.s, b = drag.b, min = Math.min(w, h) * 0.05;
    if (drag.h === 'move') {
      box.x = Math.min(Math.max(0, b.x + dx), w - b.w); box.y = Math.min(Math.max(0, b.y + dy), h - b.h);
    } else {
      let x1 = b.x, y1 = b.y, x2 = b.x + b.w, y2 = b.y + b.h;
      if (drag.h.includes('w')) x1 = Math.min(Math.max(0, x1 + dx), x2 - min);
      if (drag.h.includes('e')) x2 = Math.max(Math.min(w, x2 + dx), x1 + min);
      if (drag.h.includes('n')) y1 = Math.min(Math.max(0, y1 + dy), y2 - min);
      if (drag.h.includes('s')) y2 = Math.max(Math.min(h, y2 + dy), y1 + min);
      Object.assign(box, { x: x1, y: y1, w: x2 - x1, h: y2 - y1 });
    }
    draw();
  });
  ['pointerup', 'pointercancel'].forEach(t => cb.addEventListener(t, () => (drag = null)));

  const fileName = `${species} crop ${(photo.takenAt || '').slice(0, 10) || 'photo'}.jpg`.replace(/[\\/:*?"<>|]/g, '');
  const makeBlob = async () => {
    const r = { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.w), h: Math.round(box.h) };
    return (await fetch(cropJpeg({ img, w, h }, r, 2400, 0.92))).blob();
  };
  const saveBtn = wrap.querySelector('[data-a="save"]'), shareBtn = wrap.querySelector('[data-a="share"]');
  saveBtn.disabled = false;
  saveBtn.addEventListener('click', async () => {
    const url = URL.createObjectURL(await makeBlob());
    const a = Object.assign(document.createElement('a'), { href: url, download: fileName });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast('Saved to your phone’s Downloads', 3000);
  });
  if (navigator.canShare?.({ files: [new File([new Blob()], 'x.jpg', { type: 'image/jpeg' })] })) {
    shareBtn.hidden = false;
    shareBtn.addEventListener('click', async () => {
      const file = new File([await makeBlob()], fileName, { type: 'image/jpeg' });
      try { await navigator.share({ files: [file], title: species }); } catch { /* cancelled */ }
    });
  }
  return close;
}
