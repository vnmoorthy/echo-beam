// Run by GitHub every half hour: node tools/update-leaderboard.mjs <leaderboard.json>
// Keeps an archive of the scores posted to the public relays, after replaying every run.
import { readFileSync, writeFileSync } from 'node:fs';
import { collect } from '../src/net/relays.js';
import { addEntry, checkRun, filters, newPosts } from '../src/net/scores.js';
import { dailySeed } from '../src/sim/random.js';

const MOST_CHECKS = 200;
const [path] = process.argv.slice(2);
const seeds = [0, 1].map((back) => dailySeed(new Date(Date.now() - back * 86400000).toISOString()).value);
const events = await collect(seeds.flatMap(filters), 15000);
if (!events) {
  console.log('No relay answered. The archive stays as it is.');
  process.exit(0);
}

let board = JSON.parse(readFileSync(path, 'utf8'));
const before = JSON.stringify(board);
let bad = 0;
const posts = newPosts(board, events).slice(0, MOST_CHECKS);
for (const post of posts) {
  try {
    board = addEntry(board, post, checkRun(post.run));
  } catch {
    bad += 1;
  }
}
console.log(`${events.length} posts found, ${posts.length} new, ${bad} did not check out.`);
if (JSON.stringify(board) !== before) writeFileSync(path, `${JSON.stringify(board, null, 1)}\n`);
process.exit(0);
