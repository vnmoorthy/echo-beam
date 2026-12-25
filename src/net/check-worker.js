import { checkRun } from './scores.js';

// Replays posted runs away from the game's own thread, so the race never stutters.
self.onmessage = ({ data }) => {
  try {
    self.postMessage({ id: data.id, result: checkRun(data.run) });
  } catch {
    self.postMessage({ id: data.id, result: null });
  }
};
