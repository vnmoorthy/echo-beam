import { botInput } from './ai.js';
import { hurtBeam, livingBeams } from './beams.js';
import { boonLevel, boonOffers, boonValue, grantBoon } from './boons.js';
import { isWall, TILE, tileCenter } from './cave.js';
import { updateDark, updateHurdles } from './hurdles.js';
import { atan2, cos, length, sin } from './math.js';
import { finishStage, rivalInput, updateLastChance, updatePace, updateSteals } from './rivals.js';
import { updateRocks } from './rocks.js';
import { createRun, nearPhotoFinish, nextCavern, STEP } from './state.js';
import { STAGES } from './stages.js';

const BEAM_RADIUS = 7;
const DIRECTIONS = 64;

export function startRun(seed, previous = {}) {
  return createRun(seed, previous);
}

export function stepSimulation(state, steps = 1) {
  const count = Math.max(0, Math.floor(steps));
  for (let index = 0; index < count; index += 1) stepOnce(state);
  return state;
}

/** Take one of the offered boons and enter the next cavern. */
export function chooseBoon(state, choice) {
  if (state.phase !== 'reward') return;
  const { offers, remaining } = state.stageResult;
  const index = offers[choice] ? choice : 0;
  state.picks.push(index);
  state.stageResult = null;
  state.taken = grantBoon(state.taken, offers[index]);
  nextCavern(state, grantBoon(state.player.boons, offers[index]), remaining);
  state.phase = 'playing';
}

function stepOnce(state) {
  if (state.phase !== 'playing') return;
  state.frame += 1;
  state.caveFrame += 1;
  state.time += STEP;
  state.caveTime += STEP;
  state.totalRunTime += STEP;
  state.slowMotion = Math.max(0, state.slowMotion - STEP);
  state.flash = Math.max(0, state.flash - STEP * 2);
  state.screenShake = Math.max(0, state.screenShake - STEP * 8);
  const code = steeringCode(state.input, state.recording.at(-1)?.code);
  const { player, echo } = state;
  state.recording.push({ code, cave: state.caveIndex, px: player.x, py: player.y });
  updatePace(state);
  moveBeam(state, player, steering(code), 'player');
  if (!echo.dead && !echo.finished) moveBeam(state, echo, echoDirection(state), 'echo');
  for (const rival of state.rivals) {
    if (!rival.dead && !rival.finished) moveBeam(state, rival, rivalInput(state, rival), 'rival');
  }
  const beams = [player, echo, ...state.rivals];
  for (const beam of beams) {
    if (beam.dead || beam.finished) continue;
    beam.health -= state.rules.fade * boonValue(beam, 'steady', 'fade') * STEP * (beam.toughness ?? 1);
    collectLumens(state, beam);
  }
  for (const beam of beams) updateTrail(beam);
  updateDevourers(state);
  updateRocks(state);
  updateHurdles(state);
  updateDark(state);
  updateSteals(state);
  handleMerge(state);
  updateChain(state);
  updatePhotoFinish(state);
  updateLastChance(state);
  for (const beam of beams) checkBeamLife(state, beam);
  if (state.phase === 'playing') updateExits(state);
}

/** Steering is rounded to 64 directions so that a whole run fits in a short text. */
function steeringCode(input, held) {
  if (Number.isInteger(input.code)) return input.code;
  const x = Number.isFinite(input.x) ? input.x : 0;
  const y = Number.isFinite(input.y) ? input.y : 0;
  const dash = input.dash ? 1 : 0;
  if (length(x, y) < 1e-9) return dash;
  const exact = atan2(y, x) / (Math.PI * 2) * DIRECTIONS;
  let turn = Math.round(exact);
  if (held > 1) {
    // Keep the last direction until the hand has clearly left it, so a trembling phone steers straight.
    const last = (held >> 1) - 1;
    const away = exact - last;
    if (Math.abs(away - Math.round(away / DIRECTIONS) * DIRECTIONS) < 0.75) turn = last;
  }
  return (((turn % DIRECTIONS) + DIRECTIONS) % DIRECTIONS + 1) * 2 + dash;
}

function steering(code) {
  const direction = code >> 1;
  if (!direction) return { x: 0, y: 0, dash: code % 2 === 1 };
  const angle = (direction - 1) / DIRECTIONS * Math.PI * 2;
  return { x: cos(angle), y: sin(angle), dash: code % 2 === 1 };
}

function echoDirection(state) {
  const { echo } = state;
  if (echo.mode === 'replay') {
    const frame = echo.replayFrom + state.caveFrame - 1;
    if (frame < echo.replayTo) return steering(state.previous.codes[frame]);
    echo.mode = 'ai';
  }
  return botInput(state, echo);
}

const EVENT_NAMES = {
  player: { dash: 'dash', burn: 'wallBurn' },
  echo: { dash: 'echoDash', burn: 'echoWallBurn' },
  rival: { dash: 'rivalDash', burn: 'rivalWallBurn' }
};

function wallBurn(state, beam) {
  return state.rules.wallBurn * boonValue(beam, 'skin', 'burn') * (beam.toughness ?? 1);
}

function moveBeam(state, beam, input, kind) {
  const startX = beam.x;
  const startY = beam.y;
  const desiredX = Number.isFinite(input.x) ? input.x : 0;
  const desiredY = Number.isFinite(input.y) ? input.y : 0;
  const desiredLength = length(desiredX, desiredY);
  if (desiredLength > 0.001) {
    const targetAngle = atan2(desiredY / desiredLength, desiredX / desiredLength);
    const currentAngle = atan2(beam.vy, beam.vx);
    let delta = targetAngle - currentAngle;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    const turn = Math.max(-0.19, Math.min(0.19, delta));
    const nextAngle = currentAngle + turn;
    beam.vx = cos(nextAngle);
    beam.vy = sin(nextAngle);
  } else {
    const currentLength = length(beam.vx, beam.vy) || 1;
    beam.vx /= currentLength;
    beam.vy /= currentLength;
  }
  if (input.dash && beam.dashCooldown <= 0 && beam.dashTimer <= 0 && beam.health > 28) {
    beam.dashTimer = 0.18;
    beam.dashCooldown = boonValue(beam, 'dash', 'wait');
    beam.health -= boonValue(beam, 'dash', 'cost');
    state.events.push({ type: EVENT_NAMES[kind].dash, x: beam.x, y: beam.y });
  }
  beam.dashTimer = Math.max(0, beam.dashTimer - STEP);
  beam.dashCooldown = Math.max(0, beam.dashCooldown - STEP);
  beam.invulnerable = Math.max(0, beam.invulnerable - STEP);
  beam.robbedGuard = Math.max(0, beam.robbedGuard - STEP);
  beam.wallBurnCooldown = Math.max(0, beam.wallBurnCooldown - STEP);
  const speed = state.rules.speed * beam.pace * (beam.dashTimer > 0 ? 1.85 : 1) * (state.cave.photoFinish ? 1.6 : 1);
  const distance = speed * STEP;
  const nextX = beam.x + beam.vx * distance;
  const nextY = beam.y + beam.vy * distance;
  let hitX = false;
  let hitY = false;
  if (!touchesWall(nextX, beam.y, state.cave)) beam.x = nextX;
  else hitX = true;
  if (!touchesWall(beam.x, nextY, state.cave)) beam.y = nextY;
  else hitY = true;
  if (hitX || hitY) {
    const slide = chooseSlide(state.cave, beam, input, hitX, hitY);
    beam.vx = slide.x;
    beam.vy = slide.y;
    beam.slideX = slide.x;
    beam.slideY = slide.y;
    const slideDistance = distance * 0.8;
    if (!touchesWall(beam.x + slide.x * slideDistance, beam.y + slide.y * slideDistance, state.cave)) {
      beam.x += slide.x * slideDistance;
      beam.y += slide.y * slideDistance;
    }
    beam.wallContact += STEP;
    beam.stationaryContact = length(beam.x - startX, beam.y - startY) < 0.001 ? beam.stationaryContact + STEP : 0;
    beam.longestStationaryContact = Math.max(beam.longestStationaryContact, beam.stationaryContact);
    beam.health = Math.max(0, beam.health - wallBurn(state, beam) * STEP);
    if (beam.wallBurnCooldown <= 0) {
      beam.wallBurnCooldown = 0.14;
      state.events.push({ type: EVENT_NAMES[kind].burn, x: beam.x, y: beam.y });
    }
    if (kind === 'echo' && state.echo.mode === 'replay') {
      state.echo.mode = 'ai';
      state.echo.disturbed = true;
      state.events.push({ type: 'echoDisturbed', x: beam.x, y: beam.y });
    }
  } else {
    beam.wallContact = 0;
    beam.stationaryContact = 0;
    beam.slideX = 0;
    beam.slideY = 0;
  }
}

function updateTrail(beam) {
  const head = beam.trail[beam.trail.length - 1];
  if (!head || length(beam.x - head.x, beam.y - head.y) >= 6) beam.trail.push({ x: beam.x, y: beam.y });
  let total = 0;
  for (let index = 1; index < beam.trail.length; index += 1) {
    total += length(beam.trail[index].x - beam.trail[index - 1].x, beam.trail[index].y - beam.trail[index - 1].y);
  }
  const targetLength = Math.max(0, Math.min(beam.maxTrail, beam.health));
  while (beam.trail.length > 1 && total > targetLength + 0.001) {
    const first = beam.trail[0];
    const second = beam.trail[1];
    const segment = length(second.x - first.x, second.y - first.y);
    if (total - segment >= targetLength || segment < 0.001) {
      beam.trail.shift();
      total -= segment;
    } else {
      const keep = (total - targetLength) / segment;
      first.x += (second.x - first.x) * keep;
      first.y += (second.y - first.y) * keep;
      total = targetLength;
    }
  }
}

function touchesWall(x, y, cave) {
  const minX = Math.floor((x - BEAM_RADIUS) / TILE);
  const maxX = Math.floor((x + BEAM_RADIUS) / TILE);
  const minY = Math.floor((y - BEAM_RADIUS) / TILE);
  const maxY = Math.floor((y + BEAM_RADIUS) / TILE);
  for (let cellY = minY; cellY <= maxY; cellY += 1) {
    for (let cellX = minX; cellX <= maxX; cellX += 1) {
      if (cellX >= 0 && cellY >= 0 && cellX < cave.width && cellY < cave.height && cave.grid[cellY][cellX] !== 1) continue;
      const nearestX = Math.max(cellX * TILE, Math.min(x, (cellX + 1) * TILE));
      const nearestY = Math.max(cellY * TILE, Math.min(y, (cellY + 1) * TILE));
      if (length(x - nearestX, y - nearestY) < BEAM_RADIUS) return true;
    }
  }
  return false;
}

function chooseSlide(cave, beam, input, hitX, hitY) {
  const candidates = [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }];
  const inputLength = length(input.x, input.y) || 1;
  let best = candidates[0];
  let bestScore = -Infinity;
  for (const candidate of candidates) {
    const open = !touchesWall(beam.x + candidate.x * 4, beam.y + candidate.y * 4, cave);
    const clearAhead = !touchesWall(beam.x + candidate.x * 18, beam.y + candidate.y * 18, cave);
    const tangent = hitX && !hitY ? candidate.x === 0 : hitY && !hitX ? candidate.y === 0 : true;
    const continued = candidate.x === beam.slideX && candidate.y === beam.slideY;
    const score = (open ? 100 : 0) + (clearAhead ? 3 : 0) + (tangent ? 10 : 0) + (continued ? 8 : 0)
      + (candidate.x * input.x + candidate.y * input.y) / inputLength * 3
      + candidate.x * beam.vx * 0.4 + candidate.y * beam.vy * 0.4;
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
}

function collectLumens(state, beam) {
  const reach = boonValue(beam, 'magnet', 'reach');
  for (const lumen of state.cave.lumens) {
    if (lumen.taken || length(beam.x - lumen.x, beam.y - lumen.y) > reach) continue;
    lumen.taken = true;
    beam.health = Math.min(beam.maxTrail, beam.health + (lumen.rich ? 32 : 18) * state.rules.crystal + 5 * boonLevel(beam, 'rich'));
    if (beam !== state.player) {
      state.events.push({ type: 'echoLumen', x: lumen.x, y: lumen.y, by: beam.color });
      continue;
    }
    state.chain += 1;
    state.chainTimer = 2.2;
    state.multiplier = Math.min(5, 1 + state.chain * 0.1);
    state.score += Math.round((lumen.rich ? 35 : 18) * state.multiplier);
    state.events.push({ type: 'lumen', x: lumen.x, y: lumen.y, rich: lumen.rich, note: state.chain });
  }
}

function updateChain(state) {
  if (state.chainTimer > 0) {
    state.chainTimer -= STEP;
    if (state.chainTimer <= 0) {
      state.chain = 0;
      state.multiplier = 1;
    }
  }
}

/** Devourers hunt the longest trail, whoever it belongs to. */
function updateDevourers(state) {
  const beams = livingBeams(state);
  const speed = state.rules.devourerSpeed * STEP;
  for (const devourer of state.cave.devourers) {
    if (!devourer.active) {
      devourer.delay -= STEP;
      devourer.eyes = devourer.delay < 0.7 ? 1 - devourer.delay / 0.7 : 0;
      if (devourer.delay > 0) continue;
      devourer.active = true;
      devourer.eyes = 1;
      state.events.push({ type: 'devourerWake', x: devourer.x, y: devourer.y });
      continue;
    }
    let target = null;
    for (const beam of beams) if (!target || beam.health > target.health) target = beam;
    if (!target) continue;
    const distance = length(target.x - devourer.x, target.y - devourer.y) || 1;
    let x = (target.x - devourer.x) / distance;
    let y = (target.y - devourer.y) / distance;
    if (isWall({ x: devourer.x + x * 28, y: devourer.y + y * 28 }, state.cave)) {
      const side = isWall({ x: devourer.x - y * 28, y: devourer.y + x * 28 }, state.cave);
      [x, y] = side ? [y, -x] : [-y, x];
    }
    devourer.x += x * speed;
    devourer.y += y * speed;
    for (const beam of beams) {
      if (length(beam.x - devourer.x, beam.y - devourer.y) < 24) {
        hurtBeam(state, beam, 78, beam === state.player ? 'devourer' : 'echoDevourer');
      }
    }
  }
}

function handleMerge(state) {
  if (state.echo.dead || state.echo.finished || state.player.dead) return;
  const distance = length(state.player.x - state.echo.x, state.player.y - state.echo.y);
  if (!state.mergeReady) {
    if (distance > 42) state.mergeReady = true;
    return;
  }
  if (distance > 24) return;
  state.player.health = Math.min(state.player.maxTrail, state.player.health + Math.max(0, state.echo.health));
  state.echo.health = 0;
  state.echo.dead = true;
  state.multiplier = 1;
  state.chain = 0;
  state.slowMotion = 0.5;
  state.flash = 1;
  state.screenShake = 1;
  state.merged = true;
  state.events.push({ type: 'merge', x: state.player.x, y: state.player.y });
}

function updatePhotoFinish(state) {
  if (!state.cave.photoFinish && nearPhotoFinish(state)) {
    state.cave.photoFinish = true;
    state.events.push({ type: 'photoFinish', x: state.player.x, y: state.player.y });
  }
  if (state.cave.photoFinish) {
    state.cave.collapsedX += 60 * STEP;
    if (state.echo.mode !== 'replay' && state.cave.collapsedX > state.echo.x - 12) {
      state.echo.health = 0;
      state.echo.dead = true;
      state.events.push({ type: 'echoOut', x: state.echo.x, y: state.echo.y });
    }
    if (state.cave.collapsedX > state.player.x - 12) {
      if (state.player.wallContact <= 0) state.player.health = Math.max(0, state.player.health - wallBurn(state, state.player) * STEP);
    }
  }
}

function updateExits(state) {
  const exit = tileCenter(state.cave.exit);
  const through = (beam) => !beam.dead && !beam.finished && length(beam.x - exit.x, beam.y - exit.y) < 34;
  const { player, echo } = state;
  for (const rival of state.rivals) {
    if (!through(rival)) continue;
    rival.finished = true;
    rival.finishFrame = state.frame;
    state.events.push({ type: 'rivalFinish', x: exit.x, y: exit.y, by: rival.color, name: rival.name });
  }
  if (through(echo)) {
    echo.finished = true;
    state.echoCaveFinish = true;
    state.echoFinishFrame = state.frame;
    state.events.push({ type: 'echoFinish', x: exit.x, y: exit.y });
  }
  if (!through(player)) return;
  player.finished = true;
  player.finishFrame = state.frame;
  state.playerCaveFinish = true;
  const result = finishStage(state);
  result.beatEcho = !state.echoCaveFinish || state.echoFinishFrame === state.frame;
  if (result.beatEcho) {
    result.bonus += 300;
    state.multiplier = Math.min(5, state.multiplier + 0.1);
    state.aheadFrames = Math.round(length(echo.x - exit.x, echo.y - exit.y) / (state.rules.speed * STEP));
  }
  state.score += result.bonus;
  state.stageResult = result;
  if (state.caveIndex === STAGES - 1) {
    state.phase = 'won';
    state.score += 5000;
    state.events.push({ type: 'win', x: exit.x, y: exit.y });
    return;
  }
  result.offers = boonOffers(state.seed, state.caveIndex, state.taken);
  state.phase = 'reward';
  state.events.push({ type: 'cavern', index: state.caveIndex + 1, place: result.place, x: exit.x, y: exit.y });
}

function checkBeamLife(state, beam) {
  if (!Number.isFinite(beam.health) || beam.health < 0) beam.health = 0;
  if (beam.dead || beam.finished || beam.health > 0) return;
  if (beam.boons.wind) {
    beam.boons = { ...beam.boons, wind: beam.boons.wind - 1 };
    beam.health = 100;
    beam.invulnerable = 1.5;
    state.flash = 0.6;
    state.events.push({ type: 'secondWind', x: beam.x, y: beam.y });
    return;
  }
  beam.dead = true;
  if (beam === state.player) {
    state.phase = 'dead';
    state.screenShake = 1;
    state.outReason ||= 'dark';
    state.events.push({ type: 'out', x: beam.x, y: beam.y });
  } else state.events.push({ type: beam === state.echo ? 'echoOut' : 'rivalOut', x: beam.x, y: beam.y, by: beam.color, name: beam.name });
}
