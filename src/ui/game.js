import { AudioEngine } from '../audio/audio.js';
import { createInput } from '../input/input.js';
import { createRenderer } from '../render/renderer.js';
import { TILE } from '../sim/cave.js';
import { dailySeed } from '../sim/random.js';
import { STEP } from '../sim/state.js';
import { startRun, stepSimulation } from '../sim/step.js';

export function startGame() {
  const canvas = document.querySelector('#game');
  const elements = {
    score: document.querySelector('#score'),
    multiplier: document.querySelector('#multiplier'),
    cavern: document.querySelector('#cavern'),
    trail: document.querySelector('#trail'),
    seed: document.querySelector('#seed'),
    hint: document.querySelector('#hint'),
    risk: document.querySelector('#risk'),
    overlay: document.querySelector('#overlay'),
    title: document.querySelector('#overlay-title'),
    detail: document.querySelector('#overlay-detail'),
    sentence: document.querySelector('#run-sentence'),
    again: document.querySelector('#again'),
    daily: document.querySelector('#daily'),
    newCave: document.querySelector('#new-cave')
  };
  const renderer = createRenderer(canvas);
  const audio = new AudioEngine();
  const daily = dailySeed(new Date().toISOString().slice(0, 10));
  let state = startRun(daily.value);
  let paused = false;
  let resultRecorded = false;
  let lastTime = performance.now();
  let accumulator = 0;
  let caveCounter = 0;

  const input = createInput(window, {
    onFirstInput: () => {
      audio.unlock();
      if (elements.title.textContent === 'Echo Beam') showOverlay('', '');
    },
    onCommand: command
  });

  elements.again.addEventListener('click', () => command('restart'));
  elements.daily.addEventListener('click', () => {
    state = startRun(daily.value);
    resetPresentation();
  });
  elements.newCave.addEventListener('click', () => {
    caveCounter += 1;
    const seed = (Date.now() ^ (caveCounter * 0x9e3779b9)) >>> 0;
    state = startRun(seed);
    resetPresentation();
  });

  function command(name) {
    if (name === 'mute') {
      audio.setMuted(!audio.muted);
      return;
    }
    if (name === 'pause' && state.phase === 'playing') {
      paused = !paused;
      showOverlay(paused ? 'Paused' : '', '');
      return;
    }
    if (name === 'restart') {
      const recording = state.recording;
      state = startRun(state.seed, { recording });
      resetPresentation();
    }
  }

  function resetPresentation() {
    paused = false;
    resultRecorded = false;
    accumulator = 0;
    showOverlay('', '');
  }

  function showOverlay(title, detail, sentence = '') {
    elements.overlay.classList.toggle('visible', Boolean(title));
    elements.title.textContent = title;
    elements.detail.textContent = detail;
    elements.sentence.textContent = sentence;
  }

  function resize() {
    renderer.resize(window.innerWidth, window.innerHeight, Math.min(2, window.devicePixelRatio || 1));
  }

  function updateHud() {
    elements.score.textContent = state.score.toLocaleString();
    elements.multiplier.textContent = `x${state.multiplier.toFixed(1)}`;
    elements.cavern.textContent = `${state.caveIndex + 1}/5`;
    elements.trail.style.width = `${Math.max(0, Math.min(100, state.player.health / 3))}%`;
    elements.seed.textContent = state.echo.mode === 'replay' ? `Seed ${state.seed} · Echo` : `Seed ${state.seed} · First Light`;
    const echoDistance = Math.hypot(state.player.x - state.echo.x, state.player.y - state.echo.y);
    const risky = !state.echo.dead && echoDistance < 170;
    elements.risk.classList.toggle('visible', risky);
    if (state.time < 10) {
      elements.hint.textContent = state.time < 3.4 ? 'Steer' : state.time < 6.8 ? 'Collect light' : 'Beat Echo';
    } else elements.hint.textContent = '';
  }

  function finishRun() {
    if (resultRecorded || state.phase === 'playing') return;
    resultRecorded = true;
    const best = Number(localStorage.getItem('echo-beam-best') || 0);
    if (state.score > best) localStorage.setItem('echo-beam-best', String(state.score));
    const displayedBest = Math.max(best, state.score);
    let seconds;
    if (state.echoFinishFrame !== null) seconds = Math.abs(state.frame - state.echoFinishFrame) / 60;
    else if (state.aheadFrames > 0) seconds = state.aheadFrames / 60;
    else seconds = Math.hypot(state.echo.x - (state.cave.exit.x + 0.5) * TILE, state.echo.y - (state.cave.exit.y + 0.5) * TILE) / 235;
    const playerLed = state.echoFinishFrame === null || state.frame < state.echoFinishFrame;
    const ahead = `${seconds.toFixed(1)}s ${playerLed ? 'ahead' : 'behind'}`;
    const sentence = state.phase === 'won' ? 'Five caverns remember you.' : state.echoCaveFinish ? 'Echo reached the light first.' : 'The cavern kept your light.';
    showOverlay(
      state.phase === 'won' ? 'Won' : 'Light Out',
      `Score ${state.score.toLocaleString()} · Best ${displayedBest.toLocaleString()} · ${ahead}`,
      sentence
    );
  }

  function frame(now) {
    const delta = Math.min(0.1, (now - lastTime) / 1000);
    lastTime = now;
    if (!paused && state.phase === 'playing') {
      const speed = state.slowMotion > 0 ? 0.35 : 1;
      accumulator += delta * speed;
      while (accumulator >= STEP) {
        state.input = input.get();
        stepSimulation(state, 1);
        accumulator -= STEP;
      }
    }
    audio.update(state);
    audio.handleEvents(state.events);
    renderer.render(state, window.innerWidth, window.innerHeight, delta);
    state.events.length = 0;
    updateHud();
    finishRun();
    requestAnimationFrame(frame);
  }

  resize();
  window.addEventListener('resize', resize);
  showOverlay('Echo Beam', 'Arrow keys, WASD, drag, or touch. Space taps dash.');
  requestAnimationFrame(frame);

  window.echoBeam = {
    get state() {
      return state;
    },
    start(seed) {
      const recording = seed === state.seed ? state.recording : null;
      state = startRun(seed >>> 0, { recording });
      resetPresentation();
      return state;
    },
    step(count) {
      return stepSimulation(state, count);
    },
    input(dirX, dirY, dash) {
      state.input = { x: dirX, y: dirY, dash: Boolean(dash) };
      return state.input;
    }
  };

  return {
    destroy() {
      input.destroy();
      window.removeEventListener('resize', resize);
    }
  };
}
