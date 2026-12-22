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
  assert.deepEqual(input.get(), { x: 0, y: 0, dash: true });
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
