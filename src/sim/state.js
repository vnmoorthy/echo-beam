import { generateCavern, TILE, tileCenter, worldToTile } from './cave.js';

export const STEP = 1 / 60;
export const MAX_TRAIL = 360;
export const START_TRAIL = 180;

export function createBeam(cave, color) {
  const start = tileCenter(cave.start);
  return {
    x: start.x,
    y: start.y,
    vx: 235,
    vy: 0,
    trail: [{ ...start }],
    health: START_TRAIL,
    invulnerable: 0,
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
    disturbed: false
  };
}

export function createRun(seed, previous = {}) {
  const cave = generateCavern(seed, 0);
  const player = createBeam(cave, 'player');
  const echo = createBeam(cave, 'echo');
  const recording = Array.isArray(previous.recording) ? previous.recording : null;
  if (recording) {
    echo.mode = 'replay';
    echo.recording = recording;
    markRichLumens(cave, recording);
  } else {
    echo.mode = 'ai';
    echo.recording = null;
  }
  return {
    seed,
    frame: 0,
    time: 0,
    caveIndex: 0,
    cave,
    player,
    echo,
    input: { x: 0, y: 0, dash: false },
    recording: [],
    lastRecording: recording,
    score: 0,
    multiplier: 1,
    chain: 0,
    chainTimer: 0,
    slowMotion: 0,
    flash: 0,
    screenShake: 0,
    phase: 'playing',
    events: [],
    caveTime: 0,
    totalRunTime: 0,
    playerCaveFinish: false,
    echoCaveFinish: false,
    echoFinishFrame: null,
    aheadFrames: 0,
    mergeReady: false,
    merged: false
  };
}

export function nextCavern(state) {
  state.caveIndex += 1;
  state.cave = generateCavern(state.seed, state.caveIndex);
  const retainedHealth = Math.max(110, state.player.health * 0.75);
  state.player = createBeam(state.cave, 'player');
  state.player.health = retainedHealth;
  const echoMode = state.echo.mode;
  const echoRecording = state.echo.recording;
  state.echo = createBeam(state.cave, 'echo');
  if (echoMode === 'replay' && echoRecording && state.frame < echoRecording.length) {
    state.echo.mode = 'replay';
    state.echo.recording = echoRecording;
    markRichLumens(state.cave, echoRecording);
  } else {
    state.echo.mode = 'ai';
    state.echo.recording = null;
  }
  state.caveTime = 0;
  state.playerCaveFinish = false;
  state.echoCaveFinish = false;
  state.echoFinishFrame = null;
  state.mergeReady = false;
  state.cave.photoFinish = false;
  state.cave.collapsedX = 0;
}

function markRichLumens(cave, recording) {
  const richTiles = new Set();
  for (let index = 0; index < recording.length; index += 4) {
    const item = recording[index];
    const cell = worldToTile({ x: item.px, y: item.py }, cave);
    richTiles.add(`${cell.x},${cell.y}`);
  }
  for (const lumen of cave.lumens) {
    const cell = worldToTile(lumen, cave);
    for (let y = cell.y - 1; y <= cell.y + 1; y += 1) {
      for (let x = cell.x - 1; x <= cell.x + 1; x += 1) {
        if (richTiles.has(`${x},${y}`)) lumen.rich = true;
      }
    }
  }
}

export function distanceToExit(beam, cave) {
  const exit = tileCenter(cave.exit);
  return Math.hypot(beam.x - exit.x, beam.y - exit.y);
}

export function nearPhotoFinish(state) {
  return distanceToExit(state.player, state.cave) < TILE * 8 || distanceToExit(state.echo, state.cave) < TILE * 8;
}
