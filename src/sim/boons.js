import { mulberry32 } from './random.js';

/** Rewards for clearing a stage. The player picks one of three. */
export const BOONS = {
  long: { name: 'Long Light', text: 'Longer trail, and a big refill now', repeat: true },
  skin: { name: 'Stone Skin', text: 'Walls burn half as much' },
  dash: { name: 'Quick Dash', text: 'Dashes cost half and recharge sooner' },
  magnet: { name: 'Magnet', text: 'Pull in crystals from twice as far' },
  shield: { name: 'Shield', text: 'The first hit of every stage is free' },
  thief: { name: 'Light Thief', text: 'Dash through rivals to steal double' },
  wind: { name: 'Second Wind', text: 'Go dark once and come back' }
};

export function boonOffers(seed, stage, owned) {
  const random = mulberry32((seed ^ (0x51ed270b * (stage + 1))) >>> 0);
  const pool = Object.keys(BOONS).filter((id) => BOONS[id].repeat || !owned[id]);
  const offers = [];
  while (offers.length < 3 && pool.length) offers.push(pool.splice(Math.floor(random() * pool.length), 1)[0]);
  return offers;
}

export function grantBoon(owned, id) {
  return { ...owned, [id]: (owned[id] || 0) + 1 };
}

/** The boons a recorded run held when it entered a stage. */
export function boonsAt(seed, picks, stage) {
  let owned = {};
  for (let index = 0; index < stage; index += 1) {
    const id = boonOffers(seed, index, owned)[picks[index] ?? 0];
    if (id) owned = grantBoon(owned, id);
  }
  return owned;
}
