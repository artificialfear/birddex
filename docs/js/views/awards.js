import { esc, icon, fmtDate } from '../util.js';
import { xpSummary, levelFor, speciesStat } from '../store.js';
import { achievements, challengeFor, challengeHistory } from '../awards.js';
import { hydrateImages } from '../media.js';

export function render() {
  const { xp } = xpSummary();
  const lv = levelFor(xp);
  const ach = achievements();
  const got = ach.filter(a => a.got);
  const ch = challengeFor();
  const hist = challengeHistory().filter(h => h.label !== ch.label);
  const daysLeft = Math.ceil((ch.end - new Date()) / 86400000);

  return `
  <div class="card level-card">
    <div class="level-badge">${lv.level}</div>
    <div class="grow">
      <div style="font-weight:800;font-size:18px">${lv.title}</div>
      <div class="small muted">${xp.toLocaleString()} XP · ${(lv.next - xp).toLocaleString()} to level ${lv.level + 1}</div>
      <div class="bar" style="margin-top:8px"><i style="width:${(lv.pct * 100).toFixed(1)}%"></i></div>
    </div>
  </div>
  <div class="tiny muted" style="margin:-6px 4px 14px">XP: new species 10 / 25 / 50 / 100 / 250 by rarity · first photo +half · both sexes +half · each sighting +1 · out-of-season +20 · Bird of the Day +15</div>

  <div class="card">
    <div class="row"><div class="grow"><div class="small muted" style="font-weight:700;text-transform:uppercase;letter-spacing:.06em">Seasonal challenge</div>
      <h2 style="margin:2px 0 0;font-size:18px">${esc(ch.label)}</h2></div>
      <div style="text-align:right"><div style="font-size:24px;font-weight:800">${ch.done}<span class="muted" style="font-size:14px">/${ch.goal}</span></div><div class="tiny muted">${daysLeft} days left</div></div></div>
    <div class="bar" style="margin-top:10px"><i style="width:${Math.min(100, (ch.done / ch.goal) * 100)}%"></i></div>
    <p class="small muted" style="margin:10px 0 0">${ch.complete ? '🏅 Challenge complete! Find all 10 for bragging rights.' : `Spot ${ch.goal} of these ${ch.season.toLowerCase()} specialties before the season ends.`}</p>
    <div class="challenge-list">${ch.targets.map(sp => `<a href="#/bird/${sp.n}"><span class="ck ${ch.found.has(sp.name) ? 'on' : ''}">${ch.found.has(sp.name) ? icon.check : ''}</span><span>${esc(sp.name)}${speciesStat(sp.name).seen ? '' : ' <span class="tiny" style="color:var(--accent);font-weight:700">NEW</span>'}</span></a>`).join('')}</div>
  </div>
  ${hist.length ? `<div class="chips">${hist.map(h => `<span class="chip ${h.complete ? 'on' : ''}">${h.complete ? '🏅' : '·'} ${esc(h.label)} ${h.done}/${h.goal}</span>`).join('')}</div>` : ''}

  <div class="section-title">Achievements <span class="small muted">${got.length} / ${ach.length}</span></div>
  <div class="ach-grid">${[...got, ...ach.filter(a => !a.got).sort((a, b) => b.value / b.goal - a.value / a.goal)].map(a => `
    <div class="ach ${a.got ? 'got' : ''}"><div class="ic">${a.icon}</div><b>${esc(a.title)}</b><div class="small muted">${esc(a.desc)}</div>
    ${a.got ? '' : `<div class="bar"><i style="width:${(a.value / a.goal) * 100}%"></i></div><div class="tiny muted" style="margin-top:4px">${a.value} / ${a.goal}</div>`}</div>`).join('')}</div>`;
}

export function mount(root) { hydrateImages(root); }
