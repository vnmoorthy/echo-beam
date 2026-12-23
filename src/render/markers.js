import { tileCenter } from '../sim/cave.js';
import { RACERS } from './palette.js';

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

/** Names: Echo and rivals for the first seconds of a cavern, other players' ghosts always. Drawn in world space. */
export function drawNames(state, ghosts, context) {
  if (state.caveTime < 3.5) {
    for (const rival of state.rivals || []) if (!rival.dead && !rival.finished) drawName(rival, rival.name, RACERS[rival.color].css, context);
    if (state.lastRecording && !state.echo.dead) drawEchoLabel(state.echo, context);
  }
  for (const ghost of ghosts) drawName(ghost.beam, ghost.name, RACERS.ghost.css, context);
}

function drawName(beam, name, color, context) {
  context.save();
  context.font = '600 11px system-ui, sans-serif';
  context.textAlign = 'center';
  context.fillStyle = color;
  context.shadowColor = '#000';
  context.shadowBlur = 5;
  // Racers start side by side, so their names take turns above and below.
  const lane = beam.lane ?? 0;
  context.fillText(name, beam.x, beam.y + (lane % 2 ? 28 : -18) + (lane % 2 ? 13 : -13) * Math.floor(lane / 2));
  context.restore();
}

function drawEchoLabel(echo, context) {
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
