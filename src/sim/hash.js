export function stateHash(state) {
  const parts = [
    state.seed,
    state.frame,
    state.caveIndex,
    state.phase,
    state.score,
    state.multiplier.toFixed(3),
    state.player.x.toFixed(3),
    state.player.y.toFixed(3),
    state.player.health.toFixed(3),
    state.echo.x.toFixed(3),
    state.echo.y.toFixed(3),
    state.echo.health.toFixed(3),
    state.echo.mode,
    state.recording.length
  ];
  for (const point of state.player.trail.slice(-8)) parts.push(point.x.toFixed(2), point.y.toFixed(2));
  for (const point of state.echo.trail.slice(-8)) parts.push(point.x.toFixed(2), point.y.toFixed(2));
  for (const rival of state.rivals) parts.push(rival.x.toFixed(3), rival.y.toFixed(3), rival.health.toFixed(3));
  for (const lumen of state.cave.lumens) parts.push(lumen.taken ? 1 : 0, lumen.rich ? 1 : 0);
  const text = parts.join('|');
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}
