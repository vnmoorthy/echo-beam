import assert from 'node:assert/strict';
import test from 'node:test';
import { cavernContours, pointInOpenCave } from '../src/render/cave.js';
import { generateCavern, TILE, tileCenter } from '../src/sim/cave.js';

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
