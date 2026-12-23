import { botInput } from './ai.js';
import { flowField, TILE, tileCenter, worldToTile } from './cave.js';
import { cos, length, sin } from './math.js';
import { hurtBeam, livingBeams } from './beams.js';
import { depthOf, startsDepth } from './stages.js';
import { STEP } from './step-size.js';

/** Four computer racers. Pace is relative to the player's own speed. */
export const RIVALS = [
  { id: 'fern', name: 'Fern', pace: 0.85, reach: 90, nerve: 0.2 },
  { id: 'rosa', name: 'Rosa', pace: 0.88, reach: 150, nerve: 0.45 },
  { id: 'cobalt', name: 'Cobalt', pace: 0.92, reach: 110, nerve: 0.7 },
  { id: 'iris', name: 'Iris', pace: 0.95, reach: 130, nerve: 1 }
];
const STEAL = 30;
// Seconds before the same beam can be robbed again.
const ROBBED_GUARD = { player: 2, rival: 4 };
const PLACE_BONUS = [600, 350, 200, 100, 50];

export function rivalInput(state, rival) {
  if (state.caveFrame < rival.delay) return { x: 0, y: 0, dash: false };
  if (state.caveFrame % 4 === rival.lane % 4 || !rival.plan) rival.plan = botInput(state, rival, rival.reach);
  const sway = sin(state.caveTime * (1.1 + rival.lane * 0.23) + rival.lane * 1.9) * 0.42;
  const { x, y } = rival.plan;
  return {
    x: x * cos(sway) - y * sin(sway),
    y: x * sin(sway) + y * cos(sway),
    dash: wantsToSteal(state, rival)
  };
}

/** From the second stage on, bold rivals ram the player to steal light. */
function wantsToSteal(state, rival) {
  if (state.caveIndex === 0 || rival.dashCooldown > 0 || rival.health < 70 || state.player.dashTimer > 0) return false;
  if ((state.caveFrame + rival.lane * 37) % 150 > 60 * rival.nerve) return false;
  const dx = state.player.x - rival.x;
  const dy = state.player.y - rival.y;
  const distance = length(dx, dy);
  return distance < 70 && distance > 1 && (dx * rival.vx + dy * rival.vy) / distance > 0.5;
}

/** Dashing through another beam steals part of its trail. */
export function updateSteals(state) {
  const beams = livingBeams(state);
  for (const thief of beams) {
    if (thief.dashTimer <= 0 || thief === state.echo) continue;
    for (const victim of beams) {
      if (victim === thief || victim === state.echo || victim.invulnerable > 0 || victim.robbedGuard > 0) continue;
      if (thief !== state.player && victim !== state.player) continue;
      if (!touchesTrail(thief, victim)) continue;
      const amount = STEAL * (1 + (thief.boons.thief || 0));
      if (!hurtBeam(state, victim, amount / (victim.toughness ?? 1), victim === state.player ? 'robbed' : 'steal')) continue;
      victim.robbedGuard = victim === state.player ? ROBBED_GUARD.player : ROBBED_GUARD.rival;
      state.events.at(-1).from = thief.color;
      thief.health = Math.min(thief.maxTrail, thief.health + amount);
      if (thief === state.player) state.score += 60;
    }
  }
}

function touchesTrail(thief, victim) {
  if (length(thief.x - victim.x, thief.y - victim.y) < 30) return true;
  const recent = victim.trail.slice(-14);
  return recent.some((point) => length(thief.x - point.x, thief.y - point.y) < 16);
}

export function remainingDistance(beam, cave) {
  if (beam.finished) return 0;
  const exit = tileCenter(cave.exit);
  const field = cave.exitField || (cave.exitField = flowField(cave, exit));
  const cell = worldToTile(beam, cave);
  const tiles = field[cell.y]?.[cell.x]?.distance;
  const straight = length(beam.x - exit.x, beam.y - exit.y);
  return tiles === undefined ? straight : Math.max(straight, tiles * TILE * 0.8);
}

/** Player and rivals in race order: finishers first, then by distance left, then those who went out. */
export function standings(state) {
  const racers = [state.player, ...state.rivals].map((beam) => ({
    id: beam.color,
    name: beam === state.player ? 'You' : beam.name,
    out: beam.dead,
    finished: beam.finished,
    order: beam.dead ? 1e9 : beam.finished ? beam.finishFrame - 1e7 : remainingDistance(beam, state.cave)
  }));
  return racers.sort((first, second) => first.order - second.order);
}

export function playerPlace(state) {
  return standings(state).findIndex((racer) => racer.id === 'player') + 1;
}

/** Rivals behind push a little harder and leaders ease off, so the pack stays in sight. */
export function updatePace(state) {
  if (state.caveFrame % 12 !== 1) return;
  const mine = remainingDistance(state.player, state.cave);
  for (const rival of state.rivals) {
    if (rival.dead || rival.finished) continue;
    const behind = remainingDistance(rival, state.cave) - mine;
    rival.pace = rival.basePace + Math.max(-0.05, Math.min(0.07, behind / 6000));
  }
}

/** When everyone else is through, the last racer has a few seconds before the dark takes the cavern. */
export function updateLastChance(state) {
  if (state.player.finished || state.player.dead) return;
  const racing = state.rivals.filter((rival) => !rival.dead);
  if (!racing.length || racing.some((rival) => !rival.finished)) {
    state.lastChance = null;
    return;
  }
  if (state.lastChance === null) {
    state.lastChance = state.rules.lastChance;
    state.events.push({ type: 'lastChance', x: state.player.x, y: state.player.y });
  }
  state.lastChance = Math.max(0, state.lastChance - STEP);
  if (state.lastChance > 0) return;
  state.player.health = 0;
  state.player.boons = { ...state.player.boons, wind: 0 };
  state.outReason = 'last';
}

/** Who leaves the race when the player clears a stage: anyone who went dark, or else whoever is last. */
export function finishStage(state) {
  const table = standings(state);
  const place = table.findIndex((racer) => racer.id === 'player') + 1;
  const wentOut = state.rivals.filter((rival) => rival.dead);
  let eliminated = wentOut.map((rival) => rival.name);
  let next = state.rivals.filter((rival) => !rival.dead);
  if (!wentOut.length && next.some((rival) => !rival.finished)) {
    const last = table[table.length - 1];
    eliminated = [last.name];
    next = next.filter((rival) => rival.color !== last.id);
  }
  // Deeper stages pay more. A new depth brings every rival back.
  const bonus = Math.round((PLACE_BONUS[place - 1] ?? 50) * (1 + depthOf(state.caveIndex) * 0.5));
  const returning = startsDepth(state.caveIndex + 1);
  return { stage: state.caveIndex, place, of: table.length, bonus, eliminated, returning, remaining: returning ? RIVALS.map((rival) => rival.id) : next.map((rival) => rival.color) };
}
