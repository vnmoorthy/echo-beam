import assert from 'node:assert/strict';
import test from 'node:test';
import { generateCavern, isWall } from '../src/sim/cave.js';
import { gateAt, GATE_WARNING, toSegment } from '../src/sim/hurdles.js';
import { ARRIVALS, stageRules, STAGES } from '../src/sim/stages.js';
import { startRun, stepSimulation } from '../src/sim/step.js';

const NAMES = { gate: 'gates', blade: 'blades', mine: 'mines', gust: 'gusts' };

/** A quiet stage with one hurdle right in front of the player. */
function facing(kind, dash) {
  const state = startRun(5);
  const x = state.player.x + 60;
  const { y } = state.player;
  const shapes = {
    gate: { x1: x, y1: y - 90, x2: x, y2: y + 90, period: 1000, offset: 990 },
    blade: { x, y, arm: 80, turn: Math.PI / 2, spin: 0, angle: 0 },
    mine: { x: x + 20, y, fuse: null, spent: false }
  };
  state.cave.hurdles = [{ kind, x, y, ...shapes[kind] }];
  state.cave.rocks = [];
  state.cave.lumens = [];
  state.rivals.forEach((rival) => { rival.dead = true; });
  state.echo.dead = true;
  const { health } = state.player;
  for (let frame = 0; frame < 30; frame += 1) {
    state.input = { x: 1, y: 0, dash: dash && frame >= 8 };
    stepSimulation(state, 1);
  }
  const hit = state.events.some((event) => event.type === 'hurdleHit');
  assert.ok(state.player.x > x + 20, 'a hurdle never blocks the way for good');
  assert.equal(state.player.health < health - 30, hit);
  return hit;
}

test('gates, blades and mines hurt, and a well-timed dash passes them', () => {
  for (const kind of ['gate', 'blade', 'mine']) assert.equal(facing(kind, false), true, kind);
  for (const kind of ['gate', 'blade']) assert.equal(facing(kind, true), false, kind);
});

test('a gate always warns before it shuts', () => {
  const gate = { period: 2, offset: 0 };
  let warned = 0;
  for (let time = 0; time < 2; time += 1 / 60) {
    const { shut, warning } = gateAt(gate, time, 0.5);
    if (shut) break;
    if (warning > 0) warned += 1 / 60;
  }
  assert.ok(Math.abs(warned - GATE_WARNING) < 0.04);
  assert.equal(gateAt(gate, 1.5, 0.5).shut, true);
});

test('every stage has the hurdles its rules promise, off the start line and inside the cave', () => {
  for (let seed = 1; seed <= 15; seed += 1) {
    for (let index = 0; index < STAGES; index += 1) {
      const cave = generateCavern(seed, index);
      const rules = stageRules(index);
      for (const [kind, name] of Object.entries(NAMES)) assert.equal(cave.hurdles.filter((item) => item.kind === kind).length, rules[name]);
      const start = { x: (cave.start.x + 0.5) * 40, y: (cave.start.y + 0.5) * 40 };
      for (const item of cave.hurdles) {
        assert.equal(isWall(item, cave), false, `seed ${seed} stage ${index + 1} ${item.kind} is in rock`);
        const reach = item.kind === 'gate' ? toSegment(start, item.x1, item.y1, item.x2, item.y2) : Math.hypot(item.x - start.x, item.y - start.y) - (item.arm || 0);
        if (item.kind !== 'gust') assert.ok(reach > 60, `seed ${seed} stage ${index + 1} ${item.kind} is on the start line`);
      }
    }
  }
});

test('each new hurdle is announced in the stage where it first appears', () => {
  for (const [name, stage] of [['gates', 1], ['blades', 2], ['mines', 4], ['gusts', 8], ['darkSpeed', 12], ['blindness', 16]]) {
    assert.equal(stageRules(stage - 1)[name], 0);
    assert.ok(stageRules(stage)[name] > 0);
    assert.ok(ARRIVALS[stage]);
  }
});

test('the dark that follows burns whoever it catches', () => {
  const state = startRun(5);
  state.rules = { ...stageRules(12), fade: 0 };
  state.cave.collapsedX = state.player.x + 200;
  state.input = { x: 1, y: 0, dash: false };
  const { health } = state.player;
  stepSimulation(state, 30);
  assert.ok(state.player.health < health - 35);
});
