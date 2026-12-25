import { collect, publish } from '../net/relays.js';
import { addEntry, checkRun, cleanName, filters, insert, makePost, newPosts } from '../net/scores.js';
import { fromHex, publicKey, toHex } from '../net/schnorr.js';

const ARCHIVE = 'https://raw.githubusercontent.com/vnmoorthy/echo-beam/scores/leaderboard.json';
const NAME_KEY = 'echo-beam-name';
const PLAYER_KEY = 'echo-beam-player';
const CHECKS = 40;

/**
 * The world leaderboard. New posts come straight from public relays and every run is replayed here before it
 * is shown, so a made-up score never appears. GitHub keeps an archive the same way.
 */
export function createBoard(seed) {
  let data = { daily: {}, all: [] };
  let loaded = false;
  const secret = playerSecret();
  const player = toHex(publicKey(secret)).slice(0, 16);

  return {
    player,
    get data() {
      return data;
    },
    get loaded() {
      return loaded;
    },
    get name() {
      return read(NAME_KEY) ?? '';
    },
    /** Loads the archive, then the newest posts. onChange runs after each step. */
    async load(onChange = () => {}) {
      const [archive, events] = [loadArchive(), collect(filters(seed))];
      const kept = await archive;
      if (kept) {
        for (const row of kept.all) data = { ...data, all: insert(data.all, row) };
        for (const [day, rows] of Object.entries(kept.daily)) for (const row of rows) data = { ...data, daily: { ...data.daily, [day]: insert(data.daily[day] || [], row) } };
        loaded = true;
        onChange();
      }
      const fresh = await events;
      if (fresh) {
        loaded = true;
        const check = createChecker();
        await Promise.all(newPosts(data, fresh).slice(0, CHECKS).map(async (post) => {
          const result = await check(post.run);
          if (result) {
            data = addEntry(data, post, result);
            onChange();
          }
        }));
        check.stop();
      }
      onChange();
      return loaded;
    },
    /** Puts a finished run on the board under a name. Resolves to false if no relay could be reached. */
    async post(text, run, result) {
      const name = cleanName(text);
      if (!name) throw new Error('Choose another name');
      write(NAME_KEY, name);
      const event = await makePost({ name, run, seed: result.seed, score: result.score }, secret);
      if (!await publish(event)) return false;
      data = addEntry(data, { player, name, run, at: Date.now() }, result);
      loaded = true;
      return true;
    }
  };
}

async function loadArchive() {
  try {
    const response = await fetch(`${ARCHIVE}?t=${Math.floor(Date.now() / 60000)}`, { cache: 'no-store' });
    const { daily, all } = await response.json();
    return { daily: daily || {}, all: all || [] };
  } catch {
    return null;
  }
}

/** Replays runs in a worker, one after another. Falls back to this thread where workers are not allowed. */
function createChecker() {
  const waiting = new Map();
  let worker = null;
  let next = 0;
  const here = (run) => {
    try {
      return checkRun(run);
    } catch {
      return null;
    }
  };
  try {
    worker = new Worker(new URL('../net/check-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      waiting.get(data.id)?.resolve(data.result);
      waiting.delete(data.id);
    };
    worker.onerror = () => {
      worker = null;
      for (const { run, resolve } of waiting.values()) resolve(here(run));
      waiting.clear();
    };
  } catch {
    worker = null;
  }
  const check = (run) => {
    if (!worker) return Promise.resolve(here(run));
    return new Promise((resolve) => {
      next += 1;
      waiting.set(next, { run, resolve });
      worker.postMessage({ id: next, run });
    });
  };
  check.stop = () => worker?.terminate();
  return check;
}

/** A random key kept in this browser. It only ties a player's posts together; it is not an account. */
function playerSecret() {
  const saved = read(PLAYER_KEY);
  if (saved && /^[0-9a-f]{64}$/.test(saved)) return fromHex(saved);
  const secret = crypto.getRandomValues(new Uint8Array(32));
  write(PLAYER_KEY, toHex(secret));
  return secret;
}

function read(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private browsing: remembered until the page closes.
  }
}

/** Best recorded runs of a day, as ghosts to race. */
export function ghostRuns(data, date, count = 3) {
  return (data.daily[date] || []).filter((entry) => entry.run).slice(0, count).map(({ name, run }) => ({ name, run }));
}

export function raceLink(location, run) {
  return `${location.origin}${location.pathname}#race=${run}`;
}

export function readRaceLink(hash) {
  return /^#race=([\w.-]+)$/.exec(hash)?.[1] ?? null;
}
