export function makeGlowSprite(color, radius, coreRadius = radius * 0.22) {
  const canvas = document.createElement('canvas');
  const size = Math.ceil(radius * 2);
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(radius, radius, 0, radius, radius, radius);
  gradient.addColorStop(0, '#ffffff');
  gradient.addColorStop(Math.min(0.3, coreRadius / radius), color);
  gradient.addColorStop(0.36, alpha(color, 0.5));
  gradient.addColorStop(1, alpha(color, 0));
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  return { canvas, radius };
}

export function makeLightSprite(color, radius) {
  const canvas = document.createElement('canvas');
  canvas.width = radius * 2;
  canvas.height = radius * 2;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(radius, radius, 0, radius, radius, radius);
  gradient.addColorStop(0, color);
  gradient.addColorStop(0.32, alpha(color, 0.94));
  gradient.addColorStop(0.7, alpha(color, 0.48));
  gradient.addColorStop(1, alpha(color, 0));
  context.fillStyle = gradient;
  context.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, radius };
}

export function drawSprite(context, sprite, x, y, scale = 1, alphaValue = 1) {
  const previous = context.globalAlpha;
  context.globalAlpha = previous * alphaValue;
  context.drawImage(sprite.canvas, x - sprite.radius * scale, y - sprite.radius * scale, sprite.radius * 2 * scale, sprite.radius * 2 * scale);
  context.globalAlpha = previous;
}

function alpha(color, value) {
  if (color.startsWith('#')) {
    const red = Number.parseInt(color.slice(1, 3), 16);
    const green = Number.parseInt(color.slice(3, 5), 16);
    const blue = Number.parseInt(color.slice(5, 7), 16);
    return `rgba(${red},${green},${blue},${value})`;
  }
  return color.replace(/,\s*[\d.]+\)$/, `,${value})`);
}
