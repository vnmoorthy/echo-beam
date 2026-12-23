import { STAGES } from './stages.js';
import { chooseBoon, startRun, stepSimulation } from './step.js';

const VERSION = 'E2';
const LONGEST_RUN = 60 * 60 * 15;

/**
 * A run as text: every steering step (64 directions, dash) with how long it was held, the boons picked,
 * and the Echo it raced. Playing it through the rules again gives the same score, which is how the
 * leaderboard checks entries and how other players come back as ghosts.
 */
export function encodeRun(state) {
  const parts = [VERSION, state.seed.toString(36), packInputs(state.recording), state.picks.join('')];
  const echo = state.previous;
  if (echo) parts.push(packInputs(echo.codes.map((code) => ({ code }))), echo.starts.map((item) => item.toString(36)).join('-'), echo.picks.join(''), echo.rich.map((list) => list.map((item) => item.toString(36)).join('-')).join('_'));
  return parts.join('.');
}

export function decodeRun(text) {
  const parts = String(text).trim().split('.');
  if (parts[0] !== VERSION || (parts.length !== 4 && parts.length !== 8)) throw new Error('Unknown run format');
  const seed = parseInt(parts[1], 36);
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error('Bad seed');
  const run = { seed, codes: unpackInputs(parts[2]), picks: unpackPicks(parts[3]), previous: null };
  if (parts.length === 8) {
    const rich = parts[7].split('_').slice(0, STAGES).map((list) => list ? list.split('-').map((item) => parseInt(item, 36)) : []);
    if (rich.flat().some((item) => !Number.isInteger(item) || item < 0 || item > 200)) throw new Error('Bad Echo');
    const starts = parts[5].split('-').slice(0, STAGES).map((item) => parseInt(item, 36));
    if (starts[0] !== 0 || starts.some((item) => !Number.isInteger(item) || item < 0)) throw new Error('Bad Echo');
    run.previous = { codes: unpackInputs(parts[4]), starts, picks: unpackPicks(parts[6]), rich };
  }
  return run;
}

/** Steps a recorded run alongside live play, or to its end. */
export function createPlayback(text) {
  const run = decodeRun(text);
  const state = startRun(run.seed, run.previous || {});
  let cursor = 0;
  function step() {
    if (state.phase === 'reward') chooseBoon(state, run.picks[state.picks.length] ?? 0);
    if (state.phase !== 'playing' || cursor >= run.codes.length) return false;
    state.input = { code: run.codes[cursor] };
    cursor += 1;
    stepSimulation(state, 1);
    state.events.length = 0;
    return state.phase === 'playing' || state.phase === 'reward';
  }
  return { state, step };
}

export function replayRun(text) {
  const playback = createPlayback(text);
  while (playback.step());
  return playback.state;
}

function packInputs(items) {
  const bytes = [];
  for (let index = 0; index < items.length;) {
    const { code, cave } = items[index];
    let count = 1;
    while (count < 255 && items[index + count]?.code === code && items[index + count].cave === cave) count += 1;
    // Direction 0 to 64 and dash fit in 8 bits: 65 directions, twice.
    bytes.push(code, count);
    index += count;
  }
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function unpackInputs(text) {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  const codes = [];
  for (let index = 0; index + 1 < binary.length; index += 2) {
    const code = binary.charCodeAt(index);
    const count = binary.charCodeAt(index + 1);
    if (code > 129) throw new Error('Bad steering');
    for (let item = 0; item < count; item += 1) codes.push(code);
    if (codes.length > LONGEST_RUN) throw new Error('Run is too long');
  }
  return codes;
}

function unpackPicks(text) {
  if (text.length >= STAGES || !/^[0-2]*$/.test(text)) throw new Error('Bad boons');
  return [...text].map(Number);
}
