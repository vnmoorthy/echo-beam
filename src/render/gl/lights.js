import { tileCenter } from '../../sim/cave.js';
import { RACERS } from '../palette.js';

const PLAYER_COLOR = [1, 0.66, 0.34];
const ECHO_COLOR = [1, 0.17, 0.05];
const LUMEN_COLOR = [0.30, 0.74, 1];
const EXIT_COLOR = [0.72, 0.89, 1];
const DEVOURER_COLOR = [1, 0.06, 0.02];

/** The lights that matter this frame. The first three may cast shadows, so the order is fixed. */
export function selectLights(state, limit = 16) {
  const { player, echo, cave } = state;
  const lights = [];
  const add = (position, height, radius, intensity, color, kind) => {
    if (lights.length < limit) lights.push({ x: position.x, y: position.y, height, radius, intensity, color, kind });
  };
  const nearest = (items) => items.sort((first, second) => distanceSquared(first, player) - distanceSquared(second, player));

  // In the last depth the player sees less and less.
  const sight = 1 - (state.rules?.blindness || 0) * 0.6;
  if (!player.dead) add(player, 112, 800 * sight, 2.9, PLAYER_COLOR, 'player');
  if (!echo.dead) add(echo, 80, 420, 3.4, ECHO_COLOR, 'echo');
  add(tileCenter(cave.exit), 130, 560, 3.4, EXIT_COLOR, 'exit');

  for (const rival of nearest((state.rivals || []).filter((item) => !item.dead && !item.finished))) {
    add(rival, 64, 250, 1.5, RACERS[rival.color].beam, 'rival');
  }
  for (const [beam, color, strength] of [[player, PLAYER_COLOR, 0.4], [echo, ECHO_COLOR, 0.8]]) {
    const trail = beam.trail || [];
    if (!beam.dead && trail.length > 8) add(trail[Math.floor(trail.length * 0.45)], 60, 230, strength, color, 'trail');
  }
  for (const devourer of nearest(cave.devourers.filter((item) => item.active || item.eyes > 0))) {
    add(devourer, 34, 150, devourer.active ? 0.9 : Math.max(0.1, devourer.eyes) * 0.45, DEVOURER_COLOR, 'devourer');
  }
  for (const lumen of nearest(cave.lumens.filter((item) => !item.taken))) {
    if (lights.length >= limit) break;
    add(lumen, 40, lumen.rich ? 260 : 190, lumen.rich ? 1.15 : 0.6, LUMEN_COLOR, 'lumen');
  }
  return lights;
}

function distanceSquared(first, second) {
  const x = first.x - second.x;
  const y = first.y - second.y;
  return x * x + y * y;
}
