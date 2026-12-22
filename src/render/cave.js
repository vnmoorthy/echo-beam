import { TILE } from '../sim/cave.js';

export function cacheCavern(cave) {
  const canvas = document.createElement('canvas');
  canvas.width = cave.pixelWidth;
  canvas.height = cave.pixelHeight;
  const context = canvas.getContext('2d');
  const contours = cavernContours(cave);
  const path = new Path2D();
  for (const loop of contours) {
    if (loop.length < 4) continue;
    path.moveTo(loop[0].x, loop[0].y);
    for (let index = 1; index < loop.length; index += 1) path.lineTo(loop[index].x, loop[index].y);
    path.closePath();
  }
  context.fillStyle = '#1b2934';
  context.fill(path, 'evenodd');
  context.lineJoin = 'round';
  context.lineWidth = 5;
  context.strokeStyle = '#101a22';
  context.stroke(path);
  context.lineWidth = 2;
  context.strokeStyle = '#58707d';
  context.stroke(path);
  return { canvas, contours };
}

export function cavernContours(cave) {
  return marchingSquares(cave.grid).map((loop) => smoothClosed(loop, 2));
}

export function pointInOpenCave(x, y, contours) {
  let inside = false;
  for (const loop of contours) {
    if (loop.length < 4) continue;
    for (let index = 0, previous = loop.length - 1; index < loop.length; previous = index, index += 1) {
      const first = loop[previous];
      const second = loop[index];
      const crosses = (first.y > y) !== (second.y > y);
      if (crosses && x < ((second.x - first.x) * (y - first.y)) / (second.y - first.y) + first.x) inside = !inside;
    }
  }
  return inside;
}

function marchingSquares(grid) {
  const segments = [];
  const height = grid.length;
  const width = grid[0].length;
  const solid = (x, y) => x < 0 || y < 0 || x >= width || y >= height || grid[y][x] === 1;
  for (let y = -1; y < height; y += 1) {
    for (let x = -1; x < width; x += 1) {
      const mask = (solid(x, y) ? 8 : 0) | (solid(x + 1, y) ? 4 : 0)
        | (solid(x + 1, y + 1) ? 2 : 0) | (solid(x, y + 1) ? 1 : 0);
      if (mask === 0 || mask === 15) continue;
      const top = point(x + 1, y + 0.5);
      const right = point(x + 1.5, y + 1);
      const bottom = point(x + 1, y + 1.5);
      const left = point(x + 0.5, y + 1);
      const centerSolid = solid(x, y);
      addSegments(segments, mask, { top, right, bottom, left }, centerSolid);
    }
  }
  return connectLoops(segments);
}

function point(x, y) {
  return { x: x * TILE, y: y * TILE, key: `${x},${y}` };
}

function addSegments(segments, mask, edge, centerSolid) {
  const add = (first, second) => segments.push([first, second]);
  const { top, right, bottom, left } = edge;
  switch (mask) {
    case 1: add(left, bottom); break;
    case 2: add(bottom, right); break;
    case 3: add(left, right); break;
    case 4: add(top, right); break;
    case 5:
      if (centerSolid) { add(top, left); add(bottom, right); }
      else { add(top, right); add(left, bottom); }
      break;
    case 6: add(top, bottom); break;
    case 7: add(top, left); break;
    case 8: add(top, left); break;
    case 9: add(top, bottom); break;
    case 10:
      if (centerSolid) { add(top, right); add(left, bottom); }
      else { add(top, left); add(bottom, right); }
      break;
    case 11: add(top, right); break;
    case 12: add(left, right); break;
    case 13: add(bottom, right); break;
    case 14: add(left, bottom); break;
    default: break;
  }
}

function connectLoops(segments) {
  const adjacency = new Map();
  segments.forEach((segment, index) => {
    for (const endpoint of segment) {
      if (!adjacency.has(endpoint.key)) adjacency.set(endpoint.key, []);
      adjacency.get(endpoint.key).push(index);
    }
  });
  const unused = new Set(segments.map((_, index) => index));
  const loops = [];
  while (unused.size) {
    const firstIndex = unused.values().next().value;
    const first = segments[firstIndex];
    unused.delete(firstIndex);
    const start = first[0];
    let current = first[1];
    const loop = [start, current];
    while (current.key !== start.key && loop.length <= segments.length + 1) {
      const nextIndex = (adjacency.get(current.key) || []).find((index) => unused.has(index));
      if (nextIndex === undefined) break;
      unused.delete(nextIndex);
      const segment = segments[nextIndex];
      current = segment[0].key === current.key ? segment[1] : segment[0];
      loop.push(current);
    }
    if (current.key === start.key && loop.length > 4) loops.push(loop.slice(0, -1));
  }
  return loops;
}

function smoothClosed(loop, iterations) {
  let smoothed = loop;
  for (let iteration = 0; iteration < iterations; iteration += 1) {
    const next = [];
    for (let index = 0; index < smoothed.length; index += 1) {
      const first = smoothed[index];
      const second = smoothed[(index + 1) % smoothed.length];
      next.push(
        { x: first.x * 0.75 + second.x * 0.25, y: first.y * 0.75 + second.y * 0.25 },
        { x: first.x * 0.25 + second.x * 0.75, y: first.y * 0.25 + second.y * 0.75 }
      );
    }
    smoothed = next;
  }
  return smoothed;
}
