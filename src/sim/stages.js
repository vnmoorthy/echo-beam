/** The whole difficulty curve in one place: twenty stages, in five depths of four. */
export const STAGES = 20;
export const DEPTH_STAGES = 4;
export const DEPTHS = ['Amber Halls', 'Crystal Deep', 'Ember Vaults', 'Violet Abyss', 'The Black'];

/** The first stage with each hurdle, and what the game says about it. */
export const ARRIVALS = {
  1: 'Gates: dash through when shut',
  2: 'Blades: time your pass',
  4: 'Mines: stay clear',
  8: 'Gusts push you',
  12: 'The dark is chasing you',
  16: 'Your light grows dim'
};

export const depthOf = (index) => Math.floor(index / DEPTH_STAGES);
export const startsDepth = (index) => index % DEPTH_STAGES === 0;

/** How many of a hurdle a stage has: none before it arrives, then one more every few stages. */
const count = (index, first, start, every) => index < first ? 0 : start + Math.floor((index - first) / every);

/** Every rule that changes with the stage. index runs from 0 to 19 and each value only ever gets harder. */
export function stageRules(index) {
  const first = index === 0;
  const turns = 4 + Math.floor(index * 0.22);
  return {
    turns,
    width: first ? 76 : 58 + Math.max(0, turns - 6) * 3,
    radius: 2.45 - index * 0.05,
    speed: 243 + index * 4 + index * index * 0.12,
    wallBurn: 18 + index * 2,
    fade: first ? 2 : 3 + index * 0.35 + index * index * 0.012,
    crystal: 1 - index * 0.02,
    devourers: first ? 0 : 2 + Math.floor(index / 3),
    devourerSpeed: 172 + index * 3.2,
    rocks: 2 + Math.ceil(index * 0.35),
    rockDamage: 44 + index * 1.2,
    gates: count(index, 1, 1, 4),
    gateShut: 0.4 + index * 0.01,
    blades: count(index, 2, 1, 4),
    bladeSpin: 1.7 + index * 0.05,
    mines: count(index, 4, 2, 3),
    gusts: count(index, 8, 1, 6),
    gustPush: 70 + index * 3,
    hurdleDamage: 36 + index * 2 + index * index * 0.06,
    darkSpeed: index < 12 ? 0 : 105 + (index - 12) * 7,
    blindness: index < 16 ? 0 : 0.35 + (index - 16) * 0.08,
    lastChance: 9 - index * 0.25,
    rivalPace: index * 0.0052,
    rivalNerve: index * 0.05
  };
}
