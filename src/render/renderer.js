import { TILE } from '../sim/cave.js';
import { drawSprite, makeGlowSprite } from './sprites.js';

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const sprites = {
    gold: makeGlowSprite('rgba(255,196,84,1)', 54, 6),
    red: makeGlowSprite('rgba(255,72,32,1)', 54, 6),
    cyan: makeGlowSprite('rgba(168,248,255,1)', 28, 4),
    wall: makeGlowSprite('rgba(154,108,49,1)', 46, 12),
    danger: makeGlowSprite('rgba(255,26,26,1)', 38, 5)
  };
  const particles = [];
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let memoryCanvas = null;
  let memoryContext = null;
  let shake = 0;

  function resize(width, height, dpr) {
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function ensureMemory(cave) {
    if (memoryCanvas && memoryCanvas.width === cave.pixelWidth && memoryCanvas.height === cave.pixelHeight) return;
    memoryCanvas = document.createElement('canvas');
    memoryCanvas.width = cave.pixelWidth;
    memoryCanvas.height = cave.pixelHeight;
    memoryContext = memoryCanvas.getContext('2d');
    memoryContext.fillStyle = '#000';
    memoryContext.fillRect(0, 0, memoryCanvas.width, memoryCanvas.height);
  }

  function render(state, width, height, dt) {
    ensureMemory(state.cave);
    consumeEvents(state, particles);
    shake = reducedMotion ? 0 : Math.max(shake * (1 - dt * 7), state.screenShake * 9);
    updateParticles(particles, dt);
    lightWalls(state, memoryContext, sprites.wall);
    memoryContext.globalCompositeOperation = 'source-over';
    memoryContext.fillStyle = 'rgba(0,0,0,0.025)';
    memoryContext.fillRect(0, 0, memoryCanvas.width, memoryCanvas.height);

    const cameraX = state.player.x - width / 2;
    const cameraY = state.player.y - height / 2;
    const shakeX = reducedMotion ? 0 : (Math.sin(state.frame * 1.7) * shake);
    const shakeY = reducedMotion ? 0 : (Math.cos(state.frame * 2.1) * shake);
    context.save();
    context.globalCompositeOperation = 'source-over';
    context.fillStyle = '#000';
    context.fillRect(0, 0, width, height);
    context.translate(-cameraX + shakeX, -cameraY + shakeY);
    context.globalCompositeOperation = 'lighter';
    context.drawImage(memoryCanvas, 0, 0);
    drawExit(state, context);
    drawLumens(state, context, sprites.cyan);
    drawTrail(state.echo, context, sprites.red, '#ff451d');
    drawTrail(state.player, context, sprites.gold, '#ffc44f');
    drawDevourers(state, context, sprites.danger);
    drawParticles(particles, context, sprites);
    drawCollapse(state, context);
    context.restore();
    return { cameraX, cameraY };
  }

  return { render, resize, particles };
}

function lightWalls(state, memory, sprite) {
  memory.globalCompositeOperation = 'lighter';
  const lights = [state.player, state.echo];
  for (const light of lights) {
    if (light.dead) continue;
    const minX = Math.max(0, Math.floor((light.x - 210) / TILE));
    const maxX = Math.min(state.cave.width - 1, Math.floor((light.x + 210) / TILE));
    const minY = Math.max(0, Math.floor((light.y - 210) / TILE));
    const maxY = Math.min(state.cave.height - 1, Math.floor((light.y + 210) / TILE));
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        if (state.cave.grid[y][x] !== 1) continue;
        const wallX = x * TILE + TILE / 2;
        const wallY = y * TILE + TILE / 2;
        const distance = Math.hypot(wallX - light.x, wallY - light.y);
        if (distance > 210) continue;
        const strength = 0.7 * (1 - distance / 210);
        drawSprite(memory, sprite, wallX, wallY, 0.55, strength);
      }
    }
  }
}

function drawTrail(beam, context, sprite, strokeStyle) {
  if (beam.dead) return;
  context.strokeStyle = strokeStyle;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.lineWidth = beam.dashTimer > 0 ? 12 : 8;
  context.beginPath();
  const points = beam.trail;
  if (points.length) {
    context.moveTo(points[0].x, points[0].y);
    for (const point of points) context.lineTo(point.x, point.y);
    context.lineTo(beam.x, beam.y);
  }
  context.stroke();
  for (let index = 0; index < points.length; index += 4) drawSprite(context, sprite, points[index].x, points[index].y, 0.55, 0.24);
  drawSprite(context, sprite, beam.x, beam.y, beam.dashTimer > 0 ? 1.25 : 1);
}

function drawLumens(state, context, sprite) {
  for (const lumen of state.cave.lumens) {
    if (lumen.taken) continue;
    const pulse = 0.72 + Math.sin(state.frame * 0.09 + lumen.phase) * 0.18;
    drawSprite(context, sprite, lumen.x, lumen.y, lumen.rich ? 1.25 : 0.82, pulse);
    if (lumen.rich) {
      context.strokeStyle = 'rgba(205,255,255,0.85)';
      context.lineWidth = 1.5;
      context.beginPath();
      context.arc(lumen.x, lumen.y, 8, 0, Math.PI * 2);
      context.stroke();
    }
  }
}

function drawExit(state, context) {
  const x = (state.cave.exit.x + 0.5) * TILE;
  const y = (state.cave.exit.y + 0.5) * TILE;
  const pulse = 0.55 + Math.sin(state.frame * 0.05) * 0.2;
  context.strokeStyle = `rgba(151,247,255,${pulse})`;
  context.lineWidth = 5;
  context.beginPath();
  context.arc(x, y, 20, 0, Math.PI * 2);
  context.stroke();
  context.beginPath();
  context.arc(x, y, 7, 0, Math.PI * 2);
  context.fillStyle = 'rgba(213,255,255,0.9)';
  context.fill();
}

function drawDevourers(state, context, sprite) {
  for (const devourer of state.cave.devourers) {
    if (devourer.eyes <= 0 && !devourer.active) continue;
    const blink = devourer.active ? 0.9 : devourer.eyes;
    drawSprite(context, sprite, devourer.x, devourer.y, 0.72, blink * 0.6);
    context.fillStyle = `rgba(255,230,230,${blink})`;
    context.beginPath();
    context.ellipse(devourer.x - 7, devourer.y, 4, 6, 0, 0, Math.PI * 2);
    context.ellipse(devourer.x + 7, devourer.y, 4, 6, 0, 0, Math.PI * 2);
    context.fill();
  }
}

function drawCollapse(state, context) {
  if (!state.cave.photoFinish) return;
  const x = state.cave.collapsedX;
  context.globalCompositeOperation = 'source-over';
  context.fillStyle = '#000';
  context.fillRect(0, 0, x, state.cave.pixelHeight);
  context.globalCompositeOperation = 'lighter';
  context.strokeStyle = 'rgba(255,42,42,0.9)';
  context.lineWidth = 10;
  context.beginPath();
  context.moveTo(x, 0);
  context.lineTo(x, state.cave.pixelHeight);
  context.stroke();
}

function consumeEvents(state, particles) {
  for (const event of state.events) {
    if (event.type === 'lumen' || event.type === 'echoLumen') {
      for (let index = 0; index < 10; index += 1) {
        particles.push(makeParticle(event.x, event.y, index, event.type === 'lumen' ? 'cyan' : 'red', 70));
      }
    } else if (event.type === 'wallBurn' || event.type === 'echoWallBurn') {
      for (let index = 0; index < 9; index += 1) particles.push(makeParticle(event.x, event.y, index, 'gold', 105));
    } else if (event.type === 'merge' || event.type === 'win' || event.type === 'out') {
      for (let index = 0; index < 48; index += 1) particles.push(makeParticle(event.x, event.y, index, event.type === 'merge' ? 'gold' : 'cyan', 190));
    } else if (event.type === 'devourerWake') {
      for (let index = 0; index < 12; index += 1) particles.push(makeParticle(event.x, event.y, index, 'red', 85));
    }
  }
}

function makeParticle(x, y, index, kind, speed) {
  const angle = (index * 2.399963 + x * 0.01 + y * 0.01) % (Math.PI * 2);
  return { x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 1, kind };
}

function updateParticles(particles, dt) {
  for (let index = particles.length - 1; index >= 0; index -= 1) {
    const particle = particles[index];
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.vx *= 1 - dt * 1.5;
    particle.vy *= 1 - dt * 1.5;
    particle.life -= dt * 1.5;
    if (particle.life <= 0) particles.splice(index, 1);
  }
}

function drawParticles(particles, context, sprites) {
  for (const particle of particles) {
    const sprite = particle.kind === 'cyan' ? sprites.cyan : particle.kind === 'red' ? sprites.red : sprites.gold;
    drawSprite(context, sprite, particle.x, particle.y, 0.28, particle.life * 0.8);
  }
}
