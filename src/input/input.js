import { createStick, moveStick, stickDirection } from './stick.js';

const DIRECTIONS = {
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1]
};
const COMMANDS = { KeyP: 'pause', Escape: 'pause', KeyR: 'restart', KeyM: 'mute', Digit1: 'pick1', Digit2: 'pick2', Digit3: 'pick3' };
const TAP_TIME = 260;
const TAKE_OVER = 16;
const DASH_HOLD = 90;

/**
 * Every way to steer, merged into one direction: keys first, then finger or mouse, then tilt.
 * Fingers use a floating stick, so the hand never hides the beam. The mouse steers toward the pointer.
 */
export function createInput(target, { onFirstInput, onSteer, getPointerAnchor, onCommand, tilt } = {}) {
  const keys = new Set();
  const pointers = new Map();
  let dashButton = false;
  let dashUntil = 0;
  let sawFirstInput = false;

  function firstInput() {
    if (sawFirstInput) return;
    sawFirstInput = true;
    onFirstInput?.();
  }

  function keyVector() {
    let x = 0;
    let y = 0;
    for (const code of keys) {
      if (!DIRECTIONS[code]) continue;
      x += DIRECTIONS[code][0];
      y += DIRECTIONS[code][1];
    }
    return { x: Math.sign(x), y: Math.sign(y) };
  }

  function pointerVector() {
    const [pointer] = pointers.values();
    if (!pointer) return null;
    if (pointer.stick) {
      if (tilt?.enabled && !pointer.tookOver) return null;
      return stickDirection(pointer.stick);
    }
    const anchor = getPointerAnchor?.() || { x: target.innerWidth / 2, y: target.innerHeight / 2 };
    const x = pointer.x - anchor.x;
    const y = pointer.y - anchor.y;
    return Math.hypot(x, y) < 8 ? { x: 0, y: 0 } : { x, y };
  }

  function onKeyDown(event) {
    if (event.target?.tagName === 'INPUT') return;
    const steering = event.code in DIRECTIONS || event.code === 'Space';
    if (steering && event.target?.tagName !== 'BUTTON') event.preventDefault();
    if (event.repeat) return;
    if (COMMANDS[event.code]) {
      onCommand?.(COMMANDS[event.code]);
      return;
    }
    firstInput();
    if (steering) onSteer?.();
    keys.add(event.code);
  }

  function onKeyUp(event) {
    keys.delete(event.code);
  }

  function onPointerDown(event) {
    firstInput();
    if (event.target?.closest?.('button, input')) return;
    if (event.target?.tagName === 'CANVAS') event.preventDefault?.();
    const { clientX: x, clientY: y } = event;
    pointers.set(event.pointerId, {
      x, y,
      startX: x, startY: y,
      startTime: event.timeStamp || 0,
      tookOver: false,
      stick: event.pointerType === 'touch' ? createStick(x, y) : null
    });
  }

  function onPointerMove(event) {
    const pointer = pointers.get(event.pointerId);
    if (!pointer) return;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    if (!pointer.stick) return;
    pointer.stick = moveStick(pointer.stick, pointer.x, pointer.y);
    if (Math.hypot(pointer.x - pointer.startX, pointer.y - pointer.startY) > TAKE_OVER) pointer.tookOver = true;
  }

  function onPointerUp(event) {
    const pointer = pointers.get(event.pointerId);
    pointers.delete(event.pointerId);
    const quick = (event.timeStamp || 0) - (pointer?.startTime ?? 0) < TAP_TIME;
    if (pointer?.stick && tilt?.enabled && !pointer.tookOver && quick) dashUntil = performance.now() + DASH_HOLD;
  }

  function release() {
    keys.clear();
    pointers.clear();
    dashButton = false;
    dashUntil = 0;
  }

  const listeners = {
    keydown: onKeyDown,
    keyup: onKeyUp,
    pointerdown: onPointerDown,
    pointermove: onPointerMove,
    pointerup: onPointerUp,
    pointercancel: onPointerUp,
    blur: release,
    contextmenu: (event) => event.preventDefault()
  };
  for (const [name, listener] of Object.entries(listeners)) target.addEventListener(name, listener);

  return {
    get() {
      const key = keyVector();
      const direction = key.x || key.y ? key : pointerVector() || tilt?.get() || { x: 0, y: 0 };
      const dash = keys.has('Space') || dashButton || pointers.size >= 2 || performance.now() < dashUntil;
      return { x: direction.x, y: direction.y, dash };
    },
    /** The on-screen stick to draw, or null. */
    get stick() {
      const [pointer] = pointers.values();
      return pointer?.stick && (!tilt?.enabled || pointer.tookOver) ? pointer.stick : null;
    },
    setDash(pressed) {
      dashButton = pressed;
    },
    release,
    destroy() {
      for (const [name, listener] of Object.entries(listeners)) target.removeEventListener(name, listener);
    }
  };
}
