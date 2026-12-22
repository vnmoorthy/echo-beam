import assert from 'node:assert/strict';
import test from 'node:test';
import { cavernContours, pointInOpenCave } from '../src/render/cave.js';
import { buildDistanceField, exactEdt } from '../src/render/gl/distance.js';
import { selectLights } from '../src/render/gl/lights.js';
import { selectRendererKind } from '../src/render/gl/support.js';
import { generateCavern, TILE, tileCenter } from '../src/sim/cave.js';

test('exact EDT preserves squared Euclidean distances', () => {
  const mask = new Uint8Array([0, 0, 0, 0, 1, 0, 0, 0, 0]);
  assert.deepEqual(Array.from(exactEdt(mask, 3, 3, 1)), [2, 1, 2, 1, 0, 1, 2, 1, 2]);
  const corner = new Uint8Array([1, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(Array.from(exactEdt(corner, 3, 3, 1)), [0, 1, 4, 1, 2, 5, 4, 5, 8]);
});

test('cave distance field is positive in open space with exact values', () => {
  const contours = [[
    { x: 2, y: 2 },
    { x: 10, y: 2 },
    { x: 10, y: 10 },
    { x: 2, y: 10 }
  ]];
  const field = buildDistanceField(contours, 12, 12, 1);
  assert.equal(field.data[6 * field.width + 6], 4);
  assert.equal(field.data[6 * field.width + 2], 1);
  assert.equal(field.data[6 * field.width + 1], -1);
});

test('light selection keeps key lights and chooses nearest untaken lumens', () => {
  const state = {
    player: { x: 0, y: 0, dead: false },
    echo: { x: 5, y: 0, dead: false },
    cave: {
      exit: { x: 20, y: 4 },
      devourers: [],
      lumens: Array.from({ length: 20 }, (_, index) => ({ x: 10 + index * 10, y: 0, taken: index === 0, rich: false }))
    }
  };
  const lights = selectLights(state);
  assert.equal(lights.length, 16);
  assert.deepEqual(lights.slice(0, 3).map((light) => light.kind), ['player', 'echo', 'exit']);
  assert.equal(lights[3].kind, 'lumen');
  assert.equal(lights[3].x, 20);
  assert.ok(lights.every((light) => light.x !== 10));
});

test('renderer fallback requires WebGL2 and renderable half-float targets', () => {
  assert.equal(selectRendererKind({ webgl2: true, halfFloat: true }), 'gl');
  assert.equal(selectRendererKind({ force2d: true, webgl2: true, halfFloat: true }), '2d');
  assert.equal(selectRendererKind({ webgl2: false, halfFloat: true }), '2d');
  assert.equal(selectRendererKind({ webgl2: true, halfFloat: false }), '2d');
});

test('open cave contours contain routes and exclude deep rock', () => {
  for (let seed = 1; seed <= 20; seed += 1) {
    for (let cavern = 0; cavern < 5; cavern += 1) {
      const cave = generateCavern(seed, cavern);
      const contours = cavernContours(cave);
      const label = `seed ${seed} cavern ${cavern}`;
      const start = tileCenter(cave.start);
      const exit = tileCenter(cave.exit);
      assert.ok(pointInOpenCave(start.x, start.y, contours), `${label} start is clipped`);
      assert.ok(pointInOpenCave(exit.x, exit.y, contours), `${label} exit is clipped`);
      for (const lumen of cave.lumens) {
        assert.ok(pointInOpenCave(lumen.x, lumen.y, contours), `${label} lumen ${lumen.group} is clipped`);
      }
      for (const waypoint of cave.waypoints) {
        assert.ok(pointInOpenCave(waypoint.x, waypoint.y, contours), `${label} waypoint is clipped`);
      }

      const distances = openingDistances(cave.grid);
      let deepRock = 0;
      for (let y = 0; y < cave.height; y += 1) {
        for (let x = 0; x < cave.width; x += 1) {
          if (cave.grid[y][x] !== 1 || distances[y][x] < 2) continue;
          deepRock += 1;
          assert.ok(!pointInOpenCave((x + 0.5) * TILE, (y + 0.5) * TILE, contours), `${label} rock ${x},${y} is drawable`);
        }
      }
      assert.ok(deepRock > 0, `${label} has no deep rock coverage`);
    }
  }
});

function openingDistances(grid) {
  const distances = grid.map((row) => row.map(() => Infinity));
  const queue = [];
  for (let y = 0; y < grid.length; y += 1) {
    for (let x = 0; x < grid[y].length; x += 1) {
      if (grid[y][x] !== 0) continue;
      distances[y][x] = 0;
      queue.push({ x, y });
    }
  }
  for (let index = 0; index < queue.length; index += 1) {
    const cell = queue[index];
    const distance = distances[cell.y][cell.x] + 1;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = cell.x + dx;
      const y = cell.y + dy;
      if (y < 0 || y >= grid.length || x < 0 || x >= grid[y].length || distance >= distances[y][x]) continue;
      distances[y][x] = distance;
      queue.push({ x, y });
    }
  }
  return distances;
}
