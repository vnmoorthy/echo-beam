import { boonsAt } from './boons.js';
import { generateCavern, TILE, tileCenter, worldToTile } from './cave.js';
import { length } from './math.js';
import { RIVALS } from './rivals.js';
import { stageRules, startsDepth } from './stages.js';

export { STEP } from './step-size.js';
export const MAX_TRAIL = 360;
export const START_TRAIL = 180;

export function createBeam(cave, color, boons = {}) {
  const start = tileCenter(cave.start);
  return {
    x: start.x,
    y: start.y,
    vx: 1,
    vy: 0,
    trail: [{ ...start }],
    health: START_TRAIL,
    maxTrail: MAX_TRAIL + 70 * (boons.long || 0),
    boons,
    shield: boons.shield || 0,
    pace: 1,
    invulnerable: 0,
    robbedGuard: 0,
    dashTimer: 0,
    dashCooldown: 0,
    wallBurnCooldown: 0,
    wallContact: 0,
    stationaryContact: 0,
    longestStationaryContact: 0,
    slideX: 0,
    slideY: 0,
    color,
    dead: false,
    finished: false,
    finishFrame: null,
    disturbed: false
  };
}

/**
 * previous: the run Echo replays. Either { recording, picks } from the last run in this tab,
 * or { codes, starts, picks, rich } from a decoded one.
 */
export function createRun(seed, previous = {}) {
  const echoRun = normalizePrevious(previous);
  const state = {
    seed,
    frame: 0,
    time: 0,
    caveIndex: 0,
    input: { x: 0, y: 0, dash: false },
    recording: [],
    picks: [],
    taken: {},
    previous: echoRun,
    lastRecording: echoRun ? previous.recording || echoRun.codes : null,
    score: 0,
    multiplier: 1,
    chain: 0,
    chainTimer: 0,
    slowMotion: 0,
    flash: 0,
    screenShake: 0,
    phase: 'playing',
    outReason: null,
    stageResult: null,
    events: [],
    totalRunTime: 0,
    aheadFrames: 0,
    merged: false
  };
  enterCavern(state, 0, {}, START_TRAIL, RIVALS.map((rival) => rival.id));
  return state;
}

export function nextCavern(state, boons, rivals) {
  const index = state.caveIndex + 1;
  // A new depth starts with a full light; otherwise most of what is left carries over.
  const health = startsDepth(index) ? Infinity : Math.max(110, state.player.health * 0.75) + (boons.long || 0) * 40;
  enterCavern(state, index, boons, health, rivals);
}

function enterCavern(state, index, boons, health, rivals) {
  const cave = generateCavern(state.seed, index);
  state.caveIndex = index;
  state.rules = stageRules(index);
  state.cave = cave;
  state.caveTime = 0;
  state.caveFrame = 0;
  state.player = createBeam(cave, 'player', boons);
  state.player.health = Math.min(state.player.maxTrail, health);
  state.echo = createEcho(state, cave, index);
  state.rivals = RIVALS.filter((rival) => rivals.includes(rival.id)).map((rival) => createRival(cave, rival, state.rules));
  state.playerCaveFinish = false;
  state.echoCaveFinish = false;
  state.echoFinishFrame = null;
  state.mergeReady = false;
  state.lastChance = null;
}

function createEcho(state, cave, index) {
  const { previous } = state;
  const start = previous?.starts[index];
  const replaying = start !== undefined && start < previous.codes.length;
  const echo = createBeam(cave, 'echo', replaying ? boonsAt(state.seed, previous.picks, index) : {});
  echo.mode = replaying ? 'replay' : 'ai';
  if (!replaying) return echo;
  echo.replayFrom = start;
  echo.replayTo = previous.starts[index + 1] ?? previous.codes.length;
  if (!previous.rich[index]) previous.rich[index] = richLumens(cave, previous.recording, start, echo.replayTo);
  for (const number of previous.rich[index]) if (cave.lumens[number]) cave.lumens[number].rich = true;
  return echo;
}

function createRival(cave, rival, rules) {
  const beam = createBeam(cave, rival.id);
  const lane = RIVALS.indexOf(rival);
  beam.name = rival.name;
  beam.lane = lane;
  beam.delay = 10 + lane * 14;
  beam.reach = rival.reach;
  beam.nerve = Math.min(1, rival.nerve + rules.rivalNerve);
  beam.basePace = rival.pace - 0.01 + rules.rivalPace;
  beam.pace = beam.basePace;
  beam.toughness = 0.45;
  beam.y += (lane % 2 ? 1 : -1) * (18 + Math.floor(lane / 2) * 20);
  beam.trail = [{ x: beam.x, y: beam.y }];
  return beam;
}

function normalizePrevious({ recording, codes, starts, picks = [], rich = [] }) {
  if (Array.isArray(codes)) return { codes, starts, picks, rich, recording: null };
  if (!Array.isArray(recording) || !recording.length) return null;
  const firsts = [];
  recording.forEach((item, frame) => {
    if (firsts[item.cave] === undefined) firsts[item.cave] = frame;
  });
  return { codes: recording.map((item) => item.code), starts: firsts, picks: [...picks], rich: [], recording };
}

/** Crystals near the path Echo took are worth more. */
function richLumens(cave, recording, from, to) {
  if (!recording) return [];
  const tiles = new Set();
  for (let index = from; index < to; index += 4) {
    const cell = worldToTile({ x: recording[index].px, y: recording[index].py }, cave);
    tiles.add(`${cell.x},${cell.y}`);
  }
  const rich = [];
  cave.lumens.forEach((lumen, number) => {
    const cell = worldToTile(lumen, cave);
    for (let y = cell.y - 1; y <= cell.y + 1; y += 1) {
      for (let x = cell.x - 1; x <= cell.x + 1; x += 1) {
        if (!tiles.has(`${x},${y}`)) continue;
        rich.push(number);
        return;
      }
    }
  });
  return rich;
}

export function distanceToExit(beam, cave) {
  const exit = tileCenter(cave.exit);
  return length(beam.x - exit.x, beam.y - exit.y);
}

export function nearPhotoFinish(state) {
  return distanceToExit(state.player, state.cave) < TILE * 8 || distanceToExit(state.echo, state.cave) < TILE * 8;
}
