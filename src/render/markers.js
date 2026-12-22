import { tileCenter } from '../sim/cave.js';

/** Arrow at the screen edge that points to an exit outside the view. */
export function drawExitArrow(state, context, view, width, height) {
  const exit = tileCenter(state.cave.exit);
  const screenX = (exit.x - view.x) * view.scale;
  const screenY = (exit.y - view.y) * view.scale;
  const marginX = 34;
  const marginTop = 88;
  const marginBottom = 40;
  if (screenX >= marginX && screenX <= width - marginX && screenY >= marginTop && screenY <= height - marginBottom) return;
  const x = Math.max(marginX, Math.min(width - marginX, screenX));
  const y = Math.max(marginTop, Math.min(height - marginBottom, screenY));
  context.save();
  context.translate(x, y);
  context.rotate(Math.atan2(screenY - y, screenX - x));
  context.fillStyle = 'rgba(190,240,255,0.9)';
  context.shadowColor = 'rgba(90,200,255,0.9)';
  context.shadowBlur = 14;
  context.beginPath();
  context.moveTo(11, 0);
  context.lineTo(-6, -7);
  context.lineTo(-2, 0);
  context.lineTo(-6, 7);
  context.closePath();
  context.fill();
  context.restore();
}

/** Names the Echo for the first seconds of a cavern. Drawn in world space. */
export function drawEchoLabel(echo, context) {
  context.save();
  context.font = '600 11px system-ui, sans-serif';
  context.textAlign = 'center';
  context.fillStyle = 'rgba(8,5,4,0.78)';
  context.beginPath();
  context.roundRect(echo.x - 56, echo.y - 48, 112, 22, 11);
  context.fill();
  context.fillStyle = '#ff9a70';
  context.fillText('YOU, LAST RUN', echo.x, echo.y - 33);
  context.restore();
}
