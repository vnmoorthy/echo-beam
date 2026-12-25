import assert from 'node:assert/strict';
import test from 'node:test';
import { botInput } from '../src/sim/ai.js';
import { STAGES } from '../src/sim/stages.js';
import { chooseBoon, startRun, stepSimulation } from '../src/sim/step.js';

const SEEDS = 60;
const REACTION_FRAMES = 12;

/** The bot steering like a person: 0.2 seconds late, never quite straight, and judging gates ahead of time. */
function personLike(seed) {
  const seen = [];
  return (state) => {
    seen.push(botInput(state, state.player, Infinity, REACTION_FRAMES / 60));
    const { x, y, dash } = seen.length > REACTION_FRAMES ? seen.shift() : seen[0];
    const wobble = Math.sin(state.frame * 0.03 + seed) * 0.35;
    return {
      x: x * Math.cos(wobble) - y * Math.sin(wobble),
      y: x * Math.sin(wobble) + y * Math.cos(wobble),
      dash: dash || (state.frame % 200 === 0 && state.player.health > 150)
    };
  };
}

function playAll(name, steer) {
  const result = { reached: [], won: 0, times: [] };
  for (let seed = 1; seed <= SEEDS; seed += 1) {
    const state = startRun(seed);
    const control = steer(seed);
    while (state.phase === 'playing' || state.phase === 'reward') {
      if (state.phase === 'reward') chooseBoon(state, (seed + state.caveIndex) % 3);
      state.input = control(state);
      stepSimulation(state, 1);
      state.events.length = 0;
      assert.ok(Number.isFinite(state.player.health) && state.player.health >= 0);
      assert.ok(Number.isFinite(state.player.x) && Number.isFinite(state.player.y));
      assert.ok(state.frame < 36000, `${name} seed ${seed} never ended`);
    }
    result.reached.push(state.phase === 'won' ? STAGES + 1 : state.caveIndex + 1);
    if (state.phase !== 'won') continue;
    result.won += 1;
    result.times.push(state.totalRunTime);
  }
  const share = (stage) => Math.round(result.reached.filter((item) => item >= stage).length / SEEDS * 100);
  console.info(`${name}: reaches ${[2, 5, 9, 13, 17, 20].map((stage) => `stage ${stage} ${share(stage)}%`).join(', ')}, wins ${result.won}/${SEEDS}`);
  for (const time of result.times) assert.ok(time > 150 && time < 420, `a winning run took ${time.toFixed(1)}s`);
  return share;
}

test('perfect reactions reach the deep stages but almost never the end', () => {
  const share = playAll('instant bot', () => (state) => botInput(state));
  assert.ok(share(2) >= 85);
  assert.ok(share(9) >= 40 && share(9) <= 90);
  assert.ok(share(STAGES + 1) <= 15);
});

test('a player who reacts like a person gets a fair start, then hits a wall', () => {
  const share = playAll('person-like bot', personLike);
  assert.ok(share(2) >= 60);
  assert.ok(share(5) >= 30 && share(5) <= 65);
  assert.ok(share(9) >= 8 && share(9) <= 35);
  assert.ok(share(17) <= 5);
});
