const REPO = 'vnmoorthy/echo-beam';
const BOARD_URL = `https://raw.githubusercontent.com/${REPO}/scores/leaderboard.json`;
const LONGEST_LINK = 7000;
const EMPTY = { daily: {}, all: [] };

/** The world leaderboard: a file GitHub writes after replaying each posted run. */
export function createBoard() {
  let data = EMPTY;
  let loaded = false;

  return {
    get data() {
      return data;
    },
    get loaded() {
      return loaded;
    },
    async load() {
      try {
        const response = await fetch(`${BOARD_URL}?t=${Math.floor(Date.now() / 60000)}`, { cache: 'no-store' });
        if (!response.ok) return false;
        const next = await response.json();
        data = { daily: next.daily || {}, all: next.all || [] };
        loaded = true;
      } catch {
        loaded = false;
      }
      return loaded;
    }
  };
}

/** Best recorded runs of a day, as ghosts to race. */
export function ghostRuns(data, date, count = 3) {
  return (data.daily[date] || []).filter((entry) => entry.run).slice(0, count).map(({ name, run }) => ({ name, run }));
}

/** A new-issue page on GitHub with the run filled in. Long runs are pasted from the clipboard instead. */
export function postLink(score, run) {
  const fits = run.length < LONGEST_LINK;
  const body = fits
    ? `Press the green button to post this score. GitHub replays the run, checks it and adds you to the board.\n\n\`\`\`\n${run}\n\`\`\`\n`
    : 'Your run was too long for a link, so it is on your clipboard. Paste it here, then press the green button.\n\n';
  const query = new URLSearchParams({ title: `[score] ${score}`, body });
  return { url: `https://github.com/${REPO}/issues/new?${query}`, needsPaste: !fits };
}

export function raceLink(location, run) {
  return `${location.origin}${location.pathname}#race=${run}`;
}

export function readRaceLink(hash) {
  return /^#race=([\w.-]+)$/.exec(hash)?.[1] ?? null;
}
