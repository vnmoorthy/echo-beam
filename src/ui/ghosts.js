import { createPlayback } from '../sim/replay.js';

const LONGEST_STAGE = 60 * 60 * 6;

/** Other players' recorded runs, replayed beside yours. Every stage starts level. */
export function createGhosts(runs, seed) {
  const ghosts = [];
  for (const { name, run } of runs) {
    try {
      const playback = createPlayback(run);
      if (playback.state.seed === seed) ghosts.push({ name, playback, waiting: false });
    } catch {
      // A damaged run is skipped; the race goes on without it.
    }
  }

  return {
    names: ghosts.map((ghost) => ghost.name),
    step() {
      for (const ghost of ghosts) {
        if (ghost.waiting) continue;
        ghost.playback.step();
        ghost.waiting = ghost.playback.state.phase !== 'playing';
      }
    },
    /** Finish the stage each ghost is on, then let them into the next one with the player. */
    enterStage(index) {
      for (const ghost of ghosts) {
        const { state } = ghost.playback;
        for (let guard = 0; state.caveIndex < index && guard < LONGEST_STAGE; guard += 1) {
          if (!ghost.playback.step()) break;
        }
        ghost.waiting = state.caveIndex !== index || state.phase !== 'playing';
      }
    },
    visible(caveIndex) {
      return ghosts
        .filter(({ waiting, playback }) => !waiting && playback.state.caveIndex === caveIndex)
        .map(({ name, playback }) => ({ name, beam: playback.state.player }));
    }
  };
}
