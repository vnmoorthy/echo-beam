const DEGREES = 180 / Math.PI;
const RADIANS = Math.PI / 180;
export const TILT_DEAD_ZONE = 3;

/**
 * Pitch and roll of the screen in degrees, from the direction of gravity rather than raw beta and gamma,
 * so holding the phone upright or turning it sideways does not flip the axes.
 * Positive roll: right edge down. Positive pitch: bottom edge down.
 */
export function screenTilt(beta, gamma, screenAngle = 0) {
  const b = beta * RADIANS;
  const g = gamma * RADIANS;
  // Gravity along the device's right edge, bottom edge and out of its back.
  const right = Math.cos(b) * Math.sin(g);
  const down = Math.sin(b);
  const back = Math.cos(b) * Math.cos(g);
  const a = screenAngle * RADIANS;
  const x = right * Math.cos(a) - down * Math.sin(a);
  const y = right * Math.sin(a) + down * Math.cos(a);
  return {
    roll: Math.atan2(x, Math.hypot(y, back)) * DEGREES,
    pitch: Math.atan2(y, back) * DEGREES
  };
}

/** Direction to steer: where a marble on the screen would roll, compared with how the phone was first held. */
export function tiltDirection(tilt, neutral, deadZone = TILT_DEAD_ZONE) {
  const x = tilt.roll - neutral.roll;
  const y = wrapDegrees(tilt.pitch - neutral.pitch);
  return Math.hypot(x, y) < deadZone ? { x: 0, y: 0 } : { x, y };
}

function wrapDegrees(value) {
  return ((value + 540) % 360) - 180;
}

/** Motion-sensor steering. `enable` must be called directly from a tap: iPhones only ask for permission then. */
export function createTilt(host = window, { onUnavailable } = {}) {
  let enabled = false;
  let neutral = null;
  let current = null;
  let lastReading = 0;
  let timer = 0;

  function screenAngle() {
    return host.screen?.orientation?.angle ?? host.orientation ?? 0;
  }

  function onOrientation(event) {
    if (event.beta === null || event.gamma === null) return;
    const reading = screenTilt(event.beta, event.gamma, screenAngle());
    const now = event.timeStamp || 0;
    const blend = current ? 1 - Math.exp(-Math.max(1, now - lastReading) / 80) : 1;
    lastReading = now;
    current = current ? {
      roll: current.roll + (reading.roll - current.roll) * blend,
      pitch: current.pitch + wrapDegrees(reading.pitch - current.pitch) * blend
    } : reading;
    if (!neutral) neutral = { ...current };
  }

  function recentre() {
    neutral = null;
    current = null;
  }

  function disable() {
    enabled = false;
    host.clearTimeout(timer);
    host.removeEventListener('deviceorientation', onOrientation);
    host.removeEventListener('orientationchange', recentre);
    recentre();
  }

  return {
    get supported() {
      return 'DeviceOrientationEvent' in host && host.isSecureContext !== false;
    },
    get enabled() {
      return enabled;
    },
    async enable() {
      if (enabled) return true;
      const request = host.DeviceOrientationEvent?.requestPermission;
      if (request) {
        const answer = await request.call(host.DeviceOrientationEvent).catch(() => 'denied');
        if (answer !== 'granted') {
          onUnavailable?.('Motion access is off. Using touch.');
          return false;
        }
      }
      enabled = true;
      recentre();
      host.addEventListener('deviceorientation', onOrientation);
      host.addEventListener('orientationchange', recentre);
      timer = host.setTimeout(() => {
        if (current) return;
        disable();
        onUnavailable?.('No motion sensor found. Using touch.');
      }, 1200);
      return true;
    },
    disable,
    recentre,
    get() {
      return enabled && current && neutral ? tiltDirection(current, neutral) : { x: 0, y: 0 };
    }
  };
}
