import { atan2, cos, length as span, sin } from './math.js';
import { mulberry32 } from './random.js';
import { placeHurdles } from './hurdles.js';
import { placeRocks } from './rocks.js';
import { stageRules } from './stages.js';

export const TILE = 40;

export function cavernSize(index) {
  return { width: stageRules(index).width, height: 34 };
}

export function generateCavern(seed, index) {
  const { width, height } = cavernSize(index);
  const { radius, turns, devourers: count } = stageRules(index);
  const random = mulberry32((seed ^ (0x9e3779b9 * (index + 1))) >>> 0);
  const grid = Array.from({ length: height }, () => Array(width).fill(1));
  const start = { x: 2, y: 13 + Math.floor(random() * 6) };
  const exit = { x: width - 3, y: 12 + Math.floor(random() * 8) };
  const safeHallEnd = (start.x + 0.5) * TILE + 235 * 6;
  const path = makeRoute(start, exit, random, index, turns, safeHallEnd / TILE);
  const waypoints = path.map(tileCenter);
  const route = smoothRoute(waypoints, 2);

  for (let segment = 1; segment < route.length; segment += 1) {
    carveSegment(grid, route[segment - 1], route[segment], (point) => {
      return index === 0 && point.x < safeHallEnd ? 2.75 : radius;
    });
  }
  for (let chamber = 1; chamber < path.length - 1; chamber += 2) {
    const point = tileCenter(path[chamber]);
    carveDisk(grid, point.x / TILE, point.y / TILE, radius + 0.8);
  }

  const routeLength = measureRoute(route);
  const forks = [carveFork(grid, route, routeLength, radius, random, width, height)];
  const shortcut = index >= 1 ? carveShortcut(grid, route, routeLength, radius, width, height) : null;
  const lumens = makeLumens(grid, route, routeLength, radius, random, width, height, shortcut);
  const reachable = flood(grid, start);
  const candidates = reachable.filter((cell) => {
    return cell.x > start.x + 7 && cell.x < exit.x - 1 && Math.abs(cell.y - start.y) > 1;
  });
  shuffle(candidates, random);
  const devourers = [];
  if (index >= 1) {
    for (let number = 0; number < count; number += 1) {
      const cell = candidates[number % candidates.length] || path[Math.floor(path.length * (number + 1) / (count + 1))];
      const point = number === 0 && shortcut ? shortcut[Math.floor(shortcut.length / 2)] : tileCenter(cell);
      devourers.push({
        x: point.x,
        y: point.y,
        delay: 4 + random() * 6,
        eyes: 0,
        active: false
      });
    }
  }

  return {
    index,
    width,
    height,
    pixelWidth: width * TILE,
    pixelHeight: height * TILE,
    grid,
    start,
    exit,
    route,
    waypoints: waypoints.map((point) => nearestOpenWaypoint(point, grid)),
    forks,
    shortcut,
    lumens,
    devourers,
    rocks: placeRocks(seed, index, (part) => sampleRoute(route, routeLength * part)),
    hurdles: placeHurdles(seed, index, grid, (part) => sampleRoute(route, routeLength * part)),
    collapsedX: 0,
    photoFinish: false
  };
}

function makeRoute(start, exit, random, index, turns, safeHallEnd) {
  const path = [{ ...start }];
  const cursor = { ...start };
  if (index === 0) {
    cursor.x = Math.floor(safeHallEnd);
    path.push({ ...cursor });
  }
  const firstSide = random() < 0.5 ? -1 : 1;
  for (let turn = 0; turn < turns; turn += 1) {
    cursor.x += turn % 3 === 2 ? -(5 + Math.floor(random() * 2)) : 9 + Math.floor(random() * 3);
    const side = firstSide * (turn % 2 === 0 ? 1 : -1);
    cursor.y = side < 0 ? 8 + Math.floor(random() * 3) : 24 + Math.floor(random() * 3);
    path.push({ ...cursor });
  }
  if (index === 0) path.push({ x: exit.x - 4, y: exit.y < 17 ? exit.y + 8 : exit.y - 8 });
  path.push({ ...exit });
  return path;
}

function carveFork(grid, route, routeLength, radius, random, width, height) {
  const first = sampleRoute(route, routeLength * 0.3);
  const last = sampleRoute(route, routeLength * 0.48);
  const side = random() < 0.5 ? -1 : 1;
  const middle = {
    x: clamp((first.x + last.x) / 2 - sin(first.angle) * 150 * side, TILE * 2, (width - 2) * TILE),
    y: clamp((first.y + last.y) / 2 + cos(first.angle) * 150 * side, TILE * 2, (height - 2) * TILE)
  };
  const points = quadraticPoints(first, middle, last, 18);
  carvePolyline(grid, points, () => radius * 0.82);
  return points;
}

function carveShortcut(grid, route, routeLength, radius, width, height) {
  const first = sampleRoute(route, routeLength * 0.58);
  const last = sampleRoute(route, routeLength * 0.82);
  const middle = {
    x: clamp((first.x + last.x) / 2, TILE * 2, (width - 2) * TILE),
    y: clamp((first.y + last.y) / 2, TILE * 2, (height - 2) * TILE)
  };
  const points = quadraticPoints(first, middle, last, 12);
  carvePolyline(grid, points, () => Math.max(1, radius * 0.62));
  return points;
}

function quadraticPoints(first, control, last, count) {
  const points = [];
  for (let index = 0; index <= count; index += 1) {
    const amount = index / count;
    const inverse = 1 - amount;
    points.push({
      x: inverse * inverse * first.x + 2 * inverse * amount * control.x + amount * amount * last.x,
      y: inverse * inverse * first.y + 2 * inverse * amount * control.y + amount * amount * last.y
    });
  }
  return points;
}

function carvePolyline(grid, points, radiusAt) {
  for (let index = 1; index < points.length; index += 1) {
    carveSegment(grid, points[index - 1], points[index], radiusAt);
  }
}

function makeLumens(grid, route, routeLength, radius, random, width, height, shortcut) {
  const lumens = [];
  for (let group = 0; group < 3; group += 1) {
    const size = 5 + Math.floor(random() * 5);
    const center = routeLength * (0.2 + group * 0.24 + random() * 0.025);
    const bend = (random() < 0.5 ? -1 : 1) * (11 + random() * 9);
    const points = [];
    for (let item = 0; item < size; item += 1) {
      const offset = (item - (size - 1) / 2) * 25;
      const sample = sampleRoute(route, center + offset);
      const arc = sin((item / Math.max(1, size - 1)) * Math.PI) * bend;
      const point = offsetNormal(sample, arc);
      points.push(point);
    }
    ensureCurved(points);
    for (const point of points) {
      carveDisk(grid, point.x / TILE, point.y / TILE, Math.max(0.8, radius * 0.72));
      lumens.push(makeLumen(point, random, `route-${group}`));
    }
  }

  for (let pocket = 0; pocket < 2; pocket += 1) {
    const origin = sampleRoute(route, routeLength * (0.34 + pocket * 0.34));
    const side = random() < 0.5 ? -1 : 1;
    const normal = { x: -sin(origin.angle) * side, y: cos(origin.angle) * side };
    const length = TILE * (2.5 + random() * 2.25);
    const end = {
      x: clamp(origin.x + normal.x * length, TILE * 2, (width - 3) * TILE),
      y: clamp(origin.y + normal.y * length, TILE * 2, (height - 3) * TILE)
    };
    carveSegment(grid, origin, end, () => 0.9);
    carveDisk(grid, end.x / TILE, end.y / TILE, 1.2);
    const tangent = { x: cos(origin.angle), y: sin(origin.angle) };
    for (let item = 0; item < 4; item += 1) {
      const along = (item - 1.5) * 21;
      const curve = sin((item / 3) * Math.PI) * 10 * side;
      const point = {
        x: end.x + tangent.x * along - tangent.y * curve,
        y: end.y + tangent.y * along + tangent.x * curve
      };
      carveDisk(grid, point.x / TILE, point.y / TILE, 0.72);
      lumens.push(makeLumen(point, random, `pocket-${pocket}`));
    }
  }
  if (shortcut) {
    for (let item = 2; item < shortcut.length - 2; item += 3) {
      lumens.push(makeLumen(shortcut[item], random, 'shortcut-0'));
    }
  }
  return lumens;
}

function smoothRoute(points, iterations) {
  let smoothed = points;
  for (let iteration = 0; iteration < iterations; iteration += 1) {
    const next = [{ ...smoothed[0] }];
    for (let index = 0; index < smoothed.length - 1; index += 1) {
      const first = smoothed[index];
      const second = smoothed[index + 1];
      next.push(
        { x: first.x * 0.75 + second.x * 0.25, y: first.y * 0.75 + second.y * 0.25 },
        { x: first.x * 0.25 + second.x * 0.75, y: first.y * 0.25 + second.y * 0.75 }
      );
    }
    next.push({ ...smoothed[smoothed.length - 1] });
    smoothed = next;
  }
  return smoothed;
}

function nearestOpenWaypoint(point, grid) {
  const tileX = Math.floor(point.x / TILE);
  const tileY = Math.floor(point.y / TILE);
  if (grid[tileY]?.[tileX] === 0) return point;
  let nearest = null;
  let nearestDistance = Infinity;
  for (let y = 0; y < grid.length; y += 1) {
    for (let x = 0; x < grid[y].length; x += 1) {
      if (grid[y][x] !== 0) continue;
      const candidate = tileCenter({ x, y });
      const distance = (candidate.x - point.x) ** 2 + (candidate.y - point.y) ** 2;
      if (distance >= nearestDistance) continue;
      nearest = candidate;
      nearestDistance = distance;
    }
  }
  return nearest;
}

function carveSegment(grid, first, second, radiusAt) {
  const distance = span(second.x - first.x, second.y - first.y);
  const steps = Math.max(1, Math.ceil(distance / (TILE * 0.3)));
  for (let step = 0; step <= steps; step += 1) {
    const amount = step / steps;
    const point = { x: first.x + (second.x - first.x) * amount, y: first.y + (second.y - first.y) * amount };
    carveDisk(grid, point.x / TILE, point.y / TILE, radiusAt(point));
  }
}

function carveDisk(grid, centerX, centerY, radius) {
  const minX = Math.max(1, Math.floor(centerX - radius));
  const maxX = Math.min(grid[0].length - 2, Math.ceil(centerX + radius));
  const minY = Math.max(1, Math.floor(centerY - radius));
  const maxY = Math.min(grid.length - 2, Math.ceil(centerY + radius));
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      if (span(x + 0.5 - centerX, y + 0.5 - centerY) <= radius + 0.35) grid[y][x] = 0;
    }
  }
}

function measureRoute(route) {
  let length = 0;
  for (let index = 1; index < route.length; index += 1) length += span(route[index].x - route[index - 1].x, route[index].y - route[index - 1].y);
  return length;
}

function sampleRoute(route, targetDistance) {
  let remaining = clamp(targetDistance, 0, measureRoute(route));
  for (let index = 1; index < route.length; index += 1) {
    const first = route[index - 1];
    const second = route[index];
    const length = span(second.x - first.x, second.y - first.y);
    if (remaining <= length || index === route.length - 1) {
      const amount = length ? clamp(remaining / length, 0, 1) : 0;
      return {
        x: first.x + (second.x - first.x) * amount,
        y: first.y + (second.y - first.y) * amount,
        angle: atan2(second.y - first.y, second.x - first.x)
      };
    }
    remaining -= length;
  }
  return { ...route[0], angle: 0 };
}

function offsetNormal(sample, amount) {
  return { x: sample.x - sin(sample.angle) * amount, y: sample.y + cos(sample.angle) * amount };
}

function ensureCurved(points) {
  const first = points[0];
  const last = points[points.length - 1];
  const dx = last.x - first.x;
  const dy = last.y - first.y;
  const length = span(dx, dy) || 1;
  const curved = points.some((point) => Math.abs(dx * (first.y - point.y) - (first.x - point.x) * dy) / length > 4);
  if (curved) return;
  const middle = points[Math.floor(points.length / 2)];
  const side = dx * (first.y - middle.y) - (first.x - middle.x) * dy < 0 ? -1 : 1;
  middle.x += -dy / length * 12 * side;
  middle.y += dx / length * 12 * side;
}

function makeLumen(point, random, group) {
  return { x: point.x, y: point.y, rich: false, taken: false, phase: random() * Math.PI * 2, group };
}

function shuffle(items, random) {
  for (let index = items.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [items[index], items[swap]] = [items[swap], items[index]];
  }
}

function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, value));
}

export function flood(grid, start) {
  const height = grid.length;
  const width = grid[0].length;
  const seen = Array.from({ length: height }, () => Array(width).fill(false));
  const queue = [start];
  seen[start.y][start.x] = true;
  const cells = [];
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const cell = queue[cursor];
    cells.push(cell);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = cell.x + dx;
      const y = cell.y + dy;
      if (x >= 0 && y >= 0 && x < width && y < height && !seen[y][x] && grid[y][x] === 0) {
        seen[y][x] = true;
        queue.push({ x, y });
      }
    }
  }
  return cells;
}

export function flowField(cave, target) {
  const field = Array.from({ length: cave.height }, () => Array(cave.width).fill(null));
  const queue = [];
  const startTile = worldToTile(target, cave);
  if (cave.grid[startTile.y]?.[startTile.x] !== 0) return field;
  field[startTile.y][startTile.x] = { x: 0, y: 0, distance: 0 };
  queue.push(startTile);
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const cell = queue[cursor];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = cell.x + dx;
      const y = cell.y + dy;
      if (x < 0 || y < 0 || x >= cave.width || y >= cave.height) continue;
      if (cave.grid[y][x] !== 0 || field[y][x]) continue;
      field[y][x] = { x: -dx, y: -dy, distance: field[cell.y][cell.x].distance + 1 };
      queue.push({ x, y });
    }
  }
  return field;
}

export function worldToTile(point, cave) {
  return { x: Math.floor(point.x / TILE), y: Math.floor(point.y / TILE) };
}

export function tileCenter(cell) {
  return { x: (cell.x + 0.5) * TILE, y: (cell.y + 0.5) * TILE };
}

export function isWall(point, cave) {
  const cell = worldToTile(point, cave);
  return cell.x < 0 || cell.y < 0 || cell.x >= cave.width || cell.y >= cave.height || cave.grid[cell.y][cell.x] === 1;
}
