export function buildDistanceField(contours, worldWidth, worldHeight, scale = 4) {
  const width = Math.max(1, Math.ceil(worldWidth / scale));
  const height = Math.max(1, Math.ceil(worldHeight / scale));
  const open = rasterizeOpen(contours, width, height, scale);
  const toSolid = exactEdt(open, width, height, 0);
  const toOpen = exactEdt(open, width, height, 1);
  const data = new Float32Array(open.length);
  const maximum = Math.hypot(worldWidth, worldHeight);
  for (let index = 0; index < data.length; index += 1) {
    const distance = open[index] ? Math.sqrt(toSolid[index]) : -Math.sqrt(toOpen[index]);
    data[index] = Math.max(-maximum, Math.min(maximum, distance * scale));
  }
  return { data, width, height, scale };
}

function rasterizeOpen(contours, width, height, scale) {
  const open = new Uint8Array(width * height);
  const intersections = [];
  for (let y = 0; y < height; y += 1) {
    const worldY = y * scale;
    intersections.length = 0;
    for (const loop of contours) {
      if (loop.length < 4) continue;
      for (let index = 0, previous = loop.length - 1; index < loop.length; previous = index, index += 1) {
        const first = loop[previous];
        const second = loop[index];
        if ((first.y > worldY) === (second.y > worldY)) continue;
        intersections.push(first.x + (worldY - first.y) * (second.x - first.x) / (second.y - first.y));
      }
    }
    intersections.sort((first, second) => first - second);
    for (let index = 0; index + 1 < intersections.length; index += 2) {
      const start = Math.max(0, Math.ceil(intersections[index] / scale));
      const end = Math.min(width, Math.ceil(intersections[index + 1] / scale));
      open.fill(1, y * width + start, y * width + end);
    }
  }
  return open;
}

export function exactEdt(mask, width, height, zeroValue) {
  const size = width * height;
  const first = new Float64Array(size);
  const result = new Float64Array(size);
  const row = new Float64Array(Math.max(width, height));
  const transformed = new Float64Array(Math.max(width, height));
  const vertices = new Int32Array(Math.max(width, height));
  const boundaries = new Float64Array(Math.max(width, height) + 1);
  for (let index = 0; index < size; index += 1) first[index] = mask[index] === zeroValue ? 0 : 1e12;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) row[x] = first[y * width + x];
    edt1d(row, width, transformed, vertices, boundaries);
    for (let x = 0; x < width; x += 1) result[y * width + x] = transformed[x];
  }
  for (let x = 0; x < width; x += 1) {
    for (let y = 0; y < height; y += 1) row[y] = result[y * width + x];
    edt1d(row, height, transformed, vertices, boundaries);
    for (let y = 0; y < height; y += 1) result[y * width + x] = transformed[y];
  }
  return result;
}

function edt1d(row, length, output, vertices, boundaries) {
  let count = 0;
  vertices[0] = 0;
  boundaries[0] = -Infinity;
  boundaries[1] = Infinity;
  for (let index = 1; index < length; index += 1) {
    let intersection = 0;
    while (true) {
      const vertex = vertices[count];
      intersection = (row[index] + index * index - row[vertex] - vertex * vertex) / (2 * index - 2 * vertex);
      if (intersection <= boundaries[count] && count > 0) count -= 1;
      else break;
    }
    count += 1;
    vertices[count] = index;
    boundaries[count] = intersection;
    boundaries[count + 1] = Infinity;
  }
  count = 0;
  for (let index = 0; index < length; index += 1) {
    while (boundaries[count + 1] < index) count += 1;
    const vertex = vertices[count];
    const delta = index - vertex;
    output[index] = delta * delta + row[vertex];
  }
}
