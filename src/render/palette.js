/** The stone of each depth: amber, ice, ember, violet, near black. */
export const DEPTH_TINTS = [[1, 1, 1], [0.55, 0.95, 1.5], [1.65, 0.62, 0.36], [1.05, 0.62, 1.6], [0.26, 0.4, 0.52]];

/** Beam colours, linear light for WebGL. Gold is the player and red is Echo, so rivals stay away from both. */
export const RACERS = {
  player: { beam: [1, 0.5, 0.13], css: '#ffc46a' },
  echo: { beam: [1, 0.1, 0.02], css: '#ff7a52' },
  fern: { beam: [0.13, 1, 0.26], css: '#7df09a' },
  rosa: { beam: [1, 0.12, 0.5], css: '#ff86c4' },
  cobalt: { beam: [0.1, 0.28, 1], css: '#7fa6ff' },
  iris: { beam: [0.5, 0.16, 1], css: '#c191ff' },
  ghost: { beam: [0.62, 0.72, 0.85], css: '#dfe9f5' }
};
