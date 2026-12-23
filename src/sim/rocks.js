import { length } from './math.js';
import { mulberry32 } from './random.js';
import { hurtBeam, livingBeams } from './beams.js';

export const ROCK_WARNING = 1;
export const ROCK_RADIUS = 36;
const ROCK_DAMAGE = 42;
const ROCKS_PER_STAGE = [2, 4, 5, 6, 7];

/** Loose spots in the roof. Each drops on its own beat, after a second of warning. */
export function placeRocks(seed, index, sample) {
  const random = mulberry32((seed ^ (0x2f6b1d35 * (index + 1))) >>> 0);
  const count = ROCKS_PER_STAGE[index];
  return Array.from({ length: count }, (_, number) => {
    const first = index === 0 ? 0.55 : 0.16;
    const point = sample(first + (0.92 - first) * (number + random() * 0.7) / count);
    return { x: point.x, y: point.y, period: 2.6 + random() * 1.4, offset: random() * 4, warning: 0, falls: 0 };
  });
}

export function updateRocks(state) {
  for (const rock of state.cave.rocks) {
    const beat = (state.caveTime + rock.offset) / rock.period;
    const falls = Math.floor(beat);
    const left = (1 - (beat - falls)) * rock.period;
    rock.warning = left < ROCK_WARNING ? 1 - left / ROCK_WARNING : 0;
    if (falls === rock.falls) continue;
    const first = state.caveTime < rock.period && rock.falls === 0 && falls <= Math.floor(rock.offset / rock.period);
    rock.falls = falls;
    if (first) continue;
    state.events.push({ type: 'rockfall', x: rock.x, y: rock.y });
    for (const beam of livingBeams(state)) {
      if (length(beam.x - rock.x, beam.y - rock.y) < ROCK_RADIUS) hurtBeam(state, beam, ROCK_DAMAGE, 'rockHit');
    }
  }
}
