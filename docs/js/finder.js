import { note } from './diag.js';
// Bird finder: locates birds in a photo (CenterNet COCO model, on the phone) for auto-zoom and long-press crops.
const SIZE = 512;
let worker = null, seq = 0, backendName = '';
const waiting = new Map();

function getWorker() {
  if (worker) return worker;
  worker = new Worker('finder/finder-worker.js');
  worker.onmessage = ({ data }) => {
    const w = waiting.get(data.id);
    if (!w) return;
    waiting.delete(data.id);
    if (data.backend) backendName = data.backend;
    if (data.message === 'error') w.reject(new Error(data.error)); else w.resolve(data.results);
  };
  worker.onerror = e => { for (const w of waiting.values()) w.reject(new Error(e.message || 'Bird finder failed')); waiting.clear(); worker = null; };
  return worker;
}
function run(tiles) {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    getWorker().postMessage({ id, tiles }, tiles.map(t => t.buffer));
  });
}

/** Decode a Blob/File (or pass through an image/bitmap) into something drawable with its size. */
export async function toDrawable(src) {
  if (src instanceof Blob) {
    try {
      const b = await createImageBitmap(src, { imageOrientation: 'from-image' });
      return { img: b, w: b.width, h: b.height };
    } catch {
      const url = URL.createObjectURL(src);
      const i = await new Promise((res, rej) => { const x = new Image(); x.onload = () => res(x); x.onerror = () => rej(new Error('decode')); x.src = url; });
      return { img: i, w: i.naturalWidth, h: i.naturalHeight };
    }
  }
  if (src.img) return src;
  return { img: src, w: src.naturalWidth || src.width, h: src.naturalHeight || src.height };
}

function tilePixels(d, sx, sy, sw, sh) {
  const c = document.createElement('canvas'); c.width = c.height = SIZE;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(d.img, sx, sy, sw, sh, 0, 0, SIZE, SIZE);
  return g.getImageData(0, 0, SIZE, SIZE).data;
}
const iou = (a, b) => {
  const x = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const y = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const i = x * y; return i / (a.w * a.h + b.w * b.h - i);
};

/**
 * Find birds. Returns boxes in source pixels [{x,y,w,h,score}], best first.
 * Looks at the whole photo, then (if nothing confident) at four overlapping quarters so small, distant birds are found too.
 */
export async function findBirds(src) {
  const d = await toDrawable(src);
  const regions = [[0, 0, d.w, d.h]];
  const found = [];
  const add = (res, [sx, sy, sw, sh]) => res.forEach(b => found.push({ x: sx + b.x * sw, y: sy + b.y * sh, w: b.w * sw, h: b.h * sh, score: b.score }));
  add((await run([tilePixels(d, ...regions[0])]))[0], regions[0]);
  if (!found.some(b => b.score >= 0.4) && Math.max(d.w, d.h) > 900) {
    const tw = d.w * 0.6, th = d.h * 0.6;
    const quads = [[0, 0], [d.w - tw, 0], [0, d.h - th], [d.w - tw, d.h - th]].map(([x, y]) => [x, y, tw, th]);
    const res = await run(quads.map(q => tilePixels(d, ...q)));
    res.forEach((r, i) => add(r, quads[i]));
  }
  found.sort((a, b) => b.score - a.score);
  const keep = [];
  for (const b of found) if (!keep.some(k => iou(k, b) > 0.4)) keep.push(b);
  return keep;
}

/** Crop box (source pixels, 4:3) that makes the bird the main subject, or null if it already fills the photo. */
export function zoomBox(bird, w, h, { fill = 0.62, aspect = 4 / 3, minSide = 640 } = {}) {
  if (!bird) return null;
  if ((bird.w * bird.h) / (w * h) > 0.3) return null;
  let cw = bird.w / fill, ch = bird.h / fill;
  if (cw / ch > aspect) ch = cw / aspect; else cw = ch * aspect;
  const minW = Math.min(w, minSide), minH = minW / aspect;
  if (cw < minW) { cw = minW; ch = minH; }
  if (cw > w) { cw = w; ch = cw / aspect; }
  if (ch > h) { ch = h; cw = ch * aspect; }
  const cx = bird.x + bird.w / 2, cy = bird.y + bird.h / 2;
  const x = Math.min(Math.max(0, cx - cw / 2), w - cw), y = Math.min(Math.max(0, cy - ch / 2), h - ch);
  return { x: Math.round(x), y: Math.round(y), w: Math.round(cw), h: Math.round(ch) };
}

/** Draw part of an image as a JPEG data URL (long side ≤ max). */
export function cropJpeg(d, box, max = 1600, quality = 0.88) {
  const s = Math.min(1, max / Math.max(box.w, box.h));
  const c = document.createElement('canvas');
  c.width = Math.round(box.w * s); c.height = Math.round(box.h * s);
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(d.img, box.x, box.y, box.w, box.h, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', quality);
}

/** One step for the log screen: find the bird and return a sharp zoomed crop from the full-resolution file. */
export async function autoZoom(src) {
  const t0 = performance.now();
  const d = await toDrawable(src);
  let birds;
  try { birds = await findBirds(d); } catch (e) { note('finder', 'Bird finder failed: ' + e.message); throw e; }
  note('finder', `Bird finder: ${birds.length ? 'bird ' + Math.round(birds[0].score * 100) + '%' : 'no bird'} on ${d.w}x${d.h} in ${Math.round(performance.now() - t0)} ms (${backendName || '?'})`);
  const box = birds.length && birds[0].score >= 0.3 ? zoomBox(birds[0], d.w, d.h) : null;
  if (!box) return null;
  return { box, dataUrl: cropJpeg(d, box), score: birds[0].score };
}
