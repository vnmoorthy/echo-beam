import { dailySeed } from '../sim/random.js';
import { replayRun } from '../sim/replay.js';
import { STAGES } from '../sim/stages.js';
import { publicKey, sha256, sign, toHex } from './schnorr.js';

/** Changes with the rules: runs from an older version of the game would not replay. */
export const TOPIC = 'echo-beam-e3';
export const NAME_LENGTH = 16;
const KIND = 30078;
const ROWS = 25;
const DAYS = 14;
const RUN = /^E3\.[\w.-]{8,60000}$/;
const RUDE = /fuck|shit|cunt|nigg|fagg|rape|hitler|nazi|bitch|whore|penis|porn/;

/** A name fit for a public board, or an empty string. */
export function cleanName(text) {
  const name = String(text ?? '').normalize('NFKC').replace(/[^\p{L}\p{M}\p{N} _.'-]/gu, '').replace(/\s+/g, ' ').trim();
  const short = [...name].slice(0, NAME_LENGTH).join('').trim();
  const plain = short.toLowerCase().replace(/[013457@$]/g, (sign) => ({ 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't' })[sign] ?? sign).replace(/[^\p{L}]/gu, '');
  return RUDE.test(plain) ? '' : short;
}

const caveTag = (seed) => `${TOPIC}-${seed.toString(36)}`;

/** A signed public message with the player's name and run. The score in it is a claim, used only to check high ones first. */
export async function makePost({ name, run, seed, score }, secret, now = Date.now()) {
  const event = { pubkey: toHex(publicKey(secret)), created_at: Math.floor(now / 1000), kind: KIND };
  const digest = toHex(await sha256(new TextEncoder().encode(run))).slice(0, 16);
  event.tags = [['d', `${TOPIC}-${digest}`], ['t', TOPIC], ['t', caveTag(seed)]];
  event.content = JSON.stringify({ name, score, run });
  const id = await sha256(new TextEncoder().encode(JSON.stringify([0, event.pubkey, event.created_at, event.kind, event.tags, event.content])));
  return { ...event, id: toHex(id), sig: toHex(await sign(id, secret)) };
}

/** Relays hold anyone's messages, so every field is checked. null if this is not a usable post. */
export function readPost(event, now = Date.now()) {
  try {
    if (event.kind !== KIND || !/^[0-9a-f]{64}$/.test(event.pubkey) || !Number.isInteger(event.created_at)) return null;
    if (event.created_at * 1000 > now + 600000) return null;
    const { name, run, score } = JSON.parse(event.content);
    if (!RUN.test(run) || !name || cleanName(name) !== name) return null;
    return { player: event.pubkey.slice(0, 16), name, run, claim: Number(score) || 0, at: event.created_at * 1000 };
  } catch {
    return null;
  }
}

export const filters = (seed) => [{ kinds: [KIND], '#t': [caveTag(seed)], limit: 120 }, { kinds: [KIND], '#t': [TOPIC], limit: 120 }];

/** The real result of a run, worked out by playing it again. Throws if it is broken or unfinished. */
export function checkRun(run) {
  const state = replayRun(run);
  if (state.phase !== 'dead' && state.phase !== 'won') throw new Error('The run does not reach an end');
  if (state.score <= 0) throw new Error('No points');
  const won = state.phase === 'won';
  return { seed: state.seed, score: state.score, stage: won ? STAGES : state.caveIndex + 1, won, seconds: Math.round(state.totalRunTime) };
}

/** The board with one checked post added: all time, and the day whose cave it was. */
export function addEntry(board, post, result) {
  const { seed, ...facts } = result;
  const entry = { player: post.player, name: post.name, ...facts, run: post.run };
  const days = [0, 1].map((back) => new Date(post.at - back * 86400000).toISOString().slice(0, 10));
  const day = days.find((date) => dailySeed(date).value === seed);
  const daily = { ...board.daily };
  if (day) daily[day] = insert(daily[day] || [], entry);
  return { all: insert(board.all || [], entry), daily: Object.fromEntries(Object.entries(daily).sort().slice(-DAYS)) };
}

/** One row per player, best score first. */
export function insert(rows, entry) {
  const best = rows.find((row) => row.player === entry.player);
  if (best && best.score >= entry.score) return rows;
  return [...rows.filter((row) => row.player !== entry.player), entry].sort((first, second) => second.score - first.score).slice(0, ROWS);
}

/** Posts that could still change the board, highest claims first. */
export function newPosts(board, events, now = Date.now()) {
  const known = new Set([...(board.all || []), ...Object.values(board.daily || {}).flat()].map((row) => row.run));
  const posts = new Map();
  for (const event of events) {
    const post = readPost(event, now);
    if (post && !known.has(post.run)) posts.set(`${post.player} ${post.run}`, post);
  }
  return [...posts.values()].sort((first, second) => second.claim - first.claim);
}
