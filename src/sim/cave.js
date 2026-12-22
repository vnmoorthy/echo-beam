import { mulberry32 } from './random.js';

export const TILE = 40;

export function cavernSize(index) {
  const widths = [44, 40, 36, 32, 28];
  return { width: widths[index], height: 22 };
}

export function generateCavern(seed, index) {
  const { width, height } = cavernSize(index);
  const random = mulberry32((seed ^ (0x9e3779b9 * (index + 1))) >>> 0);
  const grid = Array.from({ length: height }, () => Array(width).fill(1));
  const start = { x: 2, y: 8 + Math.floor(random() * 6) };
  const exit = { x: width - 3, y: 8 + Math.floor(random() * 6) };
  const path = [];
  let cursor = { ...start };
  const protectedCells = new Set();
  const protect = (cell) => {
    for (let y = cell.y - 1; y <= cell.y + 1; y += 1) {
      for (let x = cell.x - 1; x <= cell.x + 1; x += 1) {
        if (x >= 1 && y >= 1 && x < width - 1 && y < height - 1) protectedCells.add(`${x},${y}`);
      }
    }
  };
  while (cursor.x < exit.x || cursor.y !== exit.y) {
    path.push({ ...cursor });
    protect(cursor);
    const horizontal = cursor.x < exit.x && (cursor.y === exit.y || random() < 0.64);
    if (horizontal) cursor.x += 1;
    else cursor.y += cursor.y < exit.y ? 1 : -1;
  }
  path.push({ ...exit });
  protect(exit);
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      if (!protectedCells.has(`${x},${y}`) && random() < 0.28 + index * 0.035) grid[y][x] = 1;
      else grid[y][x] = 0;
    }
  }
  for (let y = start.y - 2; y <= start.y + 2; y += 1) {
    for (let x = start.x - 1; x <= start.x + 3; x += 1) {
      if (y > 0 && y < height - 1 && x > 0 && x < width - 1) grid[y][x] = 0;
    }
  }
  const reachable = flood(grid, start);
  const candidates = reachable.filter((cell) => {
    const onPath = path.some((item) => item.x === cell.x && item.y === cell.y);
    return !onPath && cell.x > start.x + 3 && cell.x < exit.x - 2;
  });
  const randomCandidates = [...candidates];
  for (let index = randomCandidates.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [randomCandidates[index], randomCandidates[swap]] = [randomCandidates[swap], randomCandidates[index]];
  }
  const lumens = [];
  for (let step = 2; step < path.length - 2; step += 2) {
    const cell = path[step];
    lumens.push({ x: (cell.x + 0.5) * TILE, y: (cell.y + 0.5) * TILE, rich: false, taken: false, phase: random() * Math.PI * 2 });
  }
  let extra = 0;
  while (lumens.length < 18 && extra < randomCandidates.length) {
    const cell = randomCandidates[extra];
    lumens.push({ x: (cell.x + 0.5) * TILE, y: (cell.y + 0.5) * TILE, rich: false, taken: false, phase: random() * Math.PI * 2 });
    extra += 1;
  }
  const devourers = [];
  if (index >= 1) {
    const count = 2 + index;
    const fallbackCell = { x: Math.floor(width / 2), y: Math.floor(height / 2) };
    for (let number = 0; number < count; number += 1) {
      const cell = randomCandidates.length
        ? randomCandidates[(extra + number * 7) % randomCandidates.length]
        : fallbackCell;
      devourers.push({
        x: (cell.x + 0.5) * TILE,
        y: (cell.y + 0.5) * TILE,
        delay: 2 + random() * 6,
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
    lumens,
    devourers,
    collapsedX: 0,
    photoFinish: false
  };
}

export function flood(grid, start) {
  const height = grid.length;
  const width = grid[0].length;
  const seen = Array.from({ length: height }, () => Array(width).fill(false));
  const queue = [start];
  seen[start.y][start.x] = true;
  const cells = [];
  while (queue.length) {
    const cell = queue.shift();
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
  while (queue.length) {
    const cell = queue.shift();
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
