import assert from 'node:assert/strict';
import test from 'node:test';
import { createTilt, screenTilt, tiltDirection } from '../src/input/tilt.js';

const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1e-6, `${label}: ${actual} is not ${expected}`);

test('a flat phone reads zero and tips the way a marble would roll', () => {
  near(screenTilt(0, 0).roll, 0, 'flat roll');
  near(screenTilt(0, 0).pitch, 0, 'flat pitch');
  near(screenTilt(0, 20).roll, 20, 'right edge down');
  near(screenTilt(0, -20).roll, -20, 'left edge down');
  near(screenTilt(20, 0).pitch, 20, 'bottom edge down');
  near(screenTilt(-20, 0).pitch, -20, 'top edge down');
});

test('steering is relative to how the phone is held', () => {
  for (const held of [0, 45, 80]) {
    const neutral = screenTilt(held, 0);
    assert.deepEqual(tiltDirection(screenTilt(held, 0), neutral), { x: 0, y: 0 });
    assert.deepEqual(tiltDirection(screenTilt(held + 2, 0), neutral), { x: 0, y: 0 }, 'dead zone');
    near(tiltDirection(screenTilt(held + 10, 0), neutral).y, 10, `held at ${held}, tipped down`);
    near(tiltDirection(screenTilt(held - 10, 0), neutral).y, -10, `held at ${held}, tipped up`);
    const lean = leaning(held, 12);
    const right = tiltDirection(screenTilt(lean.beta, lean.gamma), neutral);
    near(right.x, 12, `held at ${held}, leaned right`);
    near(right.y, 0, `held at ${held}, leaned right, no drift`);
  }
  // Past vertical the raw angles jump; the direction must not.
  near(tiltDirection(screenTilt(95, 0), screenTilt(85, 0)).y, 10, 'through vertical');
});

test('the axes follow the screen when the phone is turned', () => {
  // Bottom edge of the device down, seen from each orientation of the screen.
  const cases = [[0, 'pitch', 1], [90, 'roll', -1], [180, 'pitch', -1], [270, 'roll', 1]];
  for (const [angle, axis, sign] of cases) near(screenTilt(15, 0, angle)[axis], 15 * sign, `screen at ${angle}`);
});

test('tilt asks for permission, takes a neutral, re-centres and falls back', async () => {
  const refused = [];
  const denied = createTilt(fakeHost({ answer: 'denied' }), { onUnavailable: (text) => refused.push(text) });
  assert.equal(await denied.enable(), false);
  assert.match(refused[0], /Motion access is off/);

  const host = fakeHost({ answer: 'granted' });
  const tilt = createTilt(host);
  assert.equal(await tilt.enable(), true);
  host.emit({ beta: 40, gamma: 0, timeStamp: 0 });
  assert.deepEqual(tilt.get(), { x: 0, y: 0 });
  host.emit({ beta: 40, gamma: 25, timeStamp: 2000 });
  assert.ok(tilt.get().x > 10);
  tilt.recentre();
  host.emit({ beta: 40, gamma: 25, timeStamp: 2016 });
  assert.deepEqual(tilt.get(), { x: 0, y: 0 });

  const silent = [];
  const still = fakeHost({});
  const none = createTilt(still, { onUnavailable: (text) => silent.push(text) });
  await none.enable();
  still.fireTimer();
  assert.match(silent[0], /No motion sensor/);
  assert.equal(none.enabled, false);
});

/** Sensor angles for a phone held at a pitch and then leaned sideways, worked out from gravity. */
function leaning(pitch, roll) {
  const p = pitch * Math.PI / 180;
  const r = roll * Math.PI / 180;
  const down = Math.cos(r) * Math.sin(p);
  const back = Math.cos(r) * Math.cos(p);
  return { beta: Math.asin(down) * 180 / Math.PI, gamma: Math.atan2(Math.sin(r), back) * 180 / Math.PI };
}

function fakeHost({ answer }) {
  let listener = null;
  let timer = null;
  return {
    DeviceOrientationEvent: answer ? { requestPermission: async () => answer } : {},
    addEventListener(name, value) {
      if (name === 'deviceorientation') listener = value;
    },
    removeEventListener() {
      listener = null;
    },
    setTimeout(callback) {
      timer = callback;
      return 1;
    },
    clearTimeout() {
      timer = null;
    },
    emit: (event) => listener?.(event),
    fireTimer: () => timer?.()
  };
}
