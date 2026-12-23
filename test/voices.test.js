import assert from 'node:assert/strict';
import test from 'node:test';
import { createVoices, lineFor, LINES } from '../src/audio/voices.js';

const known = new Set(Object.entries(LINES).flatMap(([who, lines]) => lines.map((line) => `${who}-${line}`)));

function fakeAudio() {
  const played = [];
  const context = {
    currentTime: 100,
    decodeAudioData: async (name) => ({ name, duration: 1 }),
    createBufferSource: () => ({ connect() {}, start() { played.push(this.buffer.name); }, stop() { played.push(`stop ${this.buffer.name}`); } })
  };
  return { context, played };
}

async function loaded(missing = []) {
  const audio = fakeAudio();
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const name = String(url).split('/').pop().replace('.mp3', '');
    return { ok: !missing.includes(name), arrayBuffer: async () => name };
  };
  const voices = createVoices(audio.context, {});
  await voices.load();
  globalThis.fetch = realFetch;
  return { ...audio, voices };
}

test('every event asks for a line that was recorded', () => {
  const rivals = ['fern', 'rosa', 'cobalt', 'iris'];
  const events = ['win', 'out', 'lastChance', 'merge', 'devourerWake'].map((type) => ({ type }));
  for (const place of [1, 2, 3, 4, 5]) events.push({ type: 'cavern', place });
  for (const by of rivals) events.push({ type: 'steal', by }, { type: 'rivalFinish', by }, { type: 'rivalOut', by }, { type: 'robbed', by: 'player', from: by });
  for (const event of events) assert.ok(known.has(lineFor(event).name), JSON.stringify(event));
  assert.equal(lineFor({ type: 'dash' }), null);
});

test('one voice speaks at a time and important lines cut in', async () => {
  const { context, played, voices } = await loaded();
  voices.handleEvents([{ type: 'rivalFinish', by: 'fern' }, { type: 'rivalFinish', by: 'rosa' }]);
  assert.deepEqual(played, ['fern-finish']);
  voices.handleEvents([{ type: 'lastChance' }]);
  assert.deepEqual(played.slice(1), ['stop fern-finish', 'announcer-last']);
  context.currentTime += 3;
  assert.equal(voices.say('announcer-last', 4), false, 'the same line does not repeat at once');
  assert.equal(voices.say('rosa-finish', 2), true);
});

test('a missing recording is silent and does not block the next line', async () => {
  const { voices } = await loaded(['fern-out']);
  assert.equal(voices.say('fern-out', 2), false);
  assert.equal(voices.say('rosa-out', 2), true);
});

test('each stage opens once, with rivals taking turns', async () => {
  const { context, played, voices } = await loaded();
  const state = { seed: 7, caveIndex: 0, caveFrame: 30, player: { health: 200 }, rivals: [{ color: 'fern' }, { color: 'rosa' }, { color: 'cobalt' }, { color: 'iris' }] };
  for (const index of [0, 1, 2, 3, 4, 19]) {
    state.caveIndex = index;
    voices.follow(state, 2, 5);
    voices.follow(state, 2, 5);
    context.currentTime += 15;
  }
  assert.deepEqual(played, ['announcer-start', 'rosa-start', 'cobalt-start', 'iris-start', 'announcer-welcome', 'announcer-final']);
});
