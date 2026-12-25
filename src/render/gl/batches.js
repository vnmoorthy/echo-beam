const CORNERS = new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]);
const BEAM_FLOATS = 8;
const SPRITE_FLOATS = 12;
const MAX_BEAM_VERTICES = 3072;
const MAX_SPRITES = 700;

export const SHAPE = { glow: 0, crystal: 1, daylight: 2, devourer: 3, eyes: 4, spark: 5, rock: 6, ring: 7, bar: 8, mine: 9 };

export function createFullscreen(gl) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, CORNERS, gl.STATIC_DRAW);
  attribute(gl, 0, 2, 8, 0);
  gl.bindVertexArray(null);
  return () => {
    gl.bindVertexArray(vao);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  };
}

/** Beams as one continuous ribbon per trail. */
export function createBeamBatch(gl) {
  const data = new Float32Array(MAX_BEAM_VERTICES * BEAM_FLOATS);
  const vao = gl.createVertexArray();
  const buffer = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
  attribute(gl, 0, 2, 32, 0);
  attribute(gl, 1, 2, 32, 8);
  attribute(gl, 2, 4, 32, 16);
  gl.bindVertexArray(null);
  let count = 0;

  function vertex(x, y, side, along, color) {
    data.set([x, y, side, along, color[0], color[1], color[2], color[3]], count * BEAM_FLOATS);
    count += 1;
  }

  return {
    begin() {
      count = 0;
    },
    add(beam, width, color) {
      const points = beam.dead ? beam.trail : [...beam.trail, beam];
      if (points.length < 2) return;
      let left = null;
      for (let index = 0; index < points.length; index += 1) {
        if (count + 6 > MAX_BEAM_VERTICES) return;
        const before = points[Math.max(0, index - 1)];
        const after = points[Math.min(points.length - 1, index + 1)];
        const dx = after.x - before.x;
        const dy = after.y - before.y;
        const length = Math.max(0.001, Math.hypot(dx, dy));
        const along = index / (points.length - 1);
        const half = width * (0.3 + 0.7 * along);
        const edge = {
          along,
          ax: points[index].x - dy / length * half,
          ay: points[index].y + dx / length * half,
          bx: points[index].x + dy / length * half,
          by: points[index].y - dx / length * half
        };
        if (left) {
          vertex(left.ax, left.ay, -1, left.along, color);
          vertex(left.bx, left.by, 1, left.along, color);
          vertex(edge.ax, edge.ay, -1, along, color);
          vertex(left.bx, left.by, 1, left.along, color);
          vertex(edge.bx, edge.by, 1, along, color);
          vertex(edge.ax, edge.ay, -1, along, color);
        }
        left = edge;
      }
    },
    draw() {
      if (!count) return;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, count * BEAM_FLOATS);
      gl.drawArrays(gl.TRIANGLES, 0, count);
    }
  };
}

/** Instanced quads; the shape number picks the look in the fragment shader. */
export function createSpriteBatch(gl) {
  const data = new Float32Array(MAX_SPRITES * SPRITE_FLOATS);
  const vao = gl.createVertexArray();
  const instances = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, CORNERS, gl.STATIC_DRAW);
  attribute(gl, 0, 2, 8, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, instances);
  gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
  attribute(gl, 1, 2, 48, 0, 1);
  attribute(gl, 2, 2, 48, 8, 1);
  attribute(gl, 3, 4, 48, 16, 1);
  attribute(gl, 4, 4, 48, 32, 1);
  gl.bindVertexArray(null);
  let count = 0;

  return {
    begin() {
      count = 0;
    },
    add(shape, x, y, width, height, color, strength, seed = 0, rotation = 0) {
      if (count >= MAX_SPRITES) return;
      data.set([x, y, width, height, color[0], color[1], color[2], strength, shape, rotation, seed, 0], count * SPRITE_FLOATS);
      count += 1;
    },
    draw() {
      if (!count) return;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, instances);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, count * SPRITE_FLOATS);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count);
    }
  };
}

function attribute(gl, location, size, stride, offset, divisor = 0) {
  gl.enableVertexAttribArray(location);
  gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset);
  if (divisor) gl.vertexAttribDivisor(location, divisor);
}
