// Achievements and seasonal challenges, all computed from the sighting log.
import { state, stats, isOutOfSeason, scopeList } from './store.js';
import { dayKey, seasonOf, seasonWindow } from './util.js';
import { xpSummary } from './store.js';

const WOODPECKERS = ['Red-bellied Woodpecker', 'Downy Woodpecker', 'Hairy Woodpecker', 'Pileated Woodpecker', 'Northern Flicker', 'Yellow-bellied Sapsucker', 'Red-headed Woodpecker'];
const OWLS = ['Barred Owl', 'Eastern Screech-Owl', 'Great Horned Owl'];
const WINTER_HUMMERS = ['Rufous Hummingbird', 'Calliope Hummingbird', "Allen's Hummingbird", "Anna's Hummingbird"];

function ctx() {
  const st = stats();
  const seen = [...st].filter(([, g]) => g.seen).map(([n]) => n);
  const photo = [...st].filter(([, g]) => g.photographed).map(([n]) => n);
  const seenSet = new Set(seen);
  const sp = n => state.byName.get(n);
  const perDay = new Map();
  for (const s of state.Sightings) {
    const k = dayKey(s.ts);
    if (!perDay.has(k)) perDay.set(k, new Set());
    perDay.get(k).add(s.species);
  }
  const bestDay = Math.max(0, ...[...perDay.values()].map(x => x.size));
  const seasons = new Set(state.Sightings.map(s => seasonOf(new Date(s.ts))));
  const outOfSeason = state.Sightings.some(s => sp(s.species) && isOutOfSeason(sp(s.species), new Date(s.ts)));
  const countGroup = g => seen.filter(n => sp(n)?.group === g).length;
  const countRarity = r => seen.filter(n => sp(n)?.rarity === r).length;
  const backyardSeen = scopeList('Backyard').filter(s => seenSet.has(s.name)).length;
  const commonBackyard = scopeList('Backyard').filter(s => s.rarity === 'Common');
  const pairs = [...st].filter(([, g]) => g.dimorphic && g.male && g.female).length;
  const yard = scopeList('Backyard');
  const yardComplete = yard.filter(s => st.get(s.name)?.complete).length;
  const botdDays = xpSummary().botdDays || 0;
  return { seen, photo, seenSet, perDay, bestDay, seasons, outOfSeason, countGroup, countRarity, backyardSeen, commonBackyard, pairs, yardComplete, yardTotal: yard.length, botdDays };
}

const ladder = (id, icon, names, values, get, unit) => values.map((v, i) => ({
  id: `${id}-${v}`, icon, title: names[i], desc: `${unit.replace('{n}', v)}`, goal: v, progress: get
}));

export function achievements() {
  const c = ctx();
  const list = [
    { id: 'first', icon: '🐣', title: 'First Flight', desc: 'Log your first bird', goal: 1, progress: () => c.seen.length },
    ...ladder('species', '📋', ['Getting Started', 'Quarter Century', 'Half Century', 'Seventy-Five', 'The Hundred Club', 'Big Lister', 'Double Century'], [10, 25, 50, 75, 100, 150, 200], () => c.seen.length, 'See {n} species'),
    ...ladder('yard', '🏡', ['Yard Regulars', 'Yard Half-Dex', 'Yard Ninety'], [25, 55, 90], () => c.backyardSeen, 'See {n} Backyard species'),
    { id: 'yard-commons', icon: '✅', title: 'Common Ground', desc: 'See every Common Backyard bird', goal: c.commonBackyard.length, progress: () => c.commonBackyard.filter(s => c.seenSet.has(s.name)).length },
    ...ladder('photo', '📸', ['Shutterbug', 'Portfolio', 'Gallery Wall', 'Photo Dex'], [1, 10, 25, 50], () => c.photo.length, 'Photograph {n} species'),
    { id: 'rare', icon: '💎', title: 'Rare Find', desc: 'See a Rare bird', goal: 1, progress: () => c.countRarity('Rare') },
    { id: 'epic', icon: '🔮', title: 'Epic Find', desc: 'See an Epic bird', goal: 1, progress: () => c.countRarity('Epic') },
    { id: 'legendary', icon: '👑', title: 'Legendary!', desc: 'See a Legendary bird', goal: 1, progress: () => c.countRarity('Legendary') },
    { id: 'woodpeckers', icon: '🪵', title: 'Knock Knock', desc: 'See all 7 local woodpeckers', goal: 7, progress: () => WOODPECKERS.filter(n => c.seenSet.has(n)).length },
    { id: 'owls', icon: '🦉', title: 'Night Shift', desc: 'Find all 3 backyard owls', goal: 3, progress: () => OWLS.filter(n => c.seenSet.has(n)).length },
    { id: 'hummer', icon: '🌺', title: 'Winter Hummer', desc: 'Find a winter hummingbird', goal: 1, progress: () => WINTER_HUMMERS.filter(n => c.seenSet.has(n)).length },
    { id: 'warblers10', icon: '🎶', title: 'Warbler Wave', desc: 'See 10 warbler species', goal: 10, progress: () => c.countGroup('warbler') },
    { id: 'warblers20', icon: '🎼', title: 'Warbler Neck', desc: 'See 20 warbler species', goal: 20, progress: () => c.countGroup('warbler') },
    { id: 'sparrows', icon: '🌾', title: 'Sparrow Sorter', desc: 'See 6 sparrow species', goal: 6, progress: () => c.countGroup('sparrow') },
    { id: 'raptors', icon: '🦅', title: 'Raptor Watch', desc: 'See 5 birds of prey', goal: 5, progress: () => c.countGroup('raptor') },
    { id: 'busy', icon: '☀️', title: 'Busy Morning', desc: '10 species in one day', goal: 10, progress: () => c.bestDay },
    { id: 'bigday', icon: '🔥', title: 'Big Day', desc: '20 species in one day', goal: 20, progress: () => c.bestDay },
    { id: 'days7', icon: '📅', title: 'Regular', desc: 'Log birds on 7 different days', goal: 7, progress: () => c.perDay.size },
    { id: 'days30', icon: '🗓️', title: 'Dedicated', desc: 'Log birds on 30 different days', goal: 30, progress: () => c.perDay.size },
    { id: 'seasons', icon: '🍂', title: 'Four Seasons', desc: 'Log birds in every season', goal: 4, progress: () => c.seasons.size },
    { id: 'oos', icon: '🧭', title: 'Off Schedule', desc: 'Log a bird well outside its usual season', goal: 1, progress: () => (c.outOfSeason ? 1 : 0) },
    { id: 'feeder10', icon: '🥣', title: 'Feeder Keeper', desc: 'Log 10 feeder refills', goal: 10, progress: () => state.FeederLog.length },
    { id: 'pair1', icon: '💑', title: 'Pair Up', desc: 'Find both sexes of a species', goal: 1, progress: () => c.pairs },
    { id: 'pair10', icon: '👫', title: 'Matchmaker', desc: 'Find both sexes of 10 species', goal: 10, progress: () => c.pairs },
    { id: 'yard-complete', icon: '🏆', title: 'Backyard Master', desc: 'Complete every Backyard entry, both sexes included', goal: c.yardTotal, progress: () => c.yardComplete },
    { id: 'botd1', icon: '⭐', title: 'Daily Find', desc: 'Log the Bird of the Day', goal: 1, progress: () => c.botdDays },
    { id: 'botd10', icon: '🌟', title: 'Daily Devotee', desc: 'Log the Bird of the Day on 10 days', goal: 10, progress: () => c.botdDays },
    { id: 'heard5', icon: '🎙️', title: 'Good Ears', desc: 'Log 5 birds identified with Sound ID', goal: 5, progress: () => state.Sightings.filter(s => /Sound ID/.test(s.notes || '')).length }
  ];
  return list.map(a => {
    const p = Math.min(a.goal, a.progress());
    return { ...a, value: p, got: p >= a.goal };
  });
}

/** Ten characteristic Backyard birds for a season, chosen from the eBird weekly data. */
export function challengeFor(date = new Date()) {
  const win = seasonWindow(date);
  const weeks = [];
  for (let d = new Date(win.start); d < win.end; d.setDate(d.getDate() + 7)) {
    const w = d.getMonth() * 4 + Math.min(3, Math.floor((d.getDate() - 1) / 7));
    if (!weeks.includes(w)) weeks.push(w);
  }
  const cands = scopeList('Backyard').map(sp => {
    const inSeason = weeks.reduce((a, w) => a + sp.w[w], 0) / weeks.length;
    const annual = sp.w.reduce((a, b) => a + b, 0) / 48;
    return { sp, inSeason, score: annual ? (inSeason / annual) * Math.sqrt(inSeason) : 0 };
  }).filter(x => x.inSeason >= 0.02 && x.inSeason / (x.sp.w.reduce((a, b) => a + b, 0) / 48) >= 1.4);
  cands.sort((a, b) => b.score - a.score);
  const targets = cands.slice(0, 10).map(x => x.sp);
  const inWindow = s => { const t = new Date(s.ts); return t >= win.start && t < win.end; };
  const found = new Set(state.Sightings.filter(inWindow).map(s => s.species));
  const done = targets.filter(t => found.has(t.name));
  return { ...win, targets, found, done: done.length, goal: Math.min(6, targets.length), complete: done.length >= Math.min(6, targets.length) };
}

/** Past completed challenges (for badges). */
export function challengeHistory() {
  if (!state.Sightings.length) return [];
  const first = new Date(state.Sightings.map(s => s.ts).sort()[0]);
  const out = [];
  const d = new Date(seasonWindow(first).start);
  const now = new Date();
  while (d <= now) {
    const c = challengeFor(new Date(d.getFullYear(), d.getMonth(), 15));
    out.push({ label: c.label, done: c.done, goal: c.goal, complete: c.complete });
    d.setMonth(d.getMonth() + 3);
  }
  return out.reverse();
}
