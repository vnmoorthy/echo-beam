import { tileCenter } from '../sim/cave.js';
import { updateCamera } from './camera.js';
import { cacheCavern } from './cave.js';
import { drawExitArrow, drawNames } from './markers.js';
import { MINE_BLAST } from '../sim/hurdles.js';
import { RACERS } from './palette.js';
import { spawnParticles, updateParticles } from './particles.js';
import { drawSprite, makeGlowSprite, makeLightSprite } from './sprites.js';

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const sprites = {
    gold: makeGlowSprite('rgba(255,177,55,1)', 58, 5),
    red: makeGlowSprite('rgba(255,67,25,1)', 58, 5),
    cyan: makeGlowSprite('rgba(127,236,255,1)', 34, 3),
    danger: makeGlowSprite('rgba(255,35,28,1)', 42, 4),
    playerLight: makeLightSprite('rgba(255,224,176,1)', 420, 'rgba(255,248,220,1)'),
    echoLight: makeLightSprite('rgba(255,116,82,1)', 300),
    cyanLight: makeLightSprite('rgba(170,241,255,1)', 90),
    exitLight: makeLightSprite('rgba(177,248,255,1)', 170),
    memory: makeLightSprite('rgba(225,238,244,1)', 420)
  };
  const particles = [];
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let caveSource = null;
  let rock = null;
  let openPath = null;
  let lightLayer = null;
  let lightContext = null;
  let memoryLayer = null;
  let memoryContext = null;
  let camera = null;
  let shake = 0;

  function resize(width, height, dpr) {
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function ensureCavern(cave) {
    if (caveSource === cave) return;
    caveSource = cave;
    const cached = cacheCavern(cave);
    rock = cached.canvas;
    openPath = makeOpenPath(cached.contours);
    lightLayer = makeLayer(cave.pixelWidth, cave.pixelHeight);
    lightContext = lightLayer.getContext('2d');
    memoryLayer = makeLayer(cave.pixelWidth, cave.pixelHeight);
    memoryContext = memoryLayer.getContext('2d');
    memoryContext.fillStyle = '#000';
    memoryContext.fillRect(0, 0, cave.pixelWidth, cave.pixelHeight);
    camera = null;
    particles.length = 0;
  }

  function render(state, width, height, dt, options = {}) {
    ensureCavern(state.cave);
    spawnParticles(state.events, particles);
    updateParticles(particles, dt);
    shake = reducedMotion ? 0 : Math.max(Math.max(0, shake - dt * 28), state.screenShake * 7);
    rememberLight(state, memoryContext, sprites.memory);
    buildLightLayer(state, lightContext, memoryLayer, sprites);
    const view = updateCamera(state, width, height, dt, camera, reducedMotion);
    camera = view;
    const shakeX = Math.sin(state.frame * 1.7) * shake;
    const shakeY = Math.cos(state.frame * 2.1) * shake;

    context.save();
    context.globalCompositeOperation = 'source-over';
    context.globalAlpha = 1;
    context.fillStyle = '#000';
    context.fillRect(0, 0, width, height);
    context.translate(shakeX, shakeY);
    context.scale(view.scale, view.scale);
    context.translate(-view.x, -view.y);
    context.drawImage(rock, 0, 0);
    context.globalCompositeOperation = 'multiply';
    context.drawImage(lightLayer, 0, 0);
    context.globalCompositeOperation = 'lighter';
    drawExit(state, context, sprites, reducedMotion, openPath);
    drawLumens(state, context, sprites.cyan, reducedMotion, openPath);
    drawRocks(state, context);
    drawHurdles(state, context);
    for (const ghost of options.ghosts || []) drawSimpleTrail(ghost.beam, RACERS.ghost.css, 0.35, context);
    for (const rival of state.rivals) if (!rival.finished) drawSimpleTrail(rival, RACERS[rival.color].css, rival.dead ? 0.15 : 0.9, context);
    drawTrail(state.echo, context, sprites.red, 'echo', reducedMotion, state.frame, openPath);
    drawTrail(state.player, context, sprites.gold, 'player', reducedMotion, state.frame, openPath);
    drawDevourers(state, context, sprites.danger, openPath);
    drawParticles(particles, context, sprites);
    drawCollapse(state, context, openPath, options.showCollapse !== false);
    context.globalCompositeOperation = 'source-over';
    drawNames(state, options.ghosts || [], context);
    context.restore();

    drawExitArrow(state, context, view, width, height);
    if (state.flash > 0) {
      context.globalCompositeOperation = 'screen';
      context.fillStyle = `rgba(255,224,169,${state.flash * 0.34})`;
      context.fillRect(0, 0, width, height);
      context.globalCompositeOperation = 'source-over';
    }
    const playerScreenX = (state.player.x - view.x) * view.scale + shakeX;
    const playerScreenY = (state.player.y - view.y) * view.scale + shakeY;
    return { cameraX: view.x, cameraY: view.y, scale: view.scale, playerScreenX, playerScreenY };
  }

  return { render, resize, particles, kind: '2d' };
}

function makeLayer(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function makeOpenPath(contours) {
  const path = new Path2D();
  for (const loop of contours) {
    if (loop.length < 4) continue;
    path.moveTo(loop[0].x, loop[0].y);
    for (let index = 1; index < loop.length; index += 1) path.lineTo(loop[index].x, loop[index].y);
    path.closePath();
  }
  return path;
}

function rememberLight(state, memory, sprite) {
  memory.globalCompositeOperation = 'lighter';
  if (!state.player.dead) drawSprite(memory, sprite, state.player.x, state.player.y, 1, 0.035);
  if (!state.echo.dead) drawSprite(memory, sprite, state.echo.x, state.echo.y, 0.72, 0.018);
}

function buildLightLayer(state, light, memory, sprites) {
  light.globalCompositeOperation = 'source-over';
  light.globalAlpha = 1;
  light.fillStyle = '#000';
  light.fillRect(0, 0, state.cave.pixelWidth, state.cave.pixelHeight);
  light.globalCompositeOperation = 'lighter';
  light.globalAlpha = 0.26;
  light.drawImage(memory, 0, 0);
  light.globalAlpha = 1;
  if (!state.player.dead) drawSprite(light, sprites.playerLight, state.player.x, state.player.y, 1, 1);
  if (!state.echo.dead) drawSprite(light, sprites.echoLight, state.echo.x, state.echo.y, 1, 0.88);
  for (const lumen of state.cave.lumens) {
    if (!lumen.taken) drawSprite(light, sprites.cyanLight, lumen.x, lumen.y, lumen.rich ? 1.15 : 0.82, 0.58);
  }
  const exit = tileCenter(state.cave.exit);
  drawSprite(light, sprites.exitLight, exit.x, exit.y, 1, 0.9);
  for (const devourer of state.cave.devourers) {
    if (devourer.active || devourer.eyes > 0) drawSprite(light, sprites.echoLight, devourer.x, devourer.y, 0.22, 0.35);
  }
}

function drawTrail(beam, context, sprite, kind, reducedMotion, frame, openPath) {
  const points = beam.trail.length ? [...beam.trail, { x: beam.x, y: beam.y }] : [];
  if (points.length < 2) return;
  const player = kind === 'player';
  const alpha = beam.dead ? 0.25 : 1;
  const body = player ? '255,164,47' : '255,70,29';
  const core = player ? '255,244,198' : '255,194,132';
  context.save();
  context.clip(openPath, 'evenodd');
  context.globalCompositeOperation = 'lighter';
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.beginPath();
  context.moveTo(points[0].x, points[0].y);
  for (let index = 1; index < points.length; index += 1) context.lineTo(points[index].x, points[index].y);
  context.strokeStyle = `rgba(${body},${0.12 * alpha})`;
  context.lineWidth = beam.dashTimer > 0 ? 24 : 17;
  context.stroke();
  for (let index = 1; index < points.length; index += 1) {
    const amount = index / (points.length - 1);
    const first = points[index - 1];
    const second = points[index];
    context.beginPath();
    context.moveTo(first.x, first.y);
    context.lineTo(second.x, second.y);
    context.strokeStyle = `rgba(${body},${(0.25 + amount * 0.65) * alpha})`;
    context.lineWidth = (1.2 + amount * 8.5) * (beam.dashTimer > 0 ? 1.3 : 1);
    context.stroke();
    context.strokeStyle = `rgba(${core},${(0.18 + amount * 0.75) * alpha})`;
    context.lineWidth = 0.5 + amount * 2.2;
    context.stroke();
  }
  if (!reducedMotion && !beam.dead) {
    for (let index = 4; index < points.length; index += 7) {
      const angle = frame * 0.025 + index * 2.399963;
      const radius = 5 + Math.sin(frame * 0.07 + index) * 4;
      drawSprite(context, sprite, points[index].x + Math.cos(angle) * radius, points[index].y + Math.sin(angle) * radius, 0.13, 0.55 * alpha);
    }
  }
  if (!beam.dead) {
    drawSprite(context, sprite, beam.x, beam.y, beam.dashTimer > 0 ? 1.3 : 1, alpha);
    context.fillStyle = player ? '#fff7d7' : '#ffd0a3';
    context.beginPath();
    context.arc(beam.x, beam.y, beam.dashTimer > 0 ? 5 : 3.8, 0, Math.PI * 2);
    context.fill();
  }
  context.restore();
}

function drawSimpleTrail(beam, color, alpha, context) {
  context.save();
  context.globalAlpha = alpha;
  context.strokeStyle = color;
  context.lineCap = 'round';
  context.lineWidth = 5;
  context.beginPath();
  for (const point of beam.trail) context.lineTo(point.x, point.y);
  context.lineTo(beam.x, beam.y);
  context.stroke();
  context.restore();
}

function drawRocks(state, context) {
  context.save();
  context.globalCompositeOperation = 'source-over';
  for (const rock of state.cave.rocks) {
    if (rock.warning <= 0) continue;
    context.fillStyle = `rgba(0,0,0,${0.3 + rock.warning * 0.5})`;
    context.strokeStyle = `rgba(255,90,40,${rock.warning})`;
    context.lineWidth = 2;
    context.beginPath();
    context.arc(rock.x, rock.y, 36, 0, Math.PI * 2);
    context.fill();
    context.stroke();
  }
  context.restore();
}

function drawHurdles(state, context) {
  context.save();
  context.globalCompositeOperation = 'source-over';
  context.lineCap = 'round';
  for (const item of state.cave.hurdles) {
    context.beginPath();
    context.setLineDash([]);
    if (item.kind === 'gate') {
      if (!item.shut && item.warning <= 0) continue;
      if (!item.shut) context.setLineDash([8, 12]);
      context.strokeStyle = item.shut ? '#ff5a2a' : `rgba(255,90,42,${item.warning * 0.7})`;
      context.lineWidth = item.shut ? 7 : 3;
      context.moveTo(item.x1, item.y1);
      context.lineTo(item.x2, item.y2);
    } else if (item.kind === 'blade') {
      const x = Math.cos(item.angle) * item.arm;
      const y = Math.sin(item.angle) * item.arm;
      context.strokeStyle = '#ff5f8c';
      context.lineWidth = 7;
      context.moveTo(item.x - x, item.y - y);
      context.lineTo(item.x + x, item.y + y);
    } else if (item.kind === 'mine') {
      if (item.spent) continue;
      context.strokeStyle = item.fuse === null ? '#ff7a2a' : '#ffffff';
      context.lineWidth = 4;
      context.arc(item.x, item.y, item.fuse === null ? 11 : MINE_BLAST, 0, Math.PI * 2);
    } else {
      context.strokeStyle = `rgba(200,220,255,${0.08 + item.force * 0.35})`;
      context.lineWidth = 2;
      for (let lane = -2; lane <= 2; lane += 1) {
        const x = item.x - item.pushY * lane * 45;
        const y = item.y + item.pushX * lane * 45;
        context.moveTo(x - item.pushX * 60, y - item.pushY * 60);
        context.lineTo(x + item.pushX * 60, y + item.pushY * 60);
      }
    }
    context.stroke();
  }
  context.restore();
}

function drawLumens(state, context, sprite, reducedMotion, openPath) {
  for (const lumen of state.cave.lumens) {
    if (lumen.taken) continue;
    const pulse = reducedMotion ? 0.85 : 0.78 + Math.sin(state.frame * 0.09 + lumen.phase) * 0.18;
    drawSprite(context, sprite, lumen.x, lumen.y, lumen.rich ? 1.15 : 0.72, pulse);
  }
  context.save();
  context.clip(openPath, 'evenodd');
  for (const lumen of state.cave.lumens) {
    if (lumen.taken) continue;
    const pulse = reducedMotion ? 0.85 : 0.78 + Math.sin(state.frame * 0.09 + lumen.phase) * 0.18;
    context.fillStyle = `rgba(220,253,255,${0.75 * pulse})`;
    context.beginPath();
    context.arc(lumen.x, lumen.y, lumen.rich ? 3 : 2, 0, Math.PI * 2);
    context.fill();
    if (lumen.rich) {
      context.strokeStyle = 'rgba(205,255,255,0.72)';
      context.lineWidth = 1.2;
      context.beginPath();
      context.arc(lumen.x, lumen.y, 8, 0, Math.PI * 2);
      context.stroke();
    }
  }
  context.restore();
}

function drawExit(state, context, sprites, reducedMotion, openPath) {
  const { x, y } = tileCenter(state.cave.exit);
  const pulse = reducedMotion ? 0.85 : 0.82 + Math.sin(state.frame * 0.05) * 0.16;
  drawSprite(context, sprites.cyan, x, y, 2.1, pulse);
  context.save();
  context.clip(openPath, 'evenodd');
  context.translate(x, y);
  context.rotate(reducedMotion ? 0 : state.frame * 0.008);
  for (let ring = 0; ring < 3; ring += 1) {
    context.strokeStyle = `rgba(158,244,255,${(0.8 - ring * 0.18) * pulse})`;
    context.lineWidth = 3 - ring * 0.6;
    context.beginPath();
    context.arc(0, 0, 12 + ring * 8, ring * 1.7, Math.PI * 1.45 + ring * 1.7);
    context.stroke();
  }
  context.fillStyle = '#e5ffff';
  context.beginPath();
  context.arc(0, 0, 6, 0, Math.PI * 2);
  context.fill();
  context.restore();
}

function drawDevourers(state, context, sprite, openPath) {
  for (const devourer of state.cave.devourers) {
    if (devourer.eyes <= 0 && !devourer.active) continue;
    const blink = devourer.active ? 0.95 : Math.max(0.15, devourer.eyes);
    drawSprite(context, sprite, devourer.x, devourer.y, 0.8, blink * 0.75);
  }
  context.save();
  context.clip(openPath, 'evenodd');
  for (const devourer of state.cave.devourers) {
    if (devourer.eyes <= 0 && !devourer.active) continue;
    const blink = devourer.active ? 0.95 : Math.max(0.15, devourer.eyes);
    context.fillStyle = `rgba(255,230,220,${blink})`;
    context.beginPath();
    context.ellipse(devourer.x - 7, devourer.y, 4, 6, 0, 0, Math.PI * 2);
    context.ellipse(devourer.x + 7, devourer.y, 4, 6, 0, 0, Math.PI * 2);
    context.fill();
  }
  context.restore();
}

function drawCollapse(state, context, openPath, visible) {
  if (!visible || state.cave.collapsedX <= 0) return;
  const x = state.cave.collapsedX;
  context.save();
  context.clip(openPath, 'evenodd');
  context.globalCompositeOperation = 'source-over';
  context.fillStyle = 'rgba(0,0,0,0.96)';
  context.fillRect(0, 0, Math.max(0, x - 70), state.cave.pixelHeight);
  const darkness = context.createLinearGradient(x - 70, 0, x + 70, 0);
  darkness.addColorStop(0, 'rgba(0,0,0,0.96)');
  darkness.addColorStop(0.55, 'rgba(0,0,0,0.82)');
  darkness.addColorStop(1, 'rgba(0,0,0,0)');
  context.fillStyle = darkness;
  context.fillRect(x - 70, 0, 140, state.cave.pixelHeight);
  context.globalCompositeOperation = 'lighter';
  const glow = context.createLinearGradient(x - 3, 0, x + 22, 0);
  glow.addColorStop(0, 'rgba(255,52,35,0.42)');
  glow.addColorStop(1, 'rgba(255,52,35,0)');
  context.fillStyle = glow;
  context.fillRect(x - 3, 0, 25, state.cave.pixelHeight);
  context.strokeStyle = 'rgba(255,76,48,0.72)';
  context.lineWidth = 1.5;
  context.beginPath();
  context.moveTo(x, 0);
  context.lineTo(x, state.cave.pixelHeight);
  context.stroke();
  context.restore();
}

function drawParticles(particles, context, sprites) {
  for (const particle of particles) {
    const sprite = particle.kind === 'cyan' ? sprites.cyan : particle.kind === 'red' ? sprites.red : sprites.gold;
    drawSprite(context, sprite, particle.x, particle.y, 0.25, particle.life * 0.8);
  }
}
