import { flowField, TILE, tileCenter, worldToTile } from '../sim/cave.js';

export function raceSummary(state) {
  if (state.phase === 'won') {
    if (state.echoFinishFrame !== null) {
      const seconds = Math.max(0, (state.frame - state.echoFinishFrame) / 60);
      return `Echo finished ${formatSeconds(seconds)} before you`;
    }
    return `You finished ${formatSeconds(remainingSeconds(state.echo, state.cave))} ahead`;
  }
  if (state.echoCaveFinish && state.echoFinishFrame !== null) {
    const seconds = Math.max(0, (state.frame - state.echoFinishFrame) / 60);
    return `Echo was ${formatSeconds(seconds)} ahead`;
  }
  const difference = remainingSeconds(state.player, state.cave) - remainingSeconds(state.echo, state.cave);
  if (Math.abs(difference) < 0.15) return 'You and Echo were neck and neck';
  if (difference > 0) return `Echo was ${formatSeconds(difference)} ahead`;
  return `You were ${formatSeconds(-difference)} ahead`;
}

export function runSentence(state) {
  if (state.phase === 'won') return 'You lit the way through the dark.';
  if (state.outReason === 'last') return 'Everyone else got out first.';
  if (state.echoCaveFinish) return 'Echo reached the light first.';
  if (state.merged) return 'You joined your Echo, but still went out.';
  if (state.score === 0) return 'You reached no lumens this run.';
  return 'The cavern kept your light.';
}

function remainingSeconds(beam, cave) {
  if (beam.finished) return 0;
  const exit = tileCenter(cave.exit);
  const field = cave.exitField || (cave.exitField = flowField(cave, exit));
  const cell = worldToTile(beam, cave);
  const distance = field[cell.y]?.[cell.x]?.distance;
  if (distance !== undefined && distance !== null) return distance * TILE / 235;
  return Math.hypot(beam.x - exit.x, beam.y - exit.y) / 235;
}

function formatSeconds(seconds) {
  return `${Math.max(0.1, seconds).toFixed(1)}s`;
}
