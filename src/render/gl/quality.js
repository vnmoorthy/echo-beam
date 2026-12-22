const STEP_DOWN = 0.2;
const STEP_UP = 0.1;

/** Internal resolution that follows the frame rate: quick to drop, slow to climb back. */
export function createQuality(limit) {
  let ceiling = limit;
  let scale = limit;
  let average = 1 / 60;
  let since = 0;
  let drops = 0;

  return {
    get scale() {
      return scale;
    },
    setCeiling(value) {
      ceiling = value;
      scale = Math.min(scale, ceiling);
    },
    /** Returns true when the render targets need a new size. */
    update(dt) {
      if (dt <= 0 || dt > 0.12) return false;
      average += (dt - average) * 0.05;
      since += dt;
      const floor = Math.min(0.6, ceiling);
      if (since > 1 && average > 0.0205 && scale > floor) {
        scale = Math.max(floor, scale - STEP_DOWN);
        drops += 1;
      } else if (since > 6 * (drops + 1) && average < 0.0172 && scale < ceiling) {
        scale = Math.min(ceiling, scale + STEP_UP);
      } else return false;
      since = 0;
      average = 1 / 60;
      return true;
    }
  };
}
