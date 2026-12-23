// Run by GitHub when someone posts a score: node tools/update-leaderboard.mjs <event.json> <leaderboard.json> <reply.md>
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { dailySeed } from '../src/sim/random.js';
import { replayRun } from '../src/sim/replay.js';
import { STAGES } from '../src/sim/stages.js';

const ROWS = 25;
const DAYS = 14;

/** Replays a posted run and returns the board with it added, plus a reply for the player. */
export function addScore(board, issue) {
  const run = /E2\.[\w.-]+/.exec(issue.body || '')?.[0];
  if (!run) return { board, reply: 'No run found in this post. Finish a run in the game and press **Post score**.' };
  let state;
  try {
    state = replayRun(run);
  } catch (error) {
    return { board, reply: `This run could not be read (${error.message}).` };
  }
  if (state.phase !== 'dead' && state.phase !== 'won') return { board, reply: 'This run does not reach an end when replayed, so it was not added.' };
  if (state.score <= 0) return { board, reply: 'This run replays to a score of 0, so it was not added.' };

  const entry = {
    name: issue.user.login,
    score: state.score,
    stage: state.phase === 'won' ? STAGES : state.caveIndex + 1,
    won: state.phase === 'won',
    seconds: Math.round(state.totalRunTime),
    run
  };
  const posted = new Date(issue.created_at);
  const days = [0, 1].map((back) => new Date(posted - back * 86400000).toISOString().slice(0, 10));
  const day = days.find((date) => dailySeed(date).value === state.seed);
  const next = { updated: posted.toISOString(), daily: { ...board.daily }, all: insert(board.all || [], entry) };
  if (day) next.daily[day] = insert(next.daily[day] || [], entry);
  next.daily = Object.fromEntries(Object.entries(next.daily).sort().slice(-DAYS));

  const place = (rows) => rows.findIndex((row) => row.name === entry.name && row.score === entry.score) + 1;
  const lines = [`Replayed and confirmed: **${entry.score.toLocaleString('en-US')}** points, stage ${entry.stage}${entry.won ? ', all twenty stages' : ''}.`];
  if (day) lines.push(place(next.daily[day]) ? `Daily cave ${day}: **#${place(next.daily[day])}**. Other players can now race your ghost.` : `Daily cave ${day}: your earlier score is still your best, or the board is full.`);
  lines.push(place(next.all) ? `All time: **#${place(next.all)}**` : 'All time: not in the top 25, or your earlier score is higher.');
  return { board: next, reply: lines.join('\n\n') };
}

/** One row per player, best score first. */
function insert(rows, entry) {
  const best = rows.find((row) => row.name === entry.name);
  if (best && best.score >= entry.score) return rows;
  return [...rows.filter((row) => row.name !== entry.name), entry].sort((first, second) => second.score - first.score).slice(0, ROWS);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [eventPath, boardPath, replyPath] = process.argv.slice(2);
  const { issue } = JSON.parse(readFileSync(eventPath, 'utf8'));
  const { board, reply } = addScore(JSON.parse(readFileSync(boardPath, 'utf8')), issue);
  writeFileSync(boardPath, `${JSON.stringify(board, null, 1)}\n`);
  writeFileSync(replyPath, `${reply}\n`);
}
