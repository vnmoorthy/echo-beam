const NORMAL_VIEW = { width: 640, height: 520 };

/** World-to-screen scale. Small screens zoom out so there is always time to react to what is ahead. */
export function viewScale(width, height) {
  return Math.max(0.55, Math.min(1, width / NORMAL_VIEW.width, height / NORMAL_VIEW.height));
}

/** Follow the player, looking ahead in the direction of travel. */
export function updateCamera(state, width, height, dt, previous, reducedMotion) {
  const scale = viewScale(width, height);
  const viewWidth = width / scale;
  const viewHeight = height / scale;
  const speed = Math.hypot(state.player.vx, state.player.vy) || 1;
  const leadX = Math.max(90, Math.min(170, viewWidth * 0.25));
  const leadY = Math.min(90, viewHeight * 0.12);
  const x = clampAxis(state.player.x + state.player.vx / speed * leadX - viewWidth / 2, state.cave.pixelWidth, viewWidth);
  const y = clampAxis(state.player.y + state.player.vy / speed * leadY - viewHeight / 2, state.cave.pixelHeight, viewHeight);
  if (!previous || previous.cave !== state.cave || previous.scale !== scale) return { x, y, scale, cave: state.cave };
  const follow = reducedMotion ? 1 : 1 - Math.exp(-Math.min(dt, 0.05) * 8);
  return {
    x: previous.x + (x - previous.x) * follow,
    y: previous.y + (y - previous.y) * follow,
    scale,
    cave: state.cave
  };
}

function clampAxis(value, worldSize, viewSize) {
  if (viewSize >= worldSize) return (worldSize - viewSize) / 2;
  return Math.max(0, Math.min(worldSize - viewSize, value));
}
