export const STICK_DEAD_ZONE = 10;
const STICK_REACH = 70;

/** A thumb stick that appears where the finger lands and follows it when it is dragged too far. */
export function createStick(x, y) {
  return { originX: x, originY: y, x, y };
}

export function moveStick(stick, x, y) {
  const dx = x - stick.originX;
  const dy = y - stick.originY;
  const distance = Math.hypot(dx, dy);
  const excess = Math.max(0, distance - STICK_REACH) / (distance || 1);
  return { originX: stick.originX + dx * excess, originY: stick.originY + dy * excess, x, y };
}

export function stickDirection(stick, deadZone = STICK_DEAD_ZONE) {
  const x = stick.x - stick.originX;
  const y = stick.y - stick.originY;
  return Math.hypot(x, y) < deadZone ? { x: 0, y: 0 } : { x, y };
}
