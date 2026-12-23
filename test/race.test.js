import assert from 'node:assert/strict';
import test from 'node:test';
import { hurtBeam } from '../src/sim/beams.js';
import { boonOffers, BOONS } from '../src/sim/boons.js';
import { tileCenter } from '../src/sim/cave.js';
import { atan2, cos, sin } from '../src/sim/math.js';
import { standings } from '../src/sim/rivals.js';
import { chooseBoon, startRun, stepSimulation } from '../src/sim/step.js';

function finish(state) {
  const exit = tileCenter(state.cave.exit);
  state.player.x = exit.x;
  state.player.y = exit.y;
  stepSimulation(state, 1);
}

test('every stage ends with a reward and one racer fewer', () => {
  const state = startRun(9);
  assert.equal(state.rivals.length, 4);
  for (let stage = 0; stage < 4; stage += 1) {
    finish(state);
    assert.equal(state.phase, 'reward');
    const { offers, place, eliminated } = state.stageResult;
    assert.equal(place, 1);
    assert.equal(eliminated.length, 1);
    assert.equal(new Set(offers).size, 3);
    const before = state.score;
    stepSimulation(state, 60);
    assert.equal(state.score, before, 'time stands still while choosing');
    chooseBoon(state, 1);
    assert.equal(state.phase, 'playing');
    assert.equal(state.caveIndex, stage + 1);
    assert.equal(state.player.boons[offers[1]] >= 1, true);
    assert.equal(state.rivals.length, 3 - stage);
  }
  finish(state);
  assert.equal(state.phase, 'won');
});

test('offers are fixed by the seed and skip owned rewards', () => {
  const owned = { skin: 1, dash: 1, magnet: 1, shield: 1 };
  assert.deepEqual(boonOffers(5, 2, owned), boonOffers(5, 2, owned));
  for (const id of boonOffers(5, 2, owned)) assert.ok(BOONS[id].repeat || !owned[id]);
});

test('shield and second wind each save the player once', () => {
  const state = startRun(9);
  state.player.shield = 1;
  state.player.boons = { wind: 1 };
  const { health } = state.player;
  assert.equal(hurtBeam(state, state.player, 50, 'rockHit'), false);
  assert.equal(state.player.health, health);
  state.player.invulnerable = 0;
  hurtBeam(state, state.player, 999, 'rockHit');
  stepSimulation(state, 1);
  assert.equal(state.phase, 'playing');
  state.player.health = 0;
  stepSimulation(state, 1);
  assert.equal(state.phase, 'dead');
});

test('the last racer left has a short time to escape', () => {
  const state = startRun(9);
  for (const rival of state.rivals) {
    rival.finished = true;
    rival.finishFrame = 1;
  }
  stepSimulation(state, 60);
  assert.ok(state.lastChance > 7 && state.lastChance < 9);
  assert.equal(standings(state).at(-1).name, 'You');
  stepSimulation(state, 60 * 9);
  assert.equal(state.phase, 'dead');
  assert.equal(state.outReason, 'last');
});

test('dashing through a rival steals its light', () => {
  const state = startRun(9);
  stepSimulation(state, 30);
  const [rival] = state.rivals;
  rival.x = state.player.x + 12;
  rival.y = state.player.y;
  const before = state.score;
  state.input = { x: 1, y: 0, dash: true };
  stepSimulation(state, 2);
  assert.ok(state.events.some((event) => event.type === 'steal'));
  assert.ok(state.score > before);
});

test('falling rocks warn, then hit whoever is under them', () => {
  const state = startRun(9);
  const [rock] = state.cave.rocks;
  let warned = false;
  for (let frame = 0; frame < 600; frame += 1) {
    state.player.x = rock.x;
    state.player.y = rock.y;
    state.player.health = 180;
    stepSimulation(state, 1);
    if (rock.warning > 0) warned = true;
    if (!state.events.some((event) => event.type === 'rockHit' && event.by === 'player')) continue;
    assert.ok(warned);
    return;
  }
  assert.fail('no rock fell in ten seconds');
});

test('the portable maths matches the built-in functions', () => {
  for (let index = -200; index <= 200; index += 1) {
    const angle = index * 0.137;
    assert.ok(Math.abs(sin(angle) - Math.sin(angle)) < 1e-9);
    assert.ok(Math.abs(cos(angle) - Math.cos(angle)) < 1e-9);
    const y = Math.sin(angle) * 3;
    const x = Math.cos(angle) * 5;
    assert.ok(Math.abs(atan2(y, x) - Math.atan2(y, x)) < 1e-9);
  }
});
