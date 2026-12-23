import assert from 'node:assert/strict';
import test from 'node:test';
import { botInput } from '../src/sim/ai.js';
import { dailySeed } from '../src/sim/random.js';
import { decodeRun, encodeRun, replayRun } from '../src/sim/replay.js';
import { chooseBoon, startRun, stepSimulation } from '../src/sim/step.js';
import { ghostRuns, postLink, raceLink, readRaceLink } from '../src/ui/board.js';
import { addScore } from '../tools/update-leaderboard.mjs';

const DAY = '2026-12-22';

function play(seed, previous) {
  const state = startRun(seed, previous);
  while (state.phase === 'playing' || state.phase === 'reward') {
    if (state.phase === 'reward') chooseBoon(state, state.caveIndex % 3);
    state.input = { ...botInput(state), dash: state.frame % 240 === 0 };
    stepSimulation(state, 1);
    state.events.length = 0;
  }
  return state;
}

const post = (login, body) => ({ user: { login }, created_at: `${DAY}T12:00:00Z`, body });

test('an encoded run replays to the same score, with and without a previous run as Echo', () => {
  for (const seed of [3, 9, 77]) {
    const first = play(seed);
    const second = play(seed, { recording: first.recording, picks: first.picks });
    for (const state of [first, second]) {
      const replayed = replayRun(encodeRun(state));
      assert.equal(replayed.score, state.score);
      assert.equal(replayed.frame, state.frame);
      assert.equal(replayed.phase, state.phase);
      assert.equal(replayed.player.x, state.player.x);
    }
  }
});

test('the board keeps one checked best score per player', () => {
  const run = encodeRun(play(dailySeed(DAY).value));
  const empty = { daily: {}, all: [] };
  const first = addScore(empty, post('ana', `[score] 999999\n\`\`\`\n${run}\n\`\`\``));
  assert.equal(first.board.daily[DAY].length, 1);
  assert.equal(first.board.all[0].score, replayRun(run).score, 'the claimed score is ignored');
  const again = addScore(first.board, post('ana', run));
  assert.equal(again.board.daily[DAY].length, 1);
  const second = addScore(first.board, post('ben', run));
  assert.equal(second.board.all.length, 2);
  assert.deepEqual(ghostRuns(second.board, DAY).map((ghost) => ghost.name), ['ana', 'ben']);
});

test('bad posts change nothing', () => {
  const empty = { daily: {}, all: [] };
  for (const body of ['', 'hello $(rm -rf /)', 'E1.zz', 'E1.1.____.0', `E1.1.${'A'.repeat(40)}.`, 'E1.1.AAE.9']) {
    const { board, reply } = addScore(empty, post('eve', body));
    assert.deepEqual(board, empty, body);
    assert.ok(reply.length > 10);
  }
  assert.throws(() => decodeRun('E1.1.' + btoa(String.fromCharCode(2, 255).repeat(200)) + '.'), /too long/);
});

test('links carry a run', () => {
  const link = raceLink({ origin: 'https://a.b', pathname: '/echo-beam/' }, 'E1.9.AgE.0');
  assert.equal(readRaceLink(new URL(link).hash), 'E1.9.AgE.0');
  assert.equal(readRaceLink('#race=<script>'), null);
  assert.match(postLink(120, 'E1.9.AgE.0').url, /issues\/new\?title=%5Bscore%5D\+120&body=/);
  assert.equal(postLink(1, 'x'.repeat(9000)).needsPaste, true);
});
