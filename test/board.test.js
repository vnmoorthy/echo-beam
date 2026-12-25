import assert from 'node:assert/strict';
import test from 'node:test';
import { fromHex, publicKey, sign, toHex } from '../src/net/schnorr.js';
import { addEntry, checkRun, cleanName, makePost, newPosts, readPost } from '../src/net/scores.js';
import { botInput } from '../src/sim/ai.js';
import { dailySeed } from '../src/sim/random.js';
import { decodeRun, encodeRun, replayRun } from '../src/sim/replay.js';
import { chooseBoon, startRun, stepSimulation } from '../src/sim/step.js';
import { ghostRuns, raceLink, readRaceLink } from '../src/ui/board.js';

const DAY = '2026-12-22';
const NOON = Date.parse(`${DAY}T12:00:00Z`);
const ANA = fromHex('11'.repeat(32));
const BEN = fromHex('22'.repeat(32));
const EMPTY = { daily: {}, all: [] };

function play(seed, previous) {
  const state = startRun(seed, previous);
  while (state.phase === 'playing' || state.phase === 'reward') {
    if (state.phase === 'reward') chooseBoon(state, state.caveIndex % 3);
    state.input = botInput(state);
    stepSimulation(state, 1);
    state.events.length = 0;
  }
  return state;
}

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

test('signatures match the official BIP 340 example', async () => {
  const secret = fromHex('b7e151628aed2a6abf7158809cf4f3c762e7160f38b4da56a784d9045190cfef');
  assert.equal(toHex(publicKey(secret)), 'dff1d77f2a671c5f36183726db2341be58feae1da2deced843240f7b502ba659');
  const signature = await sign(fromHex('243f6a8885a308d313198a2e03707344a4093822299f31d0082efa98ec4e6c89'), secret, fromHex(`${'00'.repeat(31)}01`));
  assert.equal(toHex(signature), '6896bd60eeae296db48a229ff71dfe071bde413e6d43f917dc8dcf8c78de33418906d11ac976abccb20b091292bff4ea897efcb639ea871cfa95f6de339e4b0a');
});

test('a name is enough to get on the board, and the replay decides the score', async () => {
  const { value: seed } = dailySeed(DAY);
  const run = encodeRun(play(seed));
  const ana = await makePost({ name: 'Ana', run, seed, score: 99999999 }, ANA, NOON);
  const ben = await makePost({ name: 'Ana', run, seed, score: 5 }, BEN, NOON);
  let board = EMPTY;
  for (const post of newPosts(board, [ana, ben, ana], NOON)) board = addEntry(board, post, checkRun(post.run));
  assert.equal(board.all.length, 2, 'two players may share a name');
  assert.equal(board.daily[DAY].length, 2);
  assert.equal(board.all[0].score, replayRun(run).score, 'the claimed score is ignored');
  assert.equal(newPosts(board, [ana, ben], NOON).length, 0, 'known runs are not checked twice');
  assert.deepEqual(ghostRuns(board, DAY).map((ghost) => ghost.name), ['Ana', 'Ana']);
});

test('names are kept short, plain and polite', () => {
  assert.equal(cleanName('  Zoë   O\'Neil '), 'Zoë O\'Neil');
  assert.equal(cleanName('<img src=x onerror=alert(1)>'), 'img srcx onerror');
  assert.equal(cleanName('नरसिंह'), 'नरसिंह');
  assert.equal(cleanName('x'.repeat(50)).length, 16);
  for (const text of ['', '   ', null, 'sh1t', 'F U C K']) assert.equal(cleanName(text), '');
});

test('broken or hostile posts are ignored', async () => {
  const good = await makePost({ name: 'Ana', run: 'E3.1.AAECAwQF.0', seed: 1, score: 1 }, ANA, NOON);
  assert.ok(readPost(good, NOON));
  const change = (content) => ({ ...good, content: JSON.stringify({ name: 'Ana', run: 'E3.1.AAECAwQF.0', score: 1, ...content }) });
  for (const event of [{}, { ...good, kind: 1 }, { ...good, content: '{' }, { ...good, created_at: NOON / 1000 + 9999 },
    change({ name: '<b>' }), change({ name: '<b>Ana</b>' }), change({ run: 'E2.1.AAECAwQF.0' }), change({ run: 'x'.repeat(99999) }), change({ run: 5 })]) {
    assert.equal(readPost(event, NOON), null);
  }
  assert.throws(() => checkRun('E3.1.AAECAwQF.0'));
  assert.throws(() => checkRun('E3.1.____.0'));
  assert.throws(() => decodeRun(`E3.1.${btoa(String.fromCharCode(2, 255).repeat(230))}.`), /too long/);
});

test('links carry a run', () => {
  const link = raceLink({ origin: 'https://a.b', pathname: '/echo-beam/' }, 'E3.9.AgE.0');
  assert.equal(readRaceLink(new URL(link).hash), 'E3.9.AgE.0');
  assert.equal(readRaceLink('#race=<script>'), null);
});
