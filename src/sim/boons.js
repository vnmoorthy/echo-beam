import { mulberry32 } from './random.js';

/**
 * Rewards for clearing a stage. The player picks one of three. Most have three levels, two never run out,
 * so there is always a choice. The tables hold the effect at each level, starting with none.
 */
export const BOONS = {
  long: { name: 'Long Light', text: 'Longer trail, and a big refill now', levels: Infinity },
  rich: { name: 'Bright Eyes', text: 'Crystals give more light', levels: Infinity },
  skin: { name: 'Stone Skin', text: 'Walls burn less', levels: 3, burn: [1, 0.5, 0.34, 0.22] },
  dash: { name: 'Quick Dash', text: 'Dashes cost less and recharge sooner', levels: 3, cost: [18, 9, 7, 5], wait: [0.65, 0.42, 0.34, 0.28] },
  magnet: { name: 'Magnet', text: 'Pull in crystals from farther away', levels: 3, reach: [22, 46, 64, 80] },
  shield: { name: 'Shield', text: 'Blocks one more hit in every stage', levels: 3 },
  thief: { name: 'Light Thief', text: 'Dash through rivals to steal more', levels: 3 },
  steady: { name: 'Steady Flame', text: 'Your light fades more slowly', levels: 3, fade: [1, 0.55, 0.35, 0.2] },
  wind: { name: 'Second Wind', text: 'Go dark once and come back', levels: 3 }
};

export const boonLevel = (beam, id) => beam.boons[id] || 0;

/** The value a boon's table gives this beam. */
export function boonValue(beam, id, table) {
  const values = BOONS[id][table];
  return values[Math.min(boonLevel(beam, id), values.length - 1)];
}

/** taken: how many of each boon were ever picked, used up or not. */
export function boonOffers(seed, stage, taken) {
  const random = mulberry32((seed ^ (0x51ed270b * (stage + 1))) >>> 0);
  const pool = Object.keys(BOONS).filter((id) => (taken[id] || 0) < BOONS[id].levels);
  const offers = [];
  while (offers.length < 3 && pool.length) offers.push(pool.splice(Math.floor(random() * pool.length), 1)[0]);
  return offers;
}

export function grantBoon(owned, id) {
  return { ...owned, [id]: (owned[id] || 0) + 1 };
}

/** The boons a recorded run held when it entered a stage. */
export function boonsAt(seed, picks, stage) {
  let taken = {};
  for (let index = 0; index < stage; index += 1) {
    const id = boonOffers(seed, index, taken)[picks[index] ?? 0];
    if (id) taken = grantBoon(taken, id);
  }
  return taken;
}
