import { tileCenter } from '../../sim/cave.js';
import { updateCamera } from '../camera.js';
import { cavernContours } from '../cave.js';
import { drawExitArrow, drawNames } from '../markers.js';
import { DEPTH_TINTS, RACERS } from '../palette.js';
import { GUST_RADIUS, MINE_BLAST } from '../../sim/hurdles.js';
import { depthOf } from '../../sim/stages.js';
import { spawnParticles, updateParticles } from '../particles.js';
import { createBeamBatch, createFullscreen, createSpriteBatch, SHAPE } from './batches.js';
import { buildDistanceField } from './distance.js';
import { selectLights } from './lights.js';
import { createProgram } from './program.js';
import { createQuality } from './quality.js';
import * as glsl from './shaders.js';
import { createDistanceTexture, createTarget, deleteTarget } from './targets.js';
import { loadSurfaceTextures } from './textures.js';

const MAX_LIGHTS = 16;
const FIELD_SCALE = 4;
const TEXTURE_SIZE = 1024;
const TILE_SPAN = 540;
const PLAYER_BEAM = RACERS.player.beam;
const ECHO_BEAM = RACERS.echo.beam;
const CRYSTAL = [0.34, 0.74, 1];
const GATE = [1, 0.2, 0.06];
const BLADE = [1, 0.32, 0.5];
const MINE = [1, 0.3, 0.05];
const DUST = [0.75, 0.85, 1];
const PARTICLE_COLORS = { cyan: [0.4, 0.82, 1], red: [1, 0.14, 0.03], gold: [1, 0.55, 0.14], dust: [0.34, 0.27, 0.2] };

export function createGLRenderer(canvas, { onContextLost = () => {} } = {}) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('WebGL2 is unavailable');
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) {
    throw new Error('Renderable half-float targets are unavailable');
  }

  // Phones get the same picture with fewer shadow steps, lights and glow levels.
  const compact = window.matchMedia('(pointer: coarse)').matches;
  const budget = compact
    ? { resolution: 1.75, lights: 9, shadowSteps: 10, bloomLevels: 4 }
    : { resolution: 1.5, lights: MAX_LIGHTS, shadowSteps: 16, bloomLevels: 5 };
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const full = glsl.FULLSCREEN_VERTEX;
  const programs = {
    field: createProgram(gl, full, glsl.FIELD_FRAGMENT, 'cave field'),
    memory: createProgram(gl, full, glsl.MEMORY_FRAGMENT, 'memory'),
    cave: createProgram(gl, full, glsl.CAVE_FRAGMENT, 'lit cave'),
    beam: createProgram(gl, glsl.BEAM_VERTEX, glsl.BEAM_FRAGMENT, 'beam'),
    sprite: createProgram(gl, glsl.SPRITE_VERTEX, glsl.SPRITE_FRAGMENT, 'sprites'),
    downsample: createProgram(gl, full, glsl.DOWNSAMPLE_FRAGMENT, 'bloom downsample'),
    upsample: createProgram(gl, full, glsl.UPSAMPLE_FRAGMENT, 'bloom upsample'),
    finish: createProgram(gl, full, glsl.FINISH_FRAGMENT, 'finish')
  };
  const use = createUniformSetter(gl);
  const drawFullscreen = createFullscreen(gl);
  const beams = createBeamBatch(gl);
  const sprites = createSpriteBatch(gl);
  const surfaces = loadSurfaceTextures(gl);
  const quality = createQuality(budget.resolution);
  const particles = [];
  const lightPositions = new Float32Array(MAX_LIGHTS * 4);
  const lightColors = new Float32Array(MAX_LIGHTS * 4);
  const overlay = createOverlay(canvas);

  let cave = null;
  let field = null;
  let memory = [];
  let scene = null;
  let bloom = [];
  let camera = null;
  let shake = 0;
  let size = { width: 1, height: 1, dpr: 1 };
  let time = 0;

  function contextLost(event) {
    event.preventDefault();
    onContextLost();
  }
  canvas.addEventListener('webglcontextlost', contextLost);

  function resize(width, height, dpr) {
    size = { width, height, dpr };
    quality.setCeiling(Math.min(dpr, budget.resolution));
    overlay.resize(width, height, dpr);
    allocate();
  }

  function allocate() {
    canvas.width = Math.max(1, Math.floor(size.width * quality.scale));
    canvas.height = Math.max(1, Math.floor(size.height * quality.scale));
    canvas.style.width = `${size.width}px`;
    canvas.style.height = `${size.height}px`;
    for (const target of [scene, ...bloom]) deleteTarget(gl, target);
    scene = createTarget(gl, canvas.width, canvas.height);
    bloom = Array.from({ length: budget.bloomLevels }, (_, level) => createTarget(
      gl, Math.max(1, canvas.width >> (level + 1)), Math.max(1, canvas.height >> (level + 1))
    ));
  }

  /** Once per cavern: distance to the wall, then the broken, natural-looking version of it. */
  function enterCavern(next) {
    cave = next;
    camera = null;
    particles.length = 0;
    for (const target of [field, ...memory]) deleteTarget(gl, target);
    const distances = buildDistanceField(cavernContours(cave), cave.pixelWidth, cave.pixelHeight, FIELD_SCALE);
    const source = createDistanceTexture(gl, distances);
    field = createTarget(gl, cave.pixelWidth >> 1, cave.pixelHeight >> 1);
    memory = [0, 1].map(() => createTarget(gl, distances.width, distances.height));
    gl.disable(gl.BLEND);
    pass(programs.field, field, { uDistance: source, uWorldSize: [cave.pixelWidth, cave.pixelHeight] });
    gl.deleteTexture(source);
  }

  function pass(program, target, values) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.framebuffer : null);
    gl.viewport(0, 0, target ? target.width : canvas.width, target ? target.height : canvas.height);
    use(program, values);
    drawFullscreen();
  }

  function render(state, width, height, dt, options = {}) {
    const ghosts = options.ghosts || [];
    if (cave !== state.cave) enterCavern(state.cave);
    spawnParticles(state.events, particles);
    updateParticles(particles, dt);
    if (quality.update(dt)) allocate();
    if (!reducedMotion) time += dt;
    shake = reducedMotion ? 0 : Math.max(0, shake - dt * 28, state.screenShake * 7);
    camera = updateCamera(state, width, height, dt, camera, reducedMotion);
    const shakeX = Math.sin(state.frame * 1.7) * shake;
    const shakeY = Math.cos(state.frame * 2.1) * shake;
    const view = {
      uCamera: [camera.x - shakeX / camera.scale, camera.y - shakeY / camera.scale],
      uViewSize: [width / camera.scale, height / camera.scale]
    };
    const collapsing = options.showCollapse !== false && cave.collapsedX > 0;

    gl.disable(gl.BLEND);
    drawMemory(state, dt);
    drawCave(state, view, collapsing);
    drawEmissive(state, view, ghosts);
    drawBloom();
    pass(programs.finish, null, {
      uScene: scene.texture, uBloom: bloom[0].texture, uBloomStrength: 0.2 / budget.bloomLevels, uTime: time, uExposure: 1.12, uFlash: state.flash
    });
    drawMarkers(state, ghosts, width, height, shakeX, shakeY);

    return {
      cameraX: camera.x,
      cameraY: camera.y,
      scale: camera.scale,
      playerScreenX: (state.player.x - camera.x) * camera.scale + shakeX,
      playerScreenY: (state.player.y - camera.y) * camera.scale + shakeY
    };
  }

  /** Places the beams have lit stay faintly visible. */
  function drawMemory({ player, echo }, dt) {
    pass(programs.memory, memory[1], {
      uPrevious: memory[0].texture,
      uWorldSize: [cave.pixelWidth, cave.pixelHeight],
      uPlayer: [player.x, player.y, 470, player.dead ? 0 : 1],
      uEcho: [echo.x, echo.y, 330, echo.dead ? 0 : 0.7],
      uDelta: dt
    });
    memory.reverse();
  }

  function drawCave(state, view, collapsing) {
    const lights = selectLights(state, budget.lights);
    lights.forEach((light, index) => {
      lightPositions.set([light.x, light.y, light.height, light.radius], index * 4);
      lightColors.set([...light.color, light.intensity], index * 4);
    });
    pass(programs.cave, scene, {
      uField: field.texture,
      uMemory: memory[0].texture,
      uRockColor: surfaces['rock-color'],
      uFloorColor: surfaces['floor-color'],
      uRockDetail: surfaces['rock-detail'],
      uFloorDetail: surfaces['floor-detail'],
      uWorldSize: [cave.pixelWidth, cave.pixelHeight],
      ...view,
      'uLights[0]': lightPositions,
      'uLightColors[0]': lightColors,
      uLightCount: { int: lights.length },
      uShadowSteps: { int: budget.shadowSteps },
      uDetailLevel: Math.max(0, Math.log2(TEXTURE_SIZE / TILE_SPAN * view.uViewSize[0] / canvas.width)),
      uTime: time,
      uCollapseX: collapsing ? cave.collapsedX : -100000,
      uTint: DEPTH_TINTS[depthOf(cave.index)],
      uBlindness: state.rules.blindness
    });
  }

  function drawEmissive(state, view, ghosts) {
    const { player, echo } = state;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    sprites.begin();
    const exit = tileCenter(cave.exit);
    sprites.add(SHAPE.daylight, exit.x, exit.y, 150, 150, [0.62, 0.84, 1], 1, cave.index * 3.1 + 1);
    for (const lumen of cave.lumens) {
      if (lumen.taken) continue;
      const half = lumen.rich ? 27 : 19;
      const pulse = reducedMotion ? 1 : 1 + Math.sin(state.frame * 0.05 + lumen.phase) * 0.1;
      sprites.add(SHAPE.crystal, lumen.x, lumen.y - half * 0.2, half, half, CRYSTAL, pulse, (lumen.phase + lumen.x * 0.013 + lumen.y * 0.007) % 10);
    }
    for (const rock of cave.rocks || []) {
      if (rock.warning > 0) sprites.add(SHAPE.rock, rock.x, rock.y, 46, 46, [0.5, 0.42, 0.33], rock.warning, rock.offset);
    }
    for (const hurdle of cave.hurdles || []) drawHurdle(hurdle, state);
    for (const devourer of cave.devourers) {
      if (devourer.eyes <= 0 && !devourer.active) continue;
      const strength = devourer.active ? 0.97 : Math.max(0.15, devourer.eyes) * 0.8;
      sprites.add(SHAPE.devourer, devourer.x, devourer.y, 52, 46, [0, 0, 0], strength);
      sprites.add(SHAPE.eyes, devourer.x, devourer.y - 3, 15, 8, [1, 0.42, 0.16], strength);
    }
    use(programs.sprite, { ...view, uTime: time });
    sprites.draw();

    beams.begin();
    for (const ghost of ghosts) beams.add(ghost.beam, 11, [...RACERS.ghost.beam, 0.34]);
    for (const rival of state.rivals || []) {
      if (rival.finished) continue;
      beams.add(rival, rival.dashTimer > 0 ? 20 : 14, [...RACERS[rival.color].beam, rival.dead ? 0.15 : 0.9]);
    }
    beams.add(echo, echo.dashTimer > 0 ? 21 : 16, [...ECHO_BEAM, echo.dead ? 0.2 : 0.95]);
    beams.add(player, player.dashTimer > 0 ? 27 : 19, [...PLAYER_BEAM, player.dead ? 0.25 : 1]);
    use(programs.beam, { ...view, uTime: time });
    beams.draw();

    sprites.begin();
    if (!echo.dead) sprites.add(SHAPE.glow, echo.x, echo.y, 32, 32, ECHO_BEAM, 3.2);
    for (const rival of state.rivals || []) {
      if (!rival.dead && !rival.finished) sprites.add(SHAPE.glow, rival.x, rival.y, 26, 26, RACERS[rival.color].beam, 2);
    }
    if (player.shield > 0) sprites.add(SHAPE.ring, player.x, player.y, 24, 24, CRYSTAL, 0.8);
    if (!player.dead) sprites.add(SHAPE.glow, player.x, player.y, 34, 34, [1, 0.62, 0.24], player.dashTimer > 0 ? 3 : 2);
    for (const particle of particles) {
      const speed = Math.hypot(particle.vx, particle.vy);
      sprites.add(SHAPE.spark, particle.x, particle.y, 5 + speed * 0.09, 2.6, PARTICLE_COLORS[particle.kind], particle.life * 1.5, 0, Math.atan2(particle.vy, particle.vx));
    }
    use(programs.sprite, { ...view, uTime: time });
    sprites.draw();
    gl.disable(gl.BLEND);
  }

  function drawHurdle(item, state) {
    if (item.kind === 'gate') {
      const strength = item.shut ? 1 : Math.min(0.99, item.warning);
      const dx = item.x2 - item.x1;
      const dy = item.y2 - item.y1;
      for (const [x, y] of [[item.x1, item.y1], [item.x2, item.y2]]) sprites.add(SHAPE.glow, x, y, 20, 20, GATE, 0.8);
      if (strength > 0) sprites.add(SHAPE.bar, (item.x1 + item.x2) / 2, (item.y1 + item.y2) / 2, Math.hypot(dx, dy) / 2 + 4, 15, GATE, strength, item.offset, Math.atan2(dy, dx));
    } else if (item.kind === 'blade') {
      sprites.add(SHAPE.bar, item.x, item.y, item.arm + 6, 13, BLADE, 1, item.turn, item.angle);
      sprites.add(SHAPE.glow, item.x, item.y, 24, 24, BLADE, 1.6);
    } else if (item.kind === 'mine') {
      if (item.spent) return;
      const lit = item.fuse !== null;
      if (lit) sprites.add(SHAPE.ring, item.x, item.y, MINE_BLAST / 0.78, MINE_BLAST / 0.78, MINE, 1.6);
      sprites.add(SHAPE.mine, item.x, item.y, 25, 25, MINE, lit ? 2 : 1, item.x % 7);
    } else {
      // Streaks of dust show which way a gust blows, and how hard.
      const angle = Math.atan2(item.pushY, item.pushX);
      for (let streak = 0; streak < 14; streak += 1) {
        const lane = ((streak * 0.618) % 1) * 2 - 1;
        const drift = ((state.caveTime * 0.9 + streak * 0.37) % 1) * 2 - 1;
        const x = item.x + item.pushX * drift * GUST_RADIUS - item.pushY * lane * GUST_RADIUS * 0.85;
        const y = item.y + item.pushY * drift * GUST_RADIUS + item.pushX * lane * GUST_RADIUS * 0.85;
        sprites.add(SHAPE.spark, x, y, 34, 3, DUST, (0.15 + item.force * 0.9) * (1 - drift * drift), 0, angle);
      }
    }
  }

  function drawBloom() {
    bloom.forEach((target, level) => {
      const source = level === 0 ? scene : bloom[level - 1];
      pass(programs.downsample, target, { uSource: source.texture, uTexel: [1 / source.width, 1 / source.height] });
    });
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    for (let level = bloom.length - 2; level >= 0; level -= 1) {
      const source = bloom[level + 1];
      pass(programs.upsample, bloom[level], { uSource: source.texture, uTexel: [1 / source.width, 1 / source.height] });
    }
    gl.disable(gl.BLEND);
  }

  function drawMarkers(state, ghosts, width, height, shakeX, shakeY) {
    const { context } = overlay;
    context.clearRect(0, 0, width, height);
    if (state.caveTime < 3.5 || ghosts.length) {
      context.save();
      context.translate(shakeX, shakeY);
      context.scale(camera.scale, camera.scale);
      context.translate(-camera.x, -camera.y);
      drawNames(state, ghosts, context);
      context.restore();
    }
    drawExitArrow(state, context, camera, width, height);
  }

  function destroy() {
    canvas.removeEventListener('webglcontextlost', contextLost);
    overlay.remove();
  }

  return { render, resize, particles, kind: 'gl', destroy };
}

/** Text and arrows live on a 2D canvas above the WebGL one. */
function createOverlay(canvas) {
  const element = document.createElement('canvas');
  const context = element.getContext('2d');
  element.setAttribute('aria-hidden', 'true');
  Object.assign(element.style, { position: 'fixed', inset: '0', pointerEvents: 'none' });
  canvas.insertAdjacentElement('afterend', element);
  return {
    context,
    resize(width, height, dpr) {
      element.width = Math.max(1, Math.floor(width * dpr));
      element.height = Math.max(1, Math.floor(height * dpr));
      element.style.width = `${width}px`;
      element.style.height = `${height}px`;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
    },
    remove() {
      element.remove();
    }
  };
}

/** Bind a program and set uniforms by name. Locations are looked up once. */
function createUniformSetter(gl) {
  const cache = new Map();
  return (program, values) => {
    gl.useProgram(program);
    if (!cache.has(program)) cache.set(program, new Map());
    const locations = cache.get(program);
    let unit = 0;
    for (const [name, value] of Object.entries(values)) {
      if (!locations.has(name)) locations.set(name, gl.getUniformLocation(program, name));
      const location = locations.get(name);
      if (typeof value === 'number') gl.uniform1f(location, value);
      else if (value instanceof WebGLTexture) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, value);
        gl.uniform1i(location, unit);
        unit += 1;
      } else if (value instanceof Float32Array) gl.uniform4fv(location, value);
      else if (Array.isArray(value)) gl[`uniform${value.length}f`](location, ...value);
      else gl.uniform1i(location, value.int);
    }
  };
}
