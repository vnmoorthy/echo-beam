import { hurtBeam, livingBeams } from './beams.js';
import { isWall, TILE } from './cave.js';
import { cos, length, sin } from './math.js';
import { mulberry32 } from './random.js';
import { stageRules } from './stages.js';
import { STEP } from './step-size.js';

export const GATE_WARNING = 0.45;
export const MINE_REACH = 50;
export const MINE_BLAST = 62;
export const GUST_RADIUS = 150;
const MINE_FUSE = 0.24;
const TOUCH = 10;
const DARK_DELAY = 2.5;
const DARK_BURN = 85;

/**
 * Machines and weather along the route. Each gets its own stretch, so two never overlap.
 * sample(part) gives a point and heading along the route, from 0 to 1.
 */
export function placeHurdles(seed, index, grid, sample) {
  const rules = stageRules(index);
  const random = mulberry32((seed ^ (0x6b43a9b5 * (index + 1))) >>> 0);
  const kinds = [
    ...Array(rules.gates).fill('gate'), ...Array(rules.blades).fill('blade'),
    ...Array(rules.mines).fill('mine'), ...Array(rules.gusts).fill('gust')
  ];
  for (let item = kinds.length - 1; item > 0; item -= 1) {
    const swap = Math.floor(random() * (item + 1));
    [kinds[item], kinds[swap]] = [kinds[swap], kinds[item]];
  }
  const first = index === 0 ? 0.6 : 0.17;
  return kinds.map((kind, item) => {
    const spot = sample(first + (0.93 - first) * (item + 0.2 + random() * 0.6) / kinds.length);
    const side = random() < 0.5 ? -1 : 1;
    const across = { x: -sin(spot.angle), y: cos(spot.angle) };
    const left = toWall(spot, across, -1, grid);
    const right = toWall(spot, across, 1, grid);
    const base = { kind, x: spot.x, y: spot.y };
    if (kind === 'gate') {
      return {
        ...base, x1: spot.x - across.x * left, y1: spot.y - across.y * left, x2: spot.x + across.x * right, y2: spot.y + across.y * right,
        period: 1.9 + random() * 0.9, offset: random() * 3, shut: false, warning: 0
      };
    }
    if (kind === 'blade') return { ...base, arm: Math.min(96, Math.max(46, Math.min(left, right) * 0.92)), turn: random() * 6.28, spin: rules.bladeSpin * side * (0.85 + random() * 0.3), angle: 0 };
    if (kind === 'mine') {
      const shift = side * (side < 0 ? left : right) * random() * 0.5;
      return { ...base, x: spot.x + across.x * shift, y: spot.y + across.y * shift, fuse: null, spent: false };
    }
    return { ...base, pushX: across.x * side, pushY: across.y * side, offset: random() * 4, force: 0 };
  });
}

function toWall(spot, across, side, grid) {
  let reach = 0;
  while (reach < TILE * 5) {
    const x = Math.floor((spot.x + across.x * side * reach) / TILE);
    const y = Math.floor((spot.y + across.y * side * reach) / TILE);
    if (grid[y]?.[x] !== 0) break;
    reach += 6;
  }
  return reach;
}

/** Whether a gate is shut at a moment of the stage, or how soon it shuts (0 to 1). */
export function gateAt(gate, time, share) {
  const beat = (time + gate.offset) / gate.period;
  const phase = beat - Math.floor(beat);
  const open = 1 - share;
  if (phase >= open) return { shut: true, warning: 1 };
  return { shut: false, warning: Math.max(0, 1 - (open - phase) * gate.period / GATE_WARNING) };
}

export const bladeAngle = (blade, time) => blade.turn + blade.spin * time;

export function updateHurdles(state) {
  const beams = livingBeams(state);
  const hurt = (beam) => hurtBeam(state, beam, state.rules.hurdleDamage, beam === state.player ? 'hurdleHit' : 'otherHit');
  for (const item of state.cave.hurdles) {
    if (item.kind === 'gate') {
      Object.assign(item, gateAt(item, state.caveTime, state.rules.gateShut));
      if (!item.shut) continue;
      for (const beam of beams) if (toSegment(beam, item.x1, item.y1, item.x2, item.y2) < TOUCH) hurt(beam);
    } else if (item.kind === 'blade') {
      item.angle = bladeAngle(item, state.caveTime);
      const x = cos(item.angle) * item.arm;
      const y = sin(item.angle) * item.arm;
      for (const beam of beams) if (toSegment(beam, item.x - x, item.y - y, item.x + x, item.y + y) < TOUCH) hurt(beam);
    } else if (item.kind === 'mine') updateMine(state, item, beams, hurt);
    else {
      // Gusts breathe: they build up, let go, and build up again.
      item.force = Math.max(0, sin((state.caveTime + item.offset) * 2.1));
      for (const beam of beams) blow(state, item, beam);
    }
  }
}

function updateMine(state, mine, beams, hurt) {
  if (mine.spent) return;
  if (mine.fuse === null) {
    if (!beams.some((beam) => length(beam.x - mine.x, beam.y - mine.y) < MINE_REACH)) return;
    mine.fuse = MINE_FUSE;
    state.events.push({ type: 'mineFuse', x: mine.x, y: mine.y });
    return;
  }
  mine.fuse -= STEP;
  if (mine.fuse > 0) return;
  mine.spent = true;
  state.events.push({ type: 'mineBlast', x: mine.x, y: mine.y });
  for (const beam of beams) if (length(beam.x - mine.x, beam.y - mine.y) < MINE_BLAST) hurt(beam);
}

function blow(state, gust, beam) {
  const distance = length(beam.x - gust.x, beam.y - gust.y);
  if (distance > GUST_RADIUS) return;
  const push = state.rules.gustPush * gust.force * (beam.toughness ?? 1) * STEP;
  const x = beam.x + gust.pushX * push;
  const y = beam.y + gust.pushY * push;
  // Wind presses a beam towards the wall but never through it.
  if (isWall({ x: x + gust.pushX * 13, y: y + gust.pushY * 13 }, state.cave)) return;
  beam.x = x;
  beam.y = y;
}

/** From the fourth depth, a wall of dark follows from the start of the cavern. */
export function updateDark(state) {
  const { cave, player, rules } = state;
  if (rules.darkSpeed && state.caveTime > DARK_DELAY) cave.collapsedX += rules.darkSpeed * STEP;
  if (rules.darkSpeed && !player.dead && !player.finished && cave.collapsedX > player.x - 12) player.health = Math.max(0, player.health - DARK_BURN * STEP);
}

export function toSegment(point, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const size = dx * dx + dy * dy || 1;
  const part = Math.max(0, Math.min(1, ((point.x - x1) * dx + (point.y - y1) * dy) / size));
  return length(point.x - x1 - dx * part, point.y - y1 - dy * part);
}
