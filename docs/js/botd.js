// Bird of the Day: one bird per calendar day, the same on every device.
// Picked from Gwinnett birds (Backyard + Local) reasonably likely that week, using a hash of the date.
import { state } from './store.js';
import { weekIndex, localStamp } from './util.js';

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
const memo = new Map();
export function birdOfDay(dayKey = localStamp().slice(0, 10)) {
  if (memo.has(dayKey)) return memo.get(dayKey);
  const d = new Date(dayKey + 'T12:00:00');
  const w = weekIndex(d);
  let pool = state.species.filter(s => s.scope !== 'County' && s.w[w] >= 0.02);
  if (pool.length < 20) pool = state.species.filter(s => s.scope !== 'County');
  pool.sort((a, b) => a.n - b.n);
  const sp = pool[hash('birddex:' + dayKey) % pool.length];
  memo.set(dayKey, sp);
  return sp;
}
export const BOTD_XP = 15;
import { registerBotd } from './store.js';
registerBotd(k => birdOfDay(k));
