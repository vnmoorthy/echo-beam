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
      if (seed <= 40) {
        assert.ok(countTurns(cave.waypoints) >= 3 + cavern, `seed ${seed} cavern ${cavern} has too few turns`);
        assert.ok(cave.waypoints.some((point, index) => index > 0 && point.x < cave.waypoints[index - 1].x), `seed ${seed} cavern ${cavern} never turns left`);
        assert.ok(cave.forks.length >= 1, `seed ${seed} cavern ${cavern} has no rejoining fork`);
        if (cavern >= 1) assert.ok(cave.shortcut?.length > 2, `seed ${seed} cavern ${cavern} has no shortcut`);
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

test('holding one direction survives twelve seconds but rarely clears cavern 1', () => {
  const directions = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  for (const [x, y] of directions) {
    let clears = 0;
    let fullRuns = 0;
    for (let seed = 1; seed <= 50; seed += 1) {
      const state = startRun(seed);
      state.input = { x, y, dash: false };
      stepSimulation(state, 720);
      assert.equal(state.phase, 'playing', `direction ${x},${y} died on seed ${seed} at frame ${state.frame}`);
      assert.ok(state.player.longestStationaryContact < 0.5, `direction ${x},${y} stuck on seed ${seed}`);
      assert.ok(state.player.health > 0);
      if (seed <= 40) {
        for (let frame = 720; frame < 13200 && state.phase === 'playing'; frame += 1) {
          stepSimulation(state, 1);
          state.events.length = 0;
        }
        if (state.caveIndex >= 1 || state.phase === 'won') clears += 1;
        if (state.phase === 'won') fullRuns += 1;
      }
    }
    assert.ok(clears <= 2, `direction ${x},${y} cleared cavern 1 on ${clears} seeds`);
    assert.equal(fullRuns, 0, `direction ${x},${y} won a whole run`);
  }
});

test('wall contact slides instead of sticking', () => {
  for (let seed = 1; seed <= 50; seed += 1) {
    const state = startRun(seed);
    let cell;
    for (let y = 2; y < state.cave.height - 2 && !cell; y += 1) {
      for (let x = 2; x < state.cave.width - 2; x += 1) {
        if (state.cave.grid[y][x] === 0 && state.cave.grid[y][x + 1] === 1
          && (state.cave.grid[y - 1][x] === 0 || state.cave.grid[y + 1][x] === 0)) {
          cell = { x, y };
          break;
        }
      }
    }
    assert.ok(cell, `seed ${seed} has a sliding wall`);
    state.player.x = (cell.x + 1) * TILE - 8;
    state.player.y = (cell.y + 0.5) * TILE;
    state.player.vx = 1;
    state.player.vy = 0;
    state.player.trail = [{ x: state.player.x, y: state.player.y }];
    state.echo.dead = true;
    state.input = { x: 1, y: 0, dash: false };
    const start = { x: state.player.x, y: state.player.y };
    let longestContact = 0;
    for (let frame = 0; frame < 30; frame += 1) {
      stepSimulation(state, 1);
      longestContact = Math.max(longestContact, state.player.wallContact);
      state.events.length = 0;
    }
    const moved = Math.hypot(state.player.x - start.x, state.player.y - start.y);
    assert.ok(moved > 15, `seed ${seed} stuck for 0.5 seconds (${moved.toFixed(2)}px)`);
    assert.ok(longestContact > 0, `seed ${seed} never touched the test wall`);
  }
});

test('beam steps stay bounded with idle, delayed, and dashing bot input', () => {
  for (let seed = 1; seed <= 20; seed += 1) {
    const idle = startRun(seed);
    for (let frame = 0; frame < 300; frame += 1) {
      stepWithBoundedBeams(idle, seed, 'idle');
    }
    assert.equal(idle.phase, 'playing', `idle player died on seed ${seed}`);
    assert.ok(!idle.player.dead, `idle player is dead on seed ${seed}`);

    const delayed = startRun(seed);
    for (let frame = 0; frame < 300; frame += 1) {
      delayed.input = frame < 30 ? { x: 0, y: 0, dash: false } : botInput(delayed);
      stepWithBoundedBeams(delayed, seed, 'delayed');
    }

    const bot = startRun(seed);
    for (let frame = 0; frame < 13200 && bot.phase === 'playing'; frame += 1) {
      bot.input = { ...botInput(bot), dash: frame % 45 === 0 };
      stepWithBoundedBeams(bot, seed, 'bot');
    }
  }
});

test('route lumens form curved non-collinear groups', () => {
  for (let seed = 1; seed <= 100; seed += 1) {
    for (let cavern = 0; cavern < 5; cavern += 1) {
      const cave = generateCavern(seed, cavern);
      const groups = new Map();
      for (const lumen of cave.lumens) {
        if (!lumen.group.startsWith('route-')) continue;
        if (!groups.has(lumen.group)) groups.set(lumen.group, []);
        groups.get(lumen.group).push(lumen);
      }
      assert.equal(groups.size, 3);
      for (const [name, points] of groups) {
        assert.ok(points.length >= 5 && points.length <= 9);
        const first = points[0];
        const last = points[points.length - 1];
        const length = Math.hypot(last.x - first.x, last.y - first.y);
        const curved = points.some((point) => {
          return Math.abs((last.x - first.x) * (first.y - point.y) - (first.x - point.x) * (last.y - first.y)) / length > 4;
        });
        assert.ok(curved, `seed ${seed} cavern ${cavern} ${name} is collinear`);
      }
    }
  }
});

test('a decent bot keeps trails valid and lands in the tuned difficulty band', () => {
  const runs = 200;
  let firstCavernWins = 0;
  let fullRuns = 0;
  let reviewFirstCavernWins = 0;
  const reviewWinTimes = [];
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
    if (seed <= 40) {
      if (firstCavernSeen) reviewFirstCavernWins += 1;
      if (state.phase === 'won') {
        reviewWinTimes.push(state.totalRunTime);
        assert.ok(state.totalRunTime >= 60 && state.totalRunTime <= 110, `seed ${seed} winning run lasted ${state.totalRunTime.toFixed(1)}s`);
      }
    }
    assert.ok(Number.isFinite(state.player.health));
    assert.ok(state.player.health >= 0);
  }
  const firstRate = firstCavernWins / runs;
  const fullRate = fullRuns / runs;
  console.info(`bot difficulty: cavern 1 ${firstCavernWins}/${runs} (${(firstRate * 100).toFixed(1)}%), all 5 ${fullRuns}/${runs} (${(fullRate * 100).toFixed(1)}%), shortest trail ${shortestTrail}`);
  const reviewFullRate = reviewWinTimes.length / 40;
  const averageWinTime = reviewWinTimes.reduce((sum, time) => sum + time, 0) / reviewWinTimes.length;
  console.info(`review 2 bot: cavern 1 ${reviewFirstCavernWins}/40, all 5 ${reviewWinTimes.length}/40 (${(reviewFullRate * 100).toFixed(1)}%), winning time ${averageWinTime.toFixed(1)}s average (${Math.min(...reviewWinTimes).toFixed(1)}s to ${Math.max(...reviewWinTimes).toFixed(1)}s)`);
  assert.ok(firstRate >= 0.8, `cavern 1 win rate too low: ${firstRate}`);
  assert.ok(fullRate >= 0.1 && fullRate <= 0.6, `full-run rate outside band: ${fullRate}`);
  assert.ok(reviewFirstCavernWins >= 36, `review 2 cavern 1 win rate too low: ${reviewFirstCavernWins}/40`);
  assert.ok(reviewFullRate >= 0.2 && reviewFullRate <= 0.6, `review 2 full-run rate outside band: ${reviewFullRate}`);
});

function stepWithBoundedBeams(state, seed, mode) {
  const caveIndex = state.caveIndex;
  const previous = {
    player: { x: state.player.x, y: state.player.y },
    echo: { x: state.echo.x, y: state.echo.y }
  };
  stepSimulation(state, 1);
  state.events.length = 0;
  if (state.caveIndex !== caveIndex) return;
  for (const kind of ['player', 'echo']) {
    const distance = Math.hypot(state[kind].x - previous[kind].x, state[kind].y - previous[kind].y);
    assert.ok(distance <= 24, `${mode} seed ${seed} frame ${state.frame} ${kind} moved ${distance.toFixed(2)}px`);
  }
}

function countTurns(points) {
  let turns = 0;
  for (let index = 1; index < points.length - 1; index += 1) {
    const first = Math.atan2(points[index].y - points[index - 1].y, points[index].x - points[index - 1].x);
    const second = Math.atan2(points[index + 1].y - points[index].y, points[index + 1].x - points[index].x);
    let delta = Math.abs(second - first);
    if (delta > Math.PI) delta = Math.PI * 2 - delta;
    if (delta >= Math.PI / 4) turns += 1;
  }
  return turns;
}
