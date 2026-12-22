import assert from 'node:assert/strict';
import test from 'node:test';
import { TILE, tileCenter } from '../src/sim/cave.js';
import { startRun } from '../src/sim/step.js';
import { raceSummary, runSentence } from '../src/ui/result.js';

test('race summary identifies Echo ahead when the player dies first', () => {
  const state = startRun(19);
  const exit = tileCenter(state.cave.exit);
  state.echo.x = exit.x - TILE;
  state.echo.y = exit.y;
  state.phase = 'dead';
  state.player.health = 0;
  assert.match(raceSummary(state), /^Echo was \d+\.\ds ahead$/);
  assert.equal(runSentence(state), 'You reached no lumens this run.');
});

test('race summary identifies the player ahead from route distance', () => {
  const state = startRun(19);
  const exit = tileCenter(state.cave.exit);
  state.player.x = exit.x - TILE;
  state.player.y = exit.y;
  state.phase = 'dead';
  assert.match(raceSummary(state), /^You were \d+\.\ds ahead$/);
});

test('race summary uses actual finish order and elapsed time', () => {
  const state = startRun(19);
  state.phase = 'dead';
  state.echoCaveFinish = true;
  state.echoFinishFrame = 100;
  state.frame = 160;
  assert.equal(raceSummary(state), 'Echo was 1.0s ahead');
  assert.equal(runSentence(state), 'Echo reached the light first.');
});

test('winning summary never claims the loser was ahead', () => {
  const state = startRun(19);
  state.phase = 'won';
  state.player.finished = true;
  assert.match(raceSummary(state), /^You finished \d+\.\ds ahead$/);
});
