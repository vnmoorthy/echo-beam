import { isWall, TILE, tileCenter } from './cave.js';
import { botInput } from './ai.js';
import { createRun, MAX_TRAIL, nearPhotoFinish, nextCavern, STEP } from './state.js';

const BEAM_RADIUS = 7;
const WALL_BURN_PER_SECOND = 14;

export function startRun(seed, previous = {}) {
  return createRun(seed, previous);
}

export function stepSimulation(state, steps = 1) {
  const count = Math.max(0, Math.floor(steps));
  for (let index = 0; index < count; index += 1) stepOnce(state);
  return state;
}

function stepOnce(state) {
  if (state.phase !== 'playing') return;
  state.frame += 1;
  state.time += STEP;
  state.caveTime += STEP;
  state.totalRunTime += STEP;
  state.slowMotion = Math.max(0, state.slowMotion - STEP);
  state.flash = Math.max(0, state.flash - STEP * 2);
  state.screenShake = Math.max(0, state.screenShake - STEP * 8);
  const playerInput = normalize(state.input);
  state.recording.push({
    dirX: playerInput.x,
    dirY: playerInput.y,
    dash: Boolean(state.input.dash),
    px: state.player.x,
    py: state.player.y
  });
  moveBeam(state, state.player, playerInput, 'player');
  if (!state.echo.dead && !state.echo.finished) {
    const echoInput = echoDirection(state);
    moveBeam(state, state.echo, echoInput, 'echo');
  }
  updateTrail(state.player);
  updateTrail(state.echo);
  collectLumens(state, state.player, true);
  collectLumens(state, state.echo, false);
  updateDevourers(state);
  handleMerge(state);
  updateChain(state);
  updatePhotoFinish(state);
  updateExits(state);
  checkBeamLife(state, state.player, 'out');
  checkBeamLife(state, state.echo, 'echoOut');
}

function normalize(input) {
  const x = Number.isFinite(input.x) ? input.x : 0;
  const y = Number.isFinite(input.y) ? input.y : 0;
  const length = Math.hypot(x, y);
  if (!length) return { x: 0, y: 0, dash: Boolean(input.dash) };
  return { x: x / length, y: y / length, dash: Boolean(input.dash) };
}

function echoDirection(state) {
  const recording = state.echo.recording;
  if (state.echo.mode === 'replay' && recording && state.frame <= recording.length) {
    const item = recording[Math.min(state.frame - 1, recording.length - 1)];
    return { x: item.dirX, y: item.dirY, dash: item.dash };
  }
  if (state.echo.mode === 'replay') state.echo.mode = 'ai';
  return botInput(state, state.echo);
}

function moveBeam(state, beam, input, kind) {
  const startX = beam.x;
  const startY = beam.y;
  const desiredX = Number.isFinite(input.x) ? input.x : 0;
  const desiredY = Number.isFinite(input.y) ? input.y : 0;
  const desiredLength = Math.hypot(desiredX, desiredY);
  if (desiredLength > 0.001) {
    const targetAngle = Math.atan2(desiredY / desiredLength, desiredX / desiredLength);
    const currentAngle = Math.atan2(beam.vy, beam.vx);
    let delta = targetAngle - currentAngle;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    const turn = Math.max(-0.19, Math.min(0.19, delta));
    const nextAngle = currentAngle + turn;
    beam.vx = Math.cos(nextAngle);
    beam.vy = Math.sin(nextAngle);
  } else {
    const currentLength = Math.hypot(beam.vx, beam.vy) || 1;
    beam.vx /= currentLength;
    beam.vy /= currentLength;
  }
  if (input.dash && beam.dashCooldown <= 0 && beam.dashTimer <= 0 && beam.health > 28) {
    beam.dashTimer = 0.18;
    beam.dashCooldown = 0.65;
    beam.health -= 18;
    state.events.push({ type: kind === 'player' ? 'dash' : 'echoDash', x: beam.x, y: beam.y });
  }
  beam.dashTimer = Math.max(0, beam.dashTimer - STEP);
  beam.dashCooldown = Math.max(0, beam.dashCooldown - STEP);
  beam.invulnerable = Math.max(0, beam.invulnerable - STEP);
  beam.wallBurnCooldown = Math.max(0, beam.wallBurnCooldown - STEP);
  const speed = 235 * (beam.dashTimer > 0 ? 1.85 : 1) * (state.cave.photoFinish ? 1.6 : 1);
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
    beam.stationaryContact = Math.hypot(beam.x - startX, beam.y - startY) < 0.001 ? beam.stationaryContact + STEP : 0;
    beam.longestStationaryContact = Math.max(beam.longestStationaryContact, beam.stationaryContact);
    beam.health = Math.max(0, beam.health - WALL_BURN_PER_SECOND * STEP);
    if (beam.wallBurnCooldown <= 0) {
      beam.wallBurnCooldown = 0.14;
      state.events.push({ type: kind === 'player' ? 'wallBurn' : 'echoWallBurn', x: beam.x, y: beam.y });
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
  if (!head || Math.hypot(beam.x - head.x, beam.y - head.y) >= 6) beam.trail.push({ x: beam.x, y: beam.y });
  let length = 0;
  for (let index = 1; index < beam.trail.length; index += 1) {
    length += Math.hypot(beam.trail[index].x - beam.trail[index - 1].x, beam.trail[index].y - beam.trail[index - 1].y);
  }
  const targetLength = Math.max(0, Math.min(MAX_TRAIL, beam.health));
  while (beam.trail.length > 1 && length > targetLength + 0.001) {
    const first = beam.trail[0];
    const second = beam.trail[1];
    const segment = Math.hypot(second.x - first.x, second.y - first.y);
    if (length - segment >= targetLength || segment < 0.001) {
      beam.trail.shift();
      length -= segment;
    } else {
      const keep = (length - targetLength) / segment;
      first.x += (second.x - first.x) * keep;
      first.y += (second.y - first.y) * keep;
      length = targetLength;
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
      if (Math.hypot(x - nearestX, y - nearestY) < BEAM_RADIUS) return true;
    }
  }
  return false;
}

function chooseSlide(cave, beam, input, hitX, hitY) {
  const candidates = [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }];
  const inputLength = Math.hypot(input.x, input.y) || 1;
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

function collectLumens(state, beam, isPlayer) {
  if (beam.dead || beam.finished) return;
  for (const lumen of state.cave.lumens) {
    if (lumen.taken || Math.hypot(beam.x - lumen.x, beam.y - lumen.y) > 22) continue;
    lumen.taken = true;
    beam.health = Math.min(MAX_TRAIL, beam.health + (lumen.rich ? 32 : 18));
    if (isPlayer) {
      state.chain += 1;
      state.chainTimer = 2.2;
      state.multiplier = Math.min(5, 1 + state.chain * 0.1);
      state.score += Math.round((lumen.rich ? 35 : 18) * state.multiplier);
      state.events.push({ type: 'lumen', x: lumen.x, y: lumen.y, rich: lumen.rich, note: state.chain });
    } else {
      state.events.push({ type: 'echoLumen', x: lumen.x, y: lumen.y });
    }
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

function updateDevourers(state) {
  for (const devourer of state.cave.devourers) {
    if (devourer.active) {
      const target = state.player.health >= state.echo.health ? state.player : state.echo;
      if (target.dead || target.finished) continue;
      const dx = target.x - devourer.x;
      const dy = target.y - devourer.y;
      const length = Math.hypot(dx, dy) || 1;
      let x = dx / length;
      let y = dy / length;
      if (isWall({ x: devourer.x + x * 28, y: devourer.y + y * 28 }, state.cave)) {
        const side = isWall({ x: devourer.x - y * 28, y: devourer.y + x * 28 }, state.cave);
        const newX = side ? y : -y;
        const newY = side ? -x : x;
        x = newX;
        y = newY;
      }
      devourer.x += x * 168 * STEP;
      devourer.y += y * 168 * STEP;
      for (const beam of [state.player, state.echo]) {
        if (beam.dead || beam.finished || beam.invulnerable > 0) continue;
        if (beam === state.player && beam.dashTimer > 0) continue;
        if (Math.hypot(beam.x - devourer.x, beam.y - devourer.y) < 24) {
          beam.health -= 78;
          beam.invulnerable = 0.45;
          state.events.push({ type: beam === state.player ? 'devourer' : 'echoDevourer', x: beam.x, y: beam.y });
        }
      }
    } else {
      devourer.delay -= STEP;
      devourer.eyes = devourer.delay < 0.7 ? 1 - devourer.delay / 0.7 : 0;
      if (devourer.delay <= 0) {
        devourer.active = true;
        devourer.eyes = 1;
        state.events.push({ type: 'devourerWake', x: devourer.x, y: devourer.y });
      }
    }
  }
}

function handleMerge(state) {
  if (state.echo.dead || state.echo.finished || state.player.dead) return;
  const distance = Math.hypot(state.player.x - state.echo.x, state.player.y - state.echo.y);
  if (!state.mergeReady) {
    if (distance > 42) state.mergeReady = true;
    return;
  }
  if (distance > 24) return;
  state.player.health = Math.min(MAX_TRAIL, state.player.health + Math.max(0, state.echo.health));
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
      if (state.player.wallContact <= 0) state.player.health = Math.max(0, state.player.health - WALL_BURN_PER_SECOND * STEP);
    }
  }
}

function updateExits(state) {
  const exit = tileCenter(state.cave.exit);
  if (!state.player.finished && Math.hypot(state.player.x - exit.x, state.player.y - exit.y) < 34) {
    state.playerCaveFinish = true;
    state.player.finished = true;
    if (state.caveIndex === 4) {
      state.phase = 'won';
      state.score += 1200;
      state.events.push({ type: 'win', x: exit.x, y: exit.y });
      return;
    }
    if (!state.echoCaveFinish) {
      state.score += 450;
      state.multiplier = Math.min(5, state.multiplier + 0.1);
      state.aheadFrames = Math.round(Math.hypot(state.echo.x - exit.x, state.echo.y - exit.y) / (235 * STEP));
    }
    state.events.push({ type: 'cavern', index: state.caveIndex + 1, x: exit.x, y: exit.y });
    nextCavern(state);
  }
  if (!state.echo.finished && Math.hypot(state.echo.x - exit.x, state.echo.y - exit.y) < 34) {
    state.echoCaveFinish = true;
    state.echo.finished = true;
    state.echoFinishFrame = state.frame;
    state.events.push({ type: 'echoFinish', x: exit.x, y: exit.y });
  }
}

function checkBeamLife(state, beam, eventType) {
  if (!Number.isFinite(beam.health)) beam.health = 0;
  if (beam.health < 0) beam.health = 0;
  if (!beam.dead && beam.health <= 0) {
    beam.dead = true;
    state.events.push({ type: eventType, x: beam.x, y: beam.y });
    if (beam === state.player) {
      state.phase = 'dead';
      state.screenShake = 1;
    }
  }
}
