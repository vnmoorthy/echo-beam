import assert from 'node:assert/strict';
import test from 'node:test';
import { flood, generateCavern, TILE } from '../src/sim/cave.js';
import { stateHash } from '../src/sim/hash.js';
import { botInput } from '../src/sim/ai.js';
import { startRun, stepSimulation } from '../src/sim/step.js';

test('same seed and inputs produce an identical hash after 60 seconds', () => {
  const hashes = [];
  for (let run = 0; run < 2; run += 1) {
    const state = startRun(20261221);
    for (let frame = 0; frame < 3600; frame += 1) {
      const angle = frame * 0.004;
      state.input = { x: Math.cos(angle), y: Math.sin(angle), dash: frame % 180 === 0 };
      stepSimulation(state, 1);
      state.events.length = 0;
    }
    hashes.push(stateHash(state));
  }
  assert.equal(hashes[0], hashes[1]);
});

test('300 seeds have five reachable caverns with clear starts and lumens', () => {
  for (let seed = 1; seed <= 300; seed += 1) {
    for (let cavern = 0; cavern < 5; cavern += 1) {
      const cave = generateCavern(seed, cavern);
      assert.equal(cave.grid[cave.start.y][cave.start.x], 0, `seed ${seed} cavern ${cavern} start blocked`);
      assert.equal(cave.grid[cave.exit.y][cave.exit.x], 0, `seed ${seed} cavern ${cavern} exit blocked`);
      const reachable = new Set(flood(cave.grid, cave.start).map((cell) => `${cell.x},${cell.y}`));
      assert.ok(reachable.has(`${cave.exit.x},${cave.exit.y}`), `seed ${seed} cavern ${cavern} exit unreachable`);
      assert.ok(cave.lumens.length >= 12, `seed ${seed} cavern ${cavern} has ${cave.lumens.length} lumens`);
      for (const lumen of cave.lumens) {
        const x = Math.floor(lumen.x / TILE);
        const y = Math.floor(lumen.y / TILE);
        assert.ok(reachable.has(`${x},${y}`), `seed ${seed} cavern ${cavern} lumen unreachable`);
      }
    }
  }
});

test('a replayed Echo follows the recorded path exactly while undisturbed', () => {
  const first = startRun(7331);
  for (let frame = 0; frame < 600; frame += 1) {
    first.input = { x: Math.cos(frame * 0.01), y: Math.sin(frame * 0.01), dash: false };
    stepSimulation(first, 1);
    first.events.length = 0;
  }
  const recording = first.recording.slice(0, 600);
  const second = startRun(7331, { recording });
  second.player.x += TILE * 4;
  second.player.trail = [{ x: second.player.x, y: second.player.y }];
  assert.equal(second.echo.mode, 'replay');
  for (let frame = 1; frame <= recording.length; frame += 1) {
    second.input = botInput(second, second.player);
    stepSimulation(second, 1);
    second.events.length = 0;
    const expected = recording[frame] || recording[recording.length - 1];
    if (second.echo.mode !== 'replay') break;
    assert.ok(Math.abs(second.echo.x - expected.px) < 0.001, `Echo x diverged on frame ${frame}`);
    assert.ok(Math.abs(second.echo.y - expected.py) < 0.001, `Echo y diverged on frame ${frame}`);
  }
});

test('a decent bot keeps trails valid and lands in the tuned difficulty band', () => {
  const runs = 200;
  let firstCavernWins = 0;
  let fullRuns = 0;
  let shortestTrail = Infinity;
  for (let seed = 1; seed <= runs; seed += 1) {
    const state = startRun(seed);
    let firstCavernSeen = false;
    for (let frame = 0; frame < 13200 && state.phase === 'playing'; frame += 1) {
      state.input = botInput(state);
      stepSimulation(state, 1);
      state.events.length = 0;
      shortestTrail = Math.min(shortestTrail, state.player.health);
      assert.ok(Number.isFinite(state.player.health));
      assert.ok(Number.isFinite(state.player.x));
      assert.ok(Number.isFinite(state.player.y));
      assert.ok(state.player.health >= 0);
      if (state.caveIndex >= 1 && !firstCavernSeen) {
        firstCavernSeen = true;
        firstCavernWins += 1;
      }
    }
    if (state.phase === 'won') fullRuns += 1;
    assert.ok(Number.isFinite(state.player.health));
    assert.ok(state.player.health >= 0);
  }
  const firstRate = firstCavernWins / runs;
  const fullRate = fullRuns / runs;
  console.info(`bot difficulty: cavern 1 ${firstCavernWins}/${runs} (${(firstRate * 100).toFixed(1)}%), all 5 ${fullRuns}/${runs} (${(fullRate * 100).toFixed(1)}%), shortest trail ${shortestTrail}`);
  assert.ok(firstRate >= 0.8, `cavern 1 win rate too low: ${firstRate}`);
  assert.ok(fullRate >= 0.1 && fullRate <= 0.6, `full-run rate outside band: ${fullRate}`);
});
