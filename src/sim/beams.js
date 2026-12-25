/** Every beam still racing in this cavern. */
export function livingBeams(state) {
  return [state.player, state.echo, ...state.rivals].filter((beam) => !beam.dead && !beam.finished);
}

/** Damage with every kind of protection applied. Returns true if it hurt. */
export function hurtBeam(state, beam, amount, eventType) {
  if (beam.invulnerable > 0) return false;
  // A dash passes through danger. Echo dashed there first, so it does too.
  if (beam.dashTimer > 0 && (beam === state.player || beam === state.echo)) return false;
  beam.invulnerable = 0.6;
  if (beam.shield > 0) {
    beam.shield -= 1;
    state.events.push({ type: 'shielded', x: beam.x, y: beam.y, by: beam.color });
    return false;
  }
  beam.health -= amount * (beam.toughness ?? 1);
  state.events.push({ type: eventType, x: beam.x, y: beam.y, by: beam.color });
  return true;
}
