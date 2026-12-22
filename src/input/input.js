export function createInput(target, { onFirstInput, onSteer, getPointerAnchor, onCommand }) {
  const keys = new Set();
  const pointers = new Map();
  let spaceDash = false;
  let sawFirstInput = false;

  function firstInput() {
    if (sawFirstInput) return;
    sawFirstInput = true;
    onFirstInput?.();
  }

  function keyVector() {
    let x = 0;
    let y = 0;
    if (keys.has('ArrowLeft') || keys.has('KeyA')) x -= 1;
    if (keys.has('ArrowRight') || keys.has('KeyD')) x += 1;
    if (keys.has('ArrowUp') || keys.has('KeyW')) y -= 1;
    if (keys.has('ArrowDown') || keys.has('KeyS')) y += 1;
    return { x, y };
  }

  function pointerVector() {
    if (pointers.size !== 1) return { x: 0, y: 0 };
    const pointer = [...pointers.values()][0];
    let fallbackAnchor;
    if (typeof target.getBoundingClientRect === 'function') {
      const rect = target.getBoundingClientRect();
      fallbackAnchor = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    } else {
      fallbackAnchor = { x: target.innerWidth / 2, y: target.innerHeight / 2 };
    }
    const anchor = getPointerAnchor?.() || fallbackAnchor;
    const x = pointer.x - anchor.x;
    const y = pointer.y - anchor.y;
    return Math.hypot(x, y) < 8 ? { x: 0, y: 0 } : { x, y };
  }

  function onKeyDown(event) {
    if (event.repeat) return;
    if (event.code.startsWith('Arrow') || ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space'].includes(event.code)) event.preventDefault();
    if (event.code === 'KeyP' || event.code === 'Escape') {
      onCommand?.('pause');
      return;
    }
    if (event.code === 'KeyR') {
      onCommand?.('restart');
      return;
    }
    if (event.code === 'KeyM') {
      onCommand?.('mute');
      return;
    }
    firstInput();
    if (event.code.startsWith('Arrow') || ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space'].includes(event.code)) onSteer?.();
    keys.add(event.code);
    if (event.code === 'Space') spaceDash = true;
  }

  function onKeyUp(event) {
    keys.delete(event.code);
    if (event.code === 'Space') spaceDash = false;
  }

  function onPointerDown(event) {
    if (event.target?.closest?.('button')) return;
    firstInput();
    if (event.target?.tagName === 'CANVAS') event.preventDefault();
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  }

  function onPointerMove(event) {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  }

  function onPointerUp(event) {
    pointers.delete(event.pointerId);
  }

  target.addEventListener('keydown', onKeyDown);
  target.addEventListener('keyup', onKeyUp);
  target.addEventListener('pointerdown', onPointerDown);
  target.addEventListener('pointermove', onPointerMove);
  target.addEventListener('pointerup', onPointerUp);
  target.addEventListener('pointercancel', onPointerUp);
  target.addEventListener('contextmenu', preventContextMenu);

  return {
    get() {
      const key = keyVector();
      const pointer = pointerVector();
      const x = key.x || pointer.x;
      const y = key.y || pointer.y;
      return { x, y, dash: spaceDash || pointers.size >= 2 };
    },
    destroy() {
      target.removeEventListener('keydown', onKeyDown);
      target.removeEventListener('keyup', onKeyUp);
      target.removeEventListener('pointerdown', onPointerDown);
      target.removeEventListener('pointermove', onPointerMove);
      target.removeEventListener('pointerup', onPointerUp);
      target.removeEventListener('pointercancel', onPointerUp);
      target.removeEventListener('contextmenu', preventContextMenu);
    }
  };
}

function preventContextMenu(event) {
  event.preventDefault();
}
