import { esc, icon } from '../util.js';
import { speciesStat, nowFreq } from '../store.js';
import { photoTag } from '../media.js';

export const pad3 = n => String(n).padStart(3, '0');

/** <img> for a bird: his cover photo if he has one, otherwise a lazy Wikipedia reference image. */
export function birdImg(name, size = 'thumb') {
  const g = speciesStat(name);
  if (g.cover) return photoTag(g.cover, size === 'big' ? 1600 : 500, `alt="${esc(name)}"`);
  return `<img data-ref="${esc(name)}" data-size="${size}" alt="${esc(name)}" class="pending"><div class="ph">${icon.bird}</div>`;
}

export function dexCard(sp, { showLikely = false } = {}) {
  const g = speciesStat(sp.name);
  const likely = showLikely && !g.seen && nowFreq(sp).f >= 0.1;
  return `<a class="dex-card r-${sp.rarity} ${g.seen ? 'seen' : 'unseen'} ${g.heardOnly ? 'heard-only' : ''} ${sp.rarity === 'Legendary' ? 'legendary' : ''}" href="#/bird/${sp.n}">
    <div class="img">${birdImg(sp.name)}
      <span class="num">#${pad3(sp.n)}</span>
      <span class="status">${g.heardOnly ? '<i class="heard" title="Heard only">🔊</i>' : ''}${g.complete ? `<i title="Complete">${icon.check}</i>` : ''}${g.photographed ? `<i class="cam" title="Photographed">${icon.camera}</i>` : ''}</span>
      ${sp.dimorphic && g.sawIt ? `<span class="sexes"><b class="${g.male ? 'on' : ''}" title="Male">♂</b><b class="${g.female ? 'on' : ''}" title="Female">♀</b></span>` : ''}
      ${likely ? '<span class="likely-tag">Likely now</span>' : ''}
    </div>
    <div class="nm"><span class="gem"></span><span>${esc(sp.name)}</span></div>
  </a>`;
}

export const rarityPill = r => `<span class="pill rarity r-${r}"><span class="gem"></span>${r}</span>`;

export function thumb(name) {
  return `<div class="thumb">${birdImg(name)}</div>`;
}
