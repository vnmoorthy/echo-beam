// Browsers may round Math.sin, atan2 and hypot differently in the last digit, and a race amplifies that.
// These use only operations every engine must round the same way, so a recorded run replays exactly anywhere.

const HALF_PI = Math.PI / 2;

export function length(x, y) {
  return Math.sqrt(x * x + y * y);
}

export function sin(angle) {
  const turns = Math.round(angle / HALF_PI);
  const rest = angle - turns * HALF_PI;
  const quarter = ((turns % 4) + 4) % 4;
  if (quarter === 0) return sinCore(rest);
  if (quarter === 1) return cosCore(rest);
  if (quarter === 2) return -sinCore(rest);
  return -cosCore(rest);
}

export function cos(angle) {
  return sin(angle + HALF_PI);
}

export function atan2(y, x) {
  if (x === 0 && y === 0) return 0;
  const steep = Math.abs(y) > Math.abs(x);
  const base = atanCore(steep ? Math.abs(x) / Math.abs(y) : Math.abs(y) / Math.abs(x));
  let angle = steep ? HALF_PI - base : base;
  if (x < 0) angle = Math.PI - angle;
  return y < 0 ? -angle : angle;
}

function sinCore(x) {
  const s = x * x;
  return x * (1 - s / 6 * (1 - s / 20 * (1 - s / 42 * (1 - s / 72 * (1 - s / 110 * (1 - s / 156))))));
}

function cosCore(x) {
  const s = x * x;
  return 1 - s / 2 * (1 - s / 12 * (1 - s / 30 * (1 - s / 56 * (1 - s / 90 * (1 - s / 132)))));
}

/** Input 0 to 1. Halving the angle twice keeps the series short. */
function atanCore(value) {
  let x = value;
  x /= 1 + Math.sqrt(1 + x * x);
  x /= 1 + Math.sqrt(1 + x * x);
  const s = x * x;
  let sum = 0;
  for (let term = 21; term >= 1; term -= 2) sum = 1 / term - s * sum;
  return 4 * x * sum;
}
