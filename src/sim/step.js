import { isWall, tileCenter } from './cave.js';
import { botInput } from './ai.js';
import { createRun, nearPhotoFinish, nextCavern, STEP } from './state.js';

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
  const speed = 235 * (beam.dashTimer > 0 ? 1.85 : 1) * (state.cave.photoFinish ? 1.24 : 1);
  beam.x += beam.vx * speed * STEP;
  beam.y += beam.vy * speed * STEP;
  if (isWall(beam, state.cave)) {
    const safe = beam.trail[beam.trail.length - 1] || beam;
    beam.x = safe.x;
    beam.y = safe.y;
    const angle = Math.atan2(beam.vy, beam.vx) + (beam.vx >= 0 ? Math.PI / 2 : -Math.PI / 2);
    beam.vx = Math.cos(angle);
    beam.vy = Math.sin(angle);
    if (beam.invulnerable <= 0) {
      beam.health -= 32;
      beam.invulnerable = 0.22;
      state.events.push({ type: kind === 'player' ? 'wallBurn' : 'echoWallBurn', x: beam.x, y: beam.y });
      if (kind === 'echo' && state.echo.mode === 'replay') {
        state.echo.mode = 'ai';
        state.echo.disturbed = true;
        state.events.push({ type: 'echoDisturbed', x: beam.x, y: beam.y });
      }
    }
  }
}

function updateTrail(beam) {
  const head = beam.trail[beam.trail.length - 1];
  if (!head || Math.hypot(beam.x - head.x, beam.y - head.y) >= 10) beam.trail.push({ x: beam.x, y: beam.y });
  let length = 0;
  for (let index = 1; index < beam.trail.length; index += 1) {
    length += Math.hypot(beam.trail[index].x - beam.trail[index - 1].x, beam.trail[index].y - beam.trail[index - 1].y);
  }
  while (beam.trail.length > 2 && length > Math.max(0, beam.health)) {
    const removed = beam.trail.shift();
    length -= Math.hypot(beam.trail[0].x - removed.x, beam.trail[0].y - removed.y);
  }
}

function collectLumens(state, beam, isPlayer) {
  if (beam.dead || beam.finished) return;
  for (const lumen of state.cave.lumens) {
    if (lumen.taken || Math.hypot(beam.x - lumen.x, beam.y - lumen.y) > 22) continue;
    lumen.taken = true;
    beam.health = Math.min(520, beam.health + (lumen.rich ? 32 : 16));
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
  if (Math.hypot(state.player.x - state.echo.x, state.player.y - state.echo.y) > 24) return;
  state.player.health = Math.min(520, state.player.health + Math.max(0, state.echo.health));
  state.echo.health = 0;
  state.echo.dead = true;
  state.multiplier = 1;
  state.chain = 0;
  state.slowMotion = 0.5;
  state.flash = 1;
  state.screenShake = 1;
  state.events.push({ type: 'merge', x: state.player.x, y: state.player.y });
}

function updatePhotoFinish(state) {
  if (!state.cave.photoFinish && nearPhotoFinish(state)) {
    state.cave.photoFinish = true;
    state.events.push({ type: 'photoFinish', x: state.player.x, y: state.player.y });
  }
  if (state.cave.photoFinish) {
    state.cave.collapsedX += 105 * STEP;
    if (state.echo.mode !== 'replay' && state.cave.collapsedX > state.echo.x - 12) {
      state.echo.health = 0;
      state.echo.dead = true;
      state.events.push({ type: 'echoOut', x: state.echo.x, y: state.echo.y });
    }
    if (state.cave.collapsedX > state.player.x - 12) {
      state.player.health = 0;
      state.events.push({ type: 'out', x: state.player.x, y: state.player.y });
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
