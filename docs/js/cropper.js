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
    <div class="lb-bar"><div class="grow small" id="cropHint" style="opacity:.8">Drag the box or its corners to adjust. Pinch to zoom.</div>
      <button class="btn" data-a="cancel">Cancel</button>
      <button class="btn" data-a="fit" title="Show the whole photo">Whole photo</button>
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
  const frame = stage.querySelector('.crop-frame'), pic = frame.querySelector('img'), cb = frame.querySelector('.crop-box');
  pic.src = img.src;
  if (!found) wrap.querySelector('#cropHint').textContent = 'Couldn’t spot a bird there, so drag the box over it.';
  // View: the photo is fitted to the screen (base scale), then zoomed/panned with view.z / view.tx / view.ty.
  const view = { base: 1, z: 1, tx: 0, ty: 0 };
  const apply = () => {
    const sw = stage.clientWidth, sh = stage.clientHeight, fw = w * view.base * view.z, fh = h * view.base * view.z;
    // keep the photo from being dragged off screen
    view.tx = fw <= sw ? (sw - fw) / 2 : Math.min(0, Math.max(sw - fw, view.tx));
    view.ty = fh <= sh ? (sh - fh) / 2 : Math.min(0, Math.max(sh - fh, view.ty));
    frame.style.transform = `translate(${view.tx}px, ${view.ty}px) scale(${view.z})`;
    frame.style.setProperty('--z', view.z);
  };
  const zoomAt = (z, cx, cy) => { // cx, cy: stage coordinates that stay put
    z = Math.min(10, Math.max(1, z));
    view.tx = cx - (cx - view.tx) * (z / view.z); view.ty = cy - (cy - view.ty) * (z / view.z); view.z = z; apply();
  };
  const focusBox = () => { // zoom so the box fills about half the screen, centred on it
    const sw = stage.clientWidth, sh = stage.clientHeight;
    view.z = Math.min(6, Math.max(1, 0.5 * Math.min(sw / (box.w * view.base), sh / (box.h * view.base))));
    view.tx = sw / 2 - (box.x + box.w / 2) * view.base * view.z; view.ty = sh / 2 - (box.y + box.h / 2) * view.base * view.z; apply();
  };
  fit = () => {
    view.base = Math.min(stage.clientWidth / w, stage.clientHeight / h);
    frame.style.width = w * view.base + 'px'; frame.style.height = h * view.base + 'px';
    apply();
  };
  const draw = () => {
    Object.assign(cb.style, { left: (box.x / w) * 100 + '%', top: (box.y / h) * 100 + '%', width: (box.w / w) * 100 + '%', height: (box.h / h) * 100 + '%' });
  };
  fit(); draw(); focusBox();
  window.addEventListener('resize', fit);
  wrap.addEventListener('click', e => { if (e.target.closest('[data-a="fit"]')) { view.z = 1; apply(); } if (e.target.closest('[data-a="focus"]')) focusBox(); });

  // Pinch to zoom and one-finger pan, anywhere outside the box
  const pts = new Map();
  let gesture = null;
  const rel = e => { const r = stage.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  stage.addEventListener('pointerdown', e => {
    if (e.target.closest('.crop-box')) return;
    try { stage.setPointerCapture(e.pointerId); } catch { /* synthetic or already-released pointer */ }
    pts.set(e.pointerId, rel(e));
    const p = [...pts.values()];
    gesture = p.length >= 2
      ? { kind: 'pinch', d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), z: view.z }
      : { kind: 'pan', x: p[0].x, y: p[0].y, tx: view.tx, ty: view.ty };
  });
  stage.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId) || !gesture) return;
    pts.set(e.pointerId, rel(e));
    const p = [...pts.values()];
    if (gesture.kind === 'pinch' && p.length >= 2) {
      const d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
      zoomAt(gesture.z * d / gesture.d, (p[0].x + p[1].x) / 2, (p[0].y + p[1].y) / 2);
    } else if (gesture.kind === 'pan') {
      view.tx = gesture.tx + p[0].x - gesture.x; view.ty = gesture.ty + p[0].y - gesture.y; apply();
    }
  });
  const lift = e => {
    pts.delete(e.pointerId);
    const p = [...pts.values()];
    gesture = p.length === 1 ? { kind: 'pan', x: p[0].x, y: p[0].y, tx: view.tx, ty: view.ty } : null;
  };
  ['pointerup', 'pointercancel'].forEach(t => stage.addEventListener(t, lift));
  stage.addEventListener('wheel', e => { e.preventDefault(); const p = rel(e); zoomAt(view.z * (e.deltaY < 0 ? 1.15 : 1 / 1.15), p.x, p.y); }, { passive: false });

  // drag to move, corner handles to resize
  let drag = null;
  cb.addEventListener('pointerdown', e => {
    e.preventDefault(); try { cb.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    drag = { h: e.target.dataset.h || 'move', x: e.clientX, y: e.clientY, b: { ...box }, s: w / frame.getBoundingClientRect().width };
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
