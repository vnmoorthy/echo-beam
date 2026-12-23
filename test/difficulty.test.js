import assert from 'node:assert/strict';
import test from 'node:test';
import { botInput } from '../src/sim/ai.js';
import { chooseBoon, startRun, stepSimulation } from '../src/sim/step.js';

const SEEDS = 100;
const REACTION_FRAMES = 12;

/** The bot steering like a person: 0.2 seconds late, never quite straight, dashing now and then. */
function personLike(seed) {
  const seen = [];
  return (state) => {
    seen.push(botInput(state));
    const { x, y } = seen.length > REACTION_FRAMES ? seen.shift() : seen[0];
    const wobble = Math.sin(state.frame * 0.03 + seed) * 0.35;
    return {
      x: x * Math.cos(wobble) - y * Math.sin(wobble),
      y: x * Math.sin(wobble) + y * Math.cos(wobble),
      dash: state.frame % 200 === 0 && state.player.health > 150
    };
  };
}

function playAll(name, steer) {
  const result = { firstStage: 0, won: 0, times: [] };
  for (let seed = 1; seed <= SEEDS; seed += 1) {
    const state = startRun(seed);
    const control = steer(seed);
    while (state.phase === 'playing' || state.phase === 'reward') {
      if (state.phase === 'reward') chooseBoon(state, seed % 3);
      state.input = control(state);
      stepSimulation(state, 1);
      state.events.length = 0;
      assert.ok(Number.isFinite(state.player.health) && state.player.health >= 0);
      assert.ok(Number.isFinite(state.player.x) && Number.isFinite(state.player.y));
      assert.ok(state.frame < 13200, `${name} seed ${seed} never ended`);
    }
    if (state.caveIndex > 0) result.firstStage += 1;
    if (state.phase !== 'won') continue;
    result.won += 1;
    result.times.push(state.totalRunTime);
  }
  console.info(`${name}: stage 1 ${result.firstStage}/${SEEDS}, all five ${result.won}/${SEEDS}, wins take ${Math.min(...result.times).toFixed(0)} to ${Math.max(...result.times).toFixed(0)}s`);
  for (const time of result.times) assert.ok(time > 40 && time < 130, `a winning run took ${time.toFixed(1)}s`);
  return result;
}

test('a player who reacts instantly wins often, but not always', () => {
  const { firstStage, won } = playAll('instant bot', () => botInput);
  assert.ok(firstStage >= 85);
  assert.ok(won >= 40 && won <= 85);
});

test('a player who reacts like a person clears stage 1 but seldom wins', () => {
  const { firstStage, won } = playAll('person-like bot', personLike);
  assert.ok(firstStage >= 65);
  assert.ok(won >= 6 && won <= 30);
});
