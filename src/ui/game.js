import { AudioEngine } from '../audio/audio.js';
import { createInput } from '../input/input.js';
import { createRenderer } from '../render/renderer.js';
import { botInput } from '../sim/ai.js';
import { dailySeed } from '../sim/random.js';
import { MAX_TRAIL, STEP } from '../sim/state.js';
import { startRun, stepSimulation } from '../sim/step.js';
import { raceSummary, runSentence } from './result.js';
import { createTouchControls } from './touch.js';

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
    hud: document.querySelector('.hud'),
    overlay: document.querySelector('#overlay'),
    title: document.querySelector('#overlay-title'),
    detail: document.querySelector('#overlay-detail'),
    sentence: document.querySelector('#run-sentence'),
    resultScore: document.querySelector('#result-score'),
    resultValue: document.querySelector('#result-score span'),
    again: document.querySelector('#again'),
    daily: document.querySelector('#daily'),
    newCave: document.querySelector('#new-cave')
  };
  const renderer = createRenderer(canvas);
  const audio = new AudioEngine();
  const daily = dailySeed(new Date().toISOString().slice(0, 10));
  let selectedSeed = daily.value;
  let state = makeDemo(selectedSeed);
  let menu = true;
  let paused = false;
  let resultRecorded = false;
  let lastTime = performance.now();
  let accumulator = 0;
  let caveCounter = 0;
  let view = null;
  let frameErrorLogged = false;

  const touch = createTouchControls({
    onPause: () => command('pause'),
    onDash: (pressed) => input.setDash(pressed)
  });
  const input = createInput(window, {
    tilt: touch.tilt,
    onFirstInput: () => audio.unlock(),
    onSteer: () => {
      if (menu) play(selectedSeed);
    },
    getPointerAnchor: () => view ? { x: view.playerScreenX, y: view.playerScreenY } : null,
    onCommand: command
  });

  elements.again.addEventListener('click', () => {
    touch.begin();
    if (paused) command('pause');
    else if (menu) play(selectedSeed);
    else command('restart');
  });
  elements.daily.addEventListener('click', () => selectCave(daily.value));
  elements.newCave.addEventListener('click', () => {
    caveCounter += 1;
    selectCave((Date.now() ^ (caveCounter * 0x9e3779b9)) >>> 0);
  });

  function makeDemo(seed) {
    const demo = startRun(seed);
    demo.echo.x += 30;
    demo.echo.y += 20;
    demo.echo.trail = [{ x: demo.echo.x, y: demo.echo.y }];
    return demo;
  }

  function play(seed, previous = {}) {
    selectedSeed = seed;
    state = startRun(seed, previous);
    menu = false;
    resetPresentation();
  }

  function selectCave(seed) {
    selectedSeed = seed;
    if (menu) {
      state = makeDemo(seed);
      accumulator = 0;
      showMenu();
    } else play(seed);
  }

  function command(name) {
    if (name === 'mute') {
      audio.setMuted(!audio.muted);
      return;
    }
    if (name === 'pause' && !menu && state.phase === 'playing') {
      paused = !paused;
      input.release();
      if (paused) showPause();
      else hideOverlay();
      return;
    }
    if (name === 'restart') {
      if (menu) play(selectedSeed);
      else play(state.seed, { recording: state.recording });
    }
  }

  function resetPresentation() {
    paused = false;
    resultRecorded = false;
    accumulator = 0;
    hideOverlay();
  }

  function setOverlayVisible(visible) {
    elements.overlay.classList.toggle('visible', visible);
    document.body.classList.toggle('menu-open', visible);
    touch.setPlaying(!visible);
    document.body.classList.toggle('paused', paused);
    if (visible) return;
    elements.hint.textContent = '';
    // A focused button would otherwise be clicked by Space, which is also the dash key.
    document.activeElement?.blur();
  }

  function showMenu() {
    elements.title.textContent = 'Echo Beam';
    elements.detail.textContent = 'Your last run comes back. Race it, or merge with it.';
    elements.sentence.textContent = '';
    elements.resultScore.hidden = true;
    elements.again.textContent = 'Play';
    setOverlayVisible(true);
  }

  function showPause() {
    elements.title.textContent = 'Paused';
    elements.detail.textContent = touch.available ? 'Tap Resume to continue' : 'P or Escape to continue';
    elements.sentence.textContent = '';
    elements.resultScore.hidden = true;
    elements.again.textContent = 'Resume';
    setOverlayVisible(true);
  }

  function hideOverlay() {
    setOverlayVisible(false);
  }

  function resize() {
    renderer.resize(window.innerWidth, window.innerHeight, Math.min(2, window.devicePixelRatio || 1));
  }

  function updateHud() {
    elements.score.textContent = state.score.toLocaleString();
    elements.multiplier.textContent = `x${state.multiplier.toFixed(1)}`;
    elements.cavern.textContent = `${state.caveIndex + 1}/5`;
    elements.trail.style.width = `${Math.max(0, Math.min(100, state.player.health / MAX_TRAIL * 100))}%`;
    elements.seed.textContent = state.lastRecording ? `Seed ${state.seed} · Echo` : `Seed ${state.seed} · First Light`;
    const echoDistance = Math.hypot(state.player.x - state.echo.x, state.player.y - state.echo.y);
    const risky = !menu && !paused && state.phase === 'playing' && !state.echo.dead && echoDistance < 170;
    elements.risk.classList.toggle('visible', risky);
    if (menu || paused || state.phase !== 'playing') {
      elements.hint.textContent = '';
    } else if (state.time < 10) {
      elements.hint.textContent = state.time < 3.4 ? touch.hint() : state.time < 6.8 ? 'Collect light' : 'Beat Echo';
    } else elements.hint.textContent = '';
  }

  function finishRun() {
    if (menu || resultRecorded || state.phase === 'playing') return;
    resultRecorded = true;
    const best = Number(localStorage.getItem('echo-beam-best') || 0);
    if (state.score > best) localStorage.setItem('echo-beam-best', String(state.score));
    const displayedBest = Math.max(best, state.score);
    elements.title.textContent = state.phase === 'won' ? 'Five Caverns Lit' : 'Light Out';
    elements.resultValue.textContent = state.score.toLocaleString();
    elements.resultScore.hidden = false;
    elements.detail.textContent = `Best ${displayedBest.toLocaleString()} · ${raceSummary(state)}`;
    elements.sentence.textContent = runSentence(state);
    elements.again.textContent = 'Again';
    setOverlayVisible(true);
  }

  function frame(now) {
    try {
      const delta = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;
      if (!paused) {
        const speed = menu ? 0.65 : state.slowMotion > 0 ? 0.35 : 1;
        accumulator += delta * speed;
        while (accumulator >= STEP) {
          state.input = menu ? botInput(state) : input.get();
          stepSimulation(state, 1);
          accumulator -= STEP;
          if (menu && state.phase !== 'playing') {
            state = makeDemo(selectedSeed);
            accumulator = 0;
            break;
          }
        }
      }
      audio.update(state);
      audio.handleEvents(state.events);
      if (!menu) touch.vibrate(state.events);
      touch.drawStick(menu || paused || state.phase !== 'playing' ? null : input.stick);
      view = renderer.render(state, window.innerWidth, window.innerHeight, delta, {
        showCollapse: !menu && !paused && state.phase === 'playing'
      });
      state.events.length = 0;
      updateHud();
      finishRun();
    } catch (error) {
      if (!frameErrorLogged) {
        console.error(error);
        frameErrorLogged = true;
      }
    } finally {
      requestAnimationFrame(frame);
    }
  }

  function onVisibility() {
    lastTime = performance.now();
    if (document.hidden) {
      if (!paused) command('pause');
    } else touch.keepAwake();
  }

  resize();
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', onVisibility);
  showMenu();
  requestAnimationFrame(frame);

  window.echoBeam = {
    get state() {
      return state;
    },
    start(seed) {
      const recording = !menu && seed === state.seed ? state.recording : null;
      play(seed >>> 0, { recording });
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
      document.removeEventListener('visibilitychange', onVisibility);
    }
  };
}
