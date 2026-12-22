export function makeGlowSprite(color, radius, coreRadius = radius * 0.22) {
  const canvas = document.createElement('canvas');
  const size = Math.ceil(radius * 2);
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(radius, radius, coreRadius, radius, radius, radius);
  gradient.addColorStop(0, color);
  gradient.addColorStop(0.28, color.replace('1)', '0.42)'));
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  context.fillStyle = gradient;
  context.beginPath();
  context.arc(radius, radius, radius, 0, Math.PI * 2);
  context.fill();
  return { canvas, radius };
}

export function drawSprite(context, sprite, x, y, scale = 1, alpha = 1) {
  context.globalAlpha = alpha;
  context.drawImage(sprite.canvas, x - sprite.radius * scale, y - sprite.radius * scale, sprite.radius * 2 * scale, sprite.radius * 2 * scale);
  context.globalAlpha = 1;
}
