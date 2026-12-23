/** The whole difficulty curve in one place: twenty stages, in five depths of four. */
export const STAGES = 20;
export const DEPTH_STAGES = 4;
export const DEPTHS = ['Amber Halls', 'Crystal Deep', 'Ember Vaults', 'Violet Abyss', 'The Black'];

export const depthOf = (index) => Math.floor(index / DEPTH_STAGES);
export const startsDepth = (index) => index % DEPTH_STAGES === 0;

/** Every rule that changes with the stage. index runs from 0 to 19 and each value only ever gets harder. */
export function stageRules(index) {
  const first = index === 0;
  const turns = 4 + Math.floor(index * 0.22);
  return {
    turns,
    width: first ? 76 : 58 + Math.max(0, turns - 6) * 3,
    radius: 2.5 - index * 0.055,
    speed: 235 + index * 3,
    wallBurn: 14 + index * 1.7,
    fade: first ? 0 : 2 + index * 0.28,
    devourers: first ? 0 : 2 + Math.floor(index / 3),
    devourerSpeed: 168 + index * 2,
    rocks: 2 + Math.ceil(index * 0.35),
    rockDamage: 40 + index,
    lastChance: 9 - index * 0.2,
    rivalPace: index * 0.0052,
    rivalNerve: index * 0.05
  };
}
