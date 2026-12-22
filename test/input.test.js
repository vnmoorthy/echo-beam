import assert from 'node:assert/strict';
import test from 'node:test';
import { createInput } from '../src/input/input.js';

test('window input handles pointers, buttons, release, and keyboard priority', () => {
  const target = fakeTarget();
  const input = createInput(target, { getPointerAnchor: () => ({ x: 400, y: 300 }) });
  const button = { tagName: 'BUTTON', closest: () => button };
  let prevented = false;

  target.emit('pointerdown', {
    target: button,
    pointerId: 1,
    clientX: 500,
    clientY: 300,
    preventDefault() { prevented = true; }
  });
  assert.deepEqual(input.get(), { x: 0, y: 0, dash: false });
  assert.equal(prevented, false);

  target.emit('pointerdown', {
    target: { tagName: 'CANVAS' },
    pointerId: 1,
    clientX: 500,
    clientY: 300,
    preventDefault() { prevented = true; }
  });
  assert.deepEqual(input.get(), { x: 100, y: 0, dash: false });
  assert.equal(prevented, true);

  target.emit('pointerdown', { pointerId: 2, clientX: 400, clientY: 400, preventDefault() {} });
  assert.deepEqual(input.get(), { x: 100, y: 0, dash: true }, 'a second pointer dashes without dropping the steering');
  target.emit('pointerup', { pointerId: 2 });
  assert.deepEqual(input.get(), { x: 100, y: 0, dash: false });
  target.emit('pointerup', { pointerId: 1 });
  assert.deepEqual(input.get(), { x: 0, y: 0, dash: false });

  target.emit('pointerdown', { pointerId: 3, clientX: 500, clientY: 300, preventDefault() {} });
  target.emit('keydown', { code: 'ArrowLeft', preventDefault() {} });
  assert.deepEqual(input.get(), { x: -1, y: 0, dash: false });
  input.destroy();
});

function fakeTarget() {
  const listeners = new Map();
  return {
    innerWidth: 800,
    innerHeight: 600,
    addEventListener(type, listener) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(listener);
    },
    removeEventListener(type, listener) {
      listeners.get(type)?.delete(listener);
    },
    emit(type, event) {
      for (const listener of listeners.get(type) || []) listener(event);
    }
  };
}

test('touch uses a floating stick and a second finger dashes', () => {
  const target = fakeTarget();
  const input = createInput(target);
  const touch = (type, pointerId, clientX, clientY, timeStamp = 0) => target.emit(type, { pointerType: 'touch', pointerId, clientX, clientY, timeStamp });
  touch('pointerdown', 1, 100, 400);
  assert.deepEqual(input.get(), { x: 0, y: 0, dash: false });
  touch('pointermove', 1, 106, 400);
  assert.deepEqual(input.get(), { x: 0, y: 0, dash: false }, 'inside the dead zone');
  touch('pointermove', 1, 100, 360);
  assert.deepEqual(input.get(), { x: 0, y: -40, dash: false });
  touch('pointermove', 1, 300, 400);
  assert.ok(Math.abs(Math.hypot(input.get().x, input.get().y) - 70) < 1e-9, 'the origin follows the finger');
  touch('pointerdown', 2, 500, 400);
  assert.equal(input.get().dash, true);
  touch('pointerup', 2, 500, 400);
  assert.equal(input.get().dash, false);
  input.setDash(true);
  assert.equal(input.get().dash, true);
  input.release();
  assert.deepEqual(input.get(), { x: 0, y: 0, dash: false });
  input.destroy();
});

test('with tilt on, a tap dashes and a drag takes over steering', () => {
  const target = fakeTarget();
  const input = createInput(target, { tilt: { enabled: true, get: () => ({ x: 9, y: 0 }) } });
  const touch = (type, clientX, timeStamp) => target.emit(type, { pointerType: 'touch', pointerId: 1, clientX, clientY: 300, timeStamp });
  assert.deepEqual(input.get(), { x: 9, y: 0, dash: false });
  touch('pointerdown', 200, 1000);
  assert.deepEqual(input.get(), { x: 9, y: 0, dash: false }, 'a resting finger does not stop tilt');
  touch('pointerup', 200, 1100);
  assert.deepEqual(input.get(), { x: 9, y: 0, dash: true });
  touch('pointerdown', 200, 2000);
  touch('pointermove', 160, 2050);
  assert.deepEqual([input.get().x, input.get().y], [-40, 0]);
  input.destroy();
});
