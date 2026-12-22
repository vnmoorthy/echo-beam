import { createRenderer as create2DRenderer } from './renderer2d.js';
import { createGLRenderer } from './gl/renderer.js';
import { probeWebGL2, selectRendererKind } from './gl/support.js';

export function createRenderer(canvas) {
  const force2d = new URLSearchParams(window.location.search).get('renderer') === '2d';
  let currentCanvas = canvas;
  let active = null;
  let glUsed = false;
  let lastWidth = window.innerWidth;
  let lastHeight = window.innerHeight;
  let lastDpr = Math.min(2, window.devicePixelRatio || 1);

  function use2d(error) {
    if (error) console.error('WebGL renderer failed; using 2D fallback.', error);
    const wasGL = glUsed || (active && active.kind === 'gl');
    if (active && active.destroy) active.destroy();
    if (wasGL) {
      const replacement = currentCanvas.cloneNode(false);
      currentCanvas.replaceWith(replacement);
      currentCanvas = replacement;
    }
    active = create2DRenderer(currentCanvas);
    active.resize(lastWidth, lastHeight, lastDpr);
  }

  const support = force2d ? { webgl2: false, halfFloat: false } : probeWebGL2();
  if (selectRendererKind({ force2d, ...support }) === 'gl') {
    try {
      glUsed = true;
      active = createGLRenderer(currentCanvas, { onContextLost: () => use2d() });
      active.resize(lastWidth, lastHeight, lastDpr);
    } catch (error) {
      use2d(error);
    }
  } else {
    use2d();
  }

  return {
    render(state, width, height, dt, options) {
      try {
        return active.render(state, width, height, dt, options);
      } catch (error) {
        if (active.kind === '2d') throw error;
        use2d(error);
        return active.render(state, width, height, dt, options);
      }
    },
    resize(width, height, dpr) {
      lastWidth = width;
      lastHeight = height;
      lastDpr = dpr;
      try {
        active.resize(width, height, dpr);
      } catch (error) {
        if (active.kind === '2d') throw error;
        use2d(error);
      }
    },
    get particles() {
      return active.particles;
    },
    get kind() {
      return active.kind;
    }
  };
}
