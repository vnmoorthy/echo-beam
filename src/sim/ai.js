import { flowField, TILE, tileCenter, worldToTile } from './cave.js';

export function botInput(state, beam = state.player) {
  const cave = state.cave;
  const exitPoint = tileCenter(cave.exit);
  const exitField = cave.exitField || (cave.exitField = flowField(cave, exitPoint));
  let field = exitField;
  let best = { distance: Infinity, point: tileCenter(cave.exit) };
  const beamCell = worldToTile(beam, cave);
  const routeDistance = exitField[beamCell.y]?.[beamCell.x]?.distance ?? Infinity;
  for (const lumen of cave.lumens) {
    if (lumen.taken) continue;
    const cell = worldToTile(lumen, cave);
    const node = exitField[cell.y]?.[cell.x];
    if (!node) continue;
    if (node.distance > routeDistance + 3) continue;
    const distance = node.distance + Math.hypot(beam.x - lumen.x, beam.y - lumen.y) / (TILE * 4);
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
  const length = Math.hypot(direction.x, direction.y) || 1;
  let x = direction.x / length;
  let y = direction.y / length;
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
  return { x, y, dash: false };
}

function nearestDevourer(state, beam) {
  let best = null;
  for (const devourer of state.cave.devourers) {
    if (!devourer.active) continue;
    const distance = Math.hypot(beam.x - devourer.x, beam.y - devourer.y);
    if (!best || distance < best.distance) best = { devourer, distance };
  }
  return best;
}

function isWallPoint(point, cave) {
  const cell = worldToTile(point, cave);
  return cell.x < 0 || cell.y < 0 || cell.x >= cave.width || cell.y >= cave.height || cave.grid[cell.y][cell.x] === 1;
}
