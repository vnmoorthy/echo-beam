import { bladeAngle, gateAt, MINE_BLAST, toSegment } from './hurdles.js';
import { cos, length, sin } from './math.js';
import { ROCK_RADIUS } from './rocks.js';
import { flowField, TILE, tileCenter, worldToTile } from './cave.js';

/**
 * Steer along the route, picking up crystals within reach and keeping clear of danger.
 * lead: how many seconds ahead to judge gates and blades, for a player who reacts late.
 */
export function botInput(state, beam = state.player, reach = Infinity, lead = 0) {
  const plan = steer(state, beam, reach);
  return { ...plan, dash: dashNeeded(state, beam, plan, lead) };
}

/** A gate or blade will be in the way by the time the beam gets there. */
function dashNeeded(state, beam, plan, lead) {
  const { speed, gateShut } = state.rules;
  for (const wait of [0.1, 0.16, 0.22]) {
    const time = wait + lead;
    const spot = { x: beam.x + plan.x * speed * time, y: beam.y + plan.y * speed * time };
    for (const item of state.cave.hurdles) {
      if (item.kind === 'gate') {
        if (gateAt(item, state.caveTime + time, gateShut).shut && toSegment(spot, item.x1, item.y1, item.x2, item.y2) < 16) return true;
      } else if (item.kind === 'blade') {
        const angle = bladeAngle(item, state.caveTime + time);
        const x = cos(angle) * item.arm;
        const y = sin(angle) * item.arm;
        if (toSegment(spot, item.x - x, item.y - y, item.x + x, item.y + y) < 18) return true;
      }
    }
  }
  return false;
}

function steer(state, beam, reach) {
  const cave = state.cave;
  const exitPoint = tileCenter(cave.exit);
  const exitField = cave.exitField || (cave.exitField = flowField(cave, exitPoint));
  let field = exitField;
  let best = { distance: Infinity, point: tileCenter(cave.exit) };
  const beamCell = worldToTile(beam, cave);
  const routeDistance = exitField[beamCell.y]?.[beamCell.x]?.distance ?? Infinity;
  for (const lumen of cave.lumens) {
    if (lumen.taken || (reach < Infinity && length(beam.x - lumen.x, beam.y - lumen.y) > reach)) continue;
    const cell = worldToTile(lumen, cave);
    const node = exitField[cell.y]?.[cell.x];
    if (!node) continue;
    if (node.distance > routeDistance + 3) continue;
    const distance = node.distance + length(beam.x - lumen.x, beam.y - lumen.y) / (TILE * 4);
    if (distance < best.distance) best = { distance, point: lumen, lumen };
  }
  if (best.lumen) field = best.lumen.flowField || (best.lumen.flowField = flowField(cave, best.point));
  const target = best.point;
  const cell = worldToTile(beam, cave);
  const node = field[cell.y]?.[cell.x];
  let direction;
  if (node && node.distance > 0) {
    let nextCell = { ...cell };
    let nextNode = node;
    for (let lookahead = 0; lookahead < 3 && nextNode && nextNode.distance > 0; lookahead += 1) {
      nextCell = { x: nextCell.x + nextNode.x, y: nextCell.y + nextNode.y };
      nextNode = field[nextCell.y]?.[nextCell.x];
    }
    const next = tileCenter(nextCell);
    direction = { x: next.x - beam.x, y: next.y - beam.y };
  } else {
    direction = { x: target.x - beam.x, y: target.y - beam.y };
  }
  const size = length(direction.x, direction.y) || 1;
  const x = direction.x / size;
  const y = direction.y / size;
  const ahead = { x: beam.x + x * TILE * 1.8, y: beam.y + y * TILE * 1.8 };
  if (isWallPoint(ahead, cave)) {
    const side = { x: beam.x - y * TILE, y: beam.y + x * TILE };
    if (!isWallPoint(side, cave)) return { x: -y, y: x, dash: false };
    return { x: y, y: -x, dash: false };
  }
  const threat = nearestDevourer(state, beam);
  if (threat && threat.distance < 150) {
    const away = { x: (beam.x - threat.devourer.x) / threat.distance, y: (beam.y - threat.devourer.y) / threat.distance };
    if (!isWallPoint({ x: beam.x + away.x * TILE, y: beam.y + away.y * TILE }, cave)) return { x: away.x, y: away.y, dash: false };
  }
  const rock = state.cave.rocks.find((item) => item.warning > 0.15
    && length(item.x - beam.x - x * 40, item.y - beam.y - y * 40) < ROCK_RADIUS + 22)
    || state.cave.hurdles.find((item) => item.kind === 'mine' && !item.spent
      && length(item.x - beam.x - x * 60, item.y - beam.y - y * 60) < MINE_BLAST);
  if (rock) {
    // Step around the side it is not on.
    const side = (rock.x - beam.x) * -y + (rock.y - beam.y) * x > 0 ? -1 : 1;
    const aside = { x: x * 0.5 - y * side, y: y * 0.5 + x * side };
    if (!isWallPoint({ x: beam.x + aside.x * TILE * 0.8, y: beam.y + aside.y * TILE * 0.8 }, cave)) return { ...aside, dash: false };
  }
  return { x, y, dash: false };
}

function nearestDevourer(state, beam) {
  let best = null;
  for (const devourer of state.cave.devourers) {
    if (!devourer.active) continue;
    const distance = length(beam.x - devourer.x, beam.y - devourer.y);
    if (!best || distance < best.distance) best = { devourer, distance };
  }
  return best;
}

function isWallPoint(point, cave) {
  const cell = worldToTile(point, cave);
  return cell.x < 0 || cell.y < 0 || cell.x >= cave.width || cell.y >= cave.height || cave.grid[cell.y][cell.x] === 1;
}
