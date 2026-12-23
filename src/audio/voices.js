import { STAGES, startsDepth } from '../sim/stages.js';

/** Who says what. File names are assets/voice/<speaker>-<line>.mp3, all recorded with ElevenLabs. */
export const LINES = {
  announcer: ['welcome', 'start', 'lead', 'behind', 'last', 'first', 'second', 'third', 'close', 'devourers', 'fading', 'echo', 'merge', 'final', 'win', 'out'],
  fern: ['start', 'steal', 'robbed', 'finish', 'out'],
  rosa: ['start', 'steal', 'robbed', 'finish', 'out'],
  cobalt: ['start', 'steal', 'robbed', 'finish', 'out'],
  iris: ['start', 'steal', 'robbed', 'finish', 'out']
};
const PLACE_LINES = ['first', 'second', 'third'];
const QUIET_AFTER = 0.5;
const REPEAT_AFTER = 14;

/**
 * Turns race events into speech. One voice at a time: a more important line cuts in, the rest are dropped,
 * so the talk never lags behind the race. A missing file is simply silent.
 */
export function createVoices(context, destination) {
  const buffers = new Map();
  const spoken = new Map();
  let current = null;
  let freeAt = 0;
  let lastPlace = null;
  let stage = '';
  let opened = 0;

  async function load(name) {
    try {
      const response = await fetch(new URL(`../../assets/voice/${name}.mp3`, import.meta.url));
      if (response.ok) buffers.set(name, await context.decodeAudioData(await response.arrayBuffer()));
    } catch {
      // Offline or unsupported: the race goes on without this line.
    }
  }

  /** The stage's opening line: the announcer opens each depth, and a rival taunts at the stages between. */
  function openStage(state) {
    if (state.caveIndex === 0) {
      opened += 1;
      if (opened === 1) return say('announcer-start', 3);
      return say(state.previous ? 'announcer-echo' : 'announcer-welcome', 3);
    }
    if (state.caveIndex === STAGES - 1) return say('announcer-final', 3);
    if (startsDepth(state.caveIndex)) return say('announcer-welcome', 3);
    const rival = state.rivals[state.caveIndex % state.rivals.length];
    return rival && say(`${rival.color}-start`, 3);
  }

  function say(name, importance, now = context.currentTime) {
    const buffer = buffers.get(name);
    if (!buffer || now - (spoken.get(name) ?? -Infinity) < REPEAT_AFTER) return false;
    if (now < freeAt && importance <= (current?.importance ?? 0)) return false;
    if (current && now < freeAt) current.source.stop();
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(destination);
    source.start();
    current = { source, importance };
    freeAt = now + buffer.duration + QUIET_AFTER;
    spoken.set(name, now);
    return true;
  }

  return {
    load: () => Promise.all(Object.entries(LINES).flatMap(([speaker, lines]) => lines.map((line) => load(`${speaker}-${line}`)))),
    say,
    get speaking() {
      return context.currentTime < freeAt - QUIET_AFTER;
    },
    handleEvents(events) {
      for (const event of events) {
        const line = lineFor(event);
        if (line) say(line.name, line.importance);
      }
    },
    /** Opens each stage and comments on the player's light and place. */
    follow(state, place, racers) {
      const key = `${state.seed}-${state.caveIndex}`;
      if (key !== stage && state.caveFrame > 20) {
        stage = key;
        openStage(state);
      }
      if (state.player.health < 45) say('announcer-fading', 1);
      // Places flicker while everyone is still bunched up at the start.
      if (state.caveFrame < 200) lastPlace = null;
      else {
        if (lastPlace !== null && place < lastPlace && place === 1) say('announcer-lead', 1);
        else if (lastPlace !== null && place > lastPlace && place === racers && racers > 2) say('announcer-behind', 1);
        lastPlace = place;
      }
    }
  };
}

/** The line an event calls for, and how much it matters. */
export function lineFor(event) {
  if (event.type === 'win') return { name: 'announcer-win', importance: 5 };
  if (event.type === 'out') return { name: 'announcer-out', importance: 5 };
  if (event.type === 'lastChance') return { name: 'announcer-last', importance: 4 };
  if (event.type === 'cavern') return { name: `announcer-${PLACE_LINES[event.place - 1] ?? 'close'}`, importance: 4 };
  if (event.type === 'merge') return { name: 'announcer-merge', importance: 2 };
  if (event.type === 'devourerWake') return { name: 'announcer-devourers', importance: 2 };
  if (event.type === 'robbed' && event.from) return { name: `${event.from}-steal`, importance: 3 };
  if (event.type === 'steal') return { name: `${event.by}-robbed`, importance: 2 };
  if (event.type === 'rivalFinish') return { name: `${event.by}-finish`, importance: 2 };
  if (event.type === 'rivalOut') return { name: `${event.by}-out`, importance: 2 };
  return null;
}
