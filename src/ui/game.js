import { AudioEngine } from '../audio/audio.js';
import { createInput } from '../input/input.js';
import { createRenderer } from '../render/renderer.js';
import { botInput } from '../sim/ai.js';
import { dailySeed } from '../sim/random.js';
import { encodeRun, replayRun } from '../sim/replay.js';
import { ARRIVALS, depthOf, DEPTHS, STAGES, startsDepth } from '../sim/stages.js';
import { playerPlace } from '../sim/rivals.js';
import { STEP } from '../sim/state.js';
import { chooseBoon, startRun, stepSimulation } from '../sim/step.js';
import { createBoard, ghostRuns, raceLink, readRaceLink } from './board.js';
import { createGhosts } from './ghosts.js';
import { drawBoard, drawMedals, drawOffers, drawStandings, ordinal, stageText } from './panels.js';
import { raceSummary, runSentence } from './result.js';
import { createTouchControls } from './touch.js';

// A finger still steering when a stage ends must not pick a reward by accident.
const PICK_GUARD = 450;

export function startGame() {
  const canvas = document.querySelector('#game');
  const elements = {
    score: document.querySelector('#score'),
    multiplier: document.querySelector('#multiplier'),
    cavern: document.querySelector('#cavern'),
    trail: document.querySelector('#trail'),
    place: document.querySelector('#place'),
    standings: document.querySelector('#standings'),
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
    newCave: document.querySelector('#new-cave'),
    caves: document.querySelector('#daily').parentElement,
    medals: document.querySelector('#medals'),
    offers: document.querySelector('#offers'),
    share: document.querySelector('#share-actions'),
    post: document.querySelector('#post'),
    playerName: document.querySelector('#player-name'),
    challenge: document.querySelector('#challenge'),
    sound: document.querySelector('#sound'),
    settings: document.querySelector('#settings'),
    openBoard: document.querySelector('#open-board'),
    board: document.querySelector('#board'),
    boardRows: document.querySelector('#board-rows'),
    boardToday: document.querySelector('#board-today'),
    boardAll: document.querySelector('#board-all')
  };
  const renderer = createRenderer(canvas);
  const audio = new AudioEngine();
  const today = new Date().toISOString().slice(0, 10);
  const daily = dailySeed(today);
  const board = createBoard(daily.value);
  const friend = readFriend();
  let selectedSeed = friend?.seed ?? daily.value;
  let ghosts = createGhosts([], selectedSeed);
  let places = [];
  let rewardShownAt = 0;
  let boardOpen = false;
  let posting = false;
  let posted = null;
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
      if (menu && !boardOpen) play(selectedSeed);
    },
    getPointerAnchor: () => view ? { x: view.playerScreenX, y: view.playerScreenY } : null,
    onCommand: command
  });

  elements.again.addEventListener('click', () => {
    audio.unlock();
    if (boardOpen) {
      closeBoard();
      return;
    }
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
  elements.sound.addEventListener('click', () => {
    audio.unlock();
    command('mute');
  });
  elements.openBoard.addEventListener('click', () => openBoard());
  elements.boardToday.addEventListener('click', () => showBoardRows('today'));
  elements.boardAll.addEventListener('click', () => showBoardRows('all'));
  elements.post.addEventListener('submit', (event) => {
    event.preventDefault();
    postScore();
  });
  elements.playerName.value = board.name;
  elements.challenge.addEventListener('click', challengeFriend);

  function readFriend() {
    const run = readRaceLink(window.location.hash);
    if (!run) return null;
    try {
      const { seed, score } = replayRun(run);
      return { seed, score, run };
    } catch {
      return null;
    }
  }

  /** A friend's run if this is their cave, otherwise today's best players on the daily cave. */
  function ghostsFor(seed) {
    if (friend?.seed === seed) return [{ name: 'Friend', run: friend.run }];
    return seed === daily.value ? ghostRuns(board.data, today) : [];
  }

  async function postScore() {
    const finished = state;
    if (posting || posted === finished) return;
    if (!elements.playerName.value.trim()) {
      elements.playerName.focus();
      return;
    }
    posting = true;
    showPosting();
    try {
      const won = finished.phase === 'won';
      const result = { seed: finished.seed, score: finished.score, stage: won ? STAGES : finished.caveIndex + 1, won, seconds: Math.round(finished.totalRunTime) };
      if (await board.post(elements.playerName.value, encodeRun(finished), result)) {
        posted = finished;
        elements.playerName.blur();
        if (state === finished) openBoard(finished.seed === daily.value ? 'today' : 'all');
      } else touch.say('The leaderboard could not be reached. Try again.');
    } catch (error) {
      touch.say(error.message);
    }
    posting = false;
    showPosting();
  }

  function showPosting() {
    const button = elements.post.querySelector('button');
    button.disabled = posting || posted === state;
    button.textContent = posting ? 'Posting' : posted === state ? 'Posted' : 'Post score';
  }

  async function challengeFriend() {
    const url = raceLink(window.location, encodeRun(state));
    const text = `I scored ${state.score.toLocaleString()} in Echo Beam. Race my ghost:`;
    if (touch.available && navigator.share) {
      try {
        await navigator.share({ title: 'Echo Beam', text, url });
        return;
      } catch (error) {
        if (error.name === 'AbortError') return;
      }
    }
    touch.say(await copy(`${text} ${url}`) ? 'Challenge link copied. Send it to a friend.' : 'The link could not be copied.');
  }

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }

  function openBoard(tab = 'today') {
    boardOpen = true;
    elements.title.textContent = 'Leaderboard';
    elements.detail.textContent = 'Every score is replayed and checked before it counts.';
    elements.sentence.textContent = '';
    showParts({ board: true });
    elements.again.textContent = 'Back';
    showBoardRows(tab);
    board.load(() => {
      if (boardOpen) showBoardRows(elements.boardAll.getAttribute('aria-pressed') === 'true' ? 'all' : 'today');
    });
  }

  function closeBoard() {
    boardOpen = false;
    if (menu) showMenu();
    else if (paused) showPause();
    else showResult();
  }

  function showBoardRows(tab) {
    elements.boardToday.setAttribute('aria-pressed', String(tab === 'today'));
    elements.boardAll.setAttribute('aria-pressed', String(tab === 'all'));
    const rows = tab === 'today' ? board.data.daily[today] || [] : board.data.all;
    drawBoard(elements.boardRows, rows, board.player, board.loaded ? 'No scores yet. Be the first.' : 'The board has not loaded. Check your connection.');
  }

  /** Which parts of the overlay this screen uses. */
  function showParts({ score = false, medals = false, offers = [], board: showBoard = false, share = false, again = true, caves = again, settings = again } = {}) {
    elements.resultScore.hidden = !score;
    drawMedals(elements.medals, medals ? places : []);
    drawOffers(elements.offers, offers, state.taken, pick);
    elements.board.hidden = !showBoard;
    elements.overlay.classList.toggle('reading', showBoard);
    elements.share.hidden = !share;
    elements.again.hidden = !again;
    elements.caves.hidden = !caves || showBoard;
    elements.settings.hidden = !settings || showBoard;
    elements.sound.setAttribute('aria-checked', String(!audio.muted));
  }

  function pick(index) {
    if (state.phase !== 'reward' || performance.now() - rewardShownAt < PICK_GUARD) return;
    audio.unlock();
    chooseBoon(state, index);
    ghosts.enterStage(state.caveIndex);
    input.release();
    accumulator = 0;
    hideOverlay();
  }

  function showReward() {
    places.push(state.stageResult.place);
    rewardShownAt = performance.now();
    const depth = depthOf(state.caveIndex);
    elements.title.textContent = state.stageResult.returning ? `${DEPTHS[depth]} cleared` : `Stage ${state.caveIndex + 1} clear`;
    elements.detail.textContent = stageText(state.stageResult);
    elements.sentence.textContent = 'Choose your reward';
    showParts({ medals: true, offers: state.stageResult.offers, again: false });
    setOverlayVisible(true);
  }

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
    ghosts = createGhosts(ghostsFor(seed), seed);
    places = [];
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
      elements.sound.setAttribute('aria-checked', String(!audio.muted));
      return;
    }
    if (name.startsWith('pick')) {
      pick(Number(name.slice(4)) - 1);
      return;
    }
    if (boardOpen) return;
    if (name === 'pause' && !menu && state.phase === 'playing') {
      paused = !paused;
      input.release();
      if (paused) showPause();
      else hideOverlay();
      return;
    }
    if (name === 'restart') {
      if (menu) play(selectedSeed);
      else play(state.seed, { recording: state.recording, picks: state.picks });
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
    const rivals = ghostsFor(selectedSeed).map((ghost) => ghost.name);
    elements.detail.textContent = friend?.seed === selectedSeed
      ? `A friend scored ${friend.score.toLocaleString()} here. Race their ghost.`
      : rivals.length ? `Twenty stages, four rivals, and the ghosts of ${rivals.join(', ')}.` : 'Twenty stages, four rivals, and your own last run.';
    elements.sentence.textContent = '';
    showParts();
    elements.again.textContent = 'Play';
    setOverlayVisible(true);
  }

  function showPause() {
    elements.title.textContent = 'Paused';
    elements.detail.textContent = touch.available ? 'Tap Resume to continue' : 'P or Escape to continue';
    elements.sentence.textContent = '';
    showParts();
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
    elements.cavern.textContent = `Stage ${state.caveIndex + 1} of ${STAGES}`;
    elements.trail.style.width = `${Math.max(0, Math.min(100, state.player.health / state.player.maxTrail * 100))}%`;
    if (state.caveFrame % 10 === 1) {
      elements.place.textContent = ordinal(playerPlace(state));
      drawStandings(elements.standings, state);
    }
    elements.hint.classList.toggle('urgent', state.lastChance !== null);
    const echoDistance = Math.hypot(state.player.x - state.echo.x, state.player.y - state.echo.y);
    const risky = !menu && !paused && state.phase === 'playing' && !state.echo.dead && echoDistance < 170;
    elements.risk.classList.toggle('visible', risky);
    if (menu || paused || state.phase !== 'playing') {
      elements.hint.textContent = '';
    } else if (state.lastChance !== null) {
      elements.hint.textContent = `Last! ${Math.ceil(state.lastChance)}`;
    } else if (state.caveIndex > 0 && startsDepth(state.caveIndex) && state.caveTime < 1.6) {
      elements.hint.textContent = DEPTHS[depthOf(state.caveIndex)];
    } else if (ARRIVALS[state.caveIndex] && state.caveTime < 4.4) {
      elements.hint.textContent = ARRIVALS[state.caveIndex];
    } else if (state.time < 10) {
      elements.hint.textContent = state.time < 3.4 ? touch.hint() : state.time < 6.8 ? 'Collect light' : 'Do not finish last';
    } else elements.hint.textContent = '';
  }

  function finishRun() {
    if (menu || state.phase === 'playing') return;
    if (state.phase === 'reward') {
      if (places.length === state.caveIndex) showReward();
      return;
    }
    if (resultRecorded) return;
    resultRecorded = true;
    if (state.phase === 'won') places.push(state.stageResult.place);
    if (state.score > readBest()) saveBest(state.score);
    showResult();
  }

  function showResult() {
    elements.title.textContent = state.phase === 'won' ? 'All Twenty Lit' : 'Light Out';
    elements.resultValue.textContent = state.score.toLocaleString();
    elements.detail.textContent = friend?.seed === state.seed
      ? `Friend ${friend.score.toLocaleString()} · ${state.score > friend.score ? 'you win' : 'they win'}`
      : `Best ${readBest().toLocaleString()} · ${raceSummary(state)}`;
    elements.sentence.textContent = state.phase === 'won' ? runSentence(state) : `Stage ${state.caveIndex + 1}, ${DEPTHS[depthOf(state.caveIndex)]}. ${runSentence(state)}`;
    showPosting();
    showParts({ score: true, medals: true, share: state.score > 0, settings: false });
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
          if (!menu && state.phase === 'playing') ghosts.step();
          accumulator -= STEP;
          if (menu && state.phase !== 'playing') {
            state = makeDemo(selectedSeed);
            accumulator = 0;
            break;
          }
        }
      }
      audio.update(state, menu || paused || state.phase !== 'playing', playerPlace(state));
      audio.handleEvents(state.events, !menu);
      if (!menu) touch.vibrate(state.events);
      touch.drawStick(menu || paused || state.phase !== 'playing' ? null : input.stick);
      view = renderer.render(state, window.innerWidth, window.innerHeight, delta, {
        ghosts: menu ? [] : ghosts.visible(state.caveIndex),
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
  board.load().then((loaded) => {
    if (loaded && menu && !boardOpen) showMenu();
  });
  requestAnimationFrame(frame);

  window.echoBeam = {
    get state() {
      return state;
    },
    start(seed) {
      const repeat = !menu && seed === state.seed;
      play(seed >>> 0, repeat ? { recording: state.recording, picks: state.picks } : {});
      return state;
    },
    step(count) {
      return stepSimulation(state, count);
    },
    choose(index) {
      rewardShownAt = 0;
      pick(index);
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

function readBest() {
  try {
    return Number(localStorage.getItem('echo-beam-best') || 0);
  } catch {
    return 0;
  }
}

function saveBest(score) {
  try {
    localStorage.setItem('echo-beam-best', String(score));
  } catch {
    // Private browsing: the best score lasts until the page closes.
  }
}
