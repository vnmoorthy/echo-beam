// GLSL ES 3.00 sources. World units are pixels of the simulation; +y points down, +z toward the viewer.

export const FULLSCREEN_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPosition;
out vec2 vUv;
void main() {
  vUv = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

const NOISE = `
float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float noise2(vec2 p) {
  vec2 cell = floor(p);
  vec2 f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash21(cell), hash21(cell + vec2(1.0, 0.0)), f.x),
             mix(hash21(cell + vec2(0.0, 1.0)), hash21(cell + vec2(1.0)), f.x), f.y);
}
`;

// Baked once per cavern: r = distance to a naturally broken wall, gb = direction toward open cave, a = wide occlusion.
export const FIELD_FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uDistance;
uniform vec2 uWorldSize;
${NOISE}
float broken(vec2 world) {
  float d = texture(uDistance, world / uWorldSize).r;
  float large = noise2(world / 150.0) - 0.5;
  float medium = noise2(world / 58.0 + 31.7) - 0.5;
  float ledges = abs(noise2(world / 27.0 + 7.3) - 0.5) * 2.0;
  return d + 3.0 + large * 24.0 + medium * 15.0 - ledges * 7.0;
}
void main() {
  vec2 world = vUv * uWorldSize;
  float d = broken(world);
  vec2 e = vec2(3.0, 0.0);
  vec2 slope = vec2(broken(world + e.xy) - broken(world - e.xy), broken(world + e.yx) - broken(world - e.yx)) / 6.0;
  float occlusion = 0.0;
  for (int i = 0; i < 8; i += 1) {
    float angle = float(i) * 0.785398;
    occlusion += smoothstep(-24.0, 46.0, broken(world + vec2(cos(angle), sin(angle)) * 44.0));
  }
  fragColor = vec4(d, slope, occlusion / 8.0);
}
`;

export const MEMORY_FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uPrevious;
uniform vec2 uWorldSize;
uniform vec4 uPlayer;
uniform vec4 uEcho;
uniform float uDelta;
float seen(vec4 light, vec2 world) {
  return (1.0 - smoothstep(0.0, max(light.z, 1.0), distance(world, light.xy))) * light.w;
}
void main() {
  vec2 world = vUv * uWorldSize;
  float previous = texture(uPrevious, vUv).r * exp(-uDelta * 0.012);
  fragColor = vec4(vec3(max(previous, max(seen(uPlayer, world), seen(uEcho, world)))), 1.0);
}
`;

export const CAVE_FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uField;
uniform sampler2D uMemory;
uniform sampler2D uRockColor;
uniform sampler2D uFloorColor;
uniform sampler2D uRockDetail;
uniform sampler2D uFloorDetail;
uniform vec2 uWorldSize;
uniform vec2 uCamera;
uniform vec2 uViewSize;
uniform vec4 uLights[16];
uniform vec4 uLightColors[16];
uniform int uLightCount;
uniform int uShadowSteps;
uniform float uDetailLevel;
uniform float uTime;
uniform float uCollapseX;
uniform vec3 uTint;
uniform float uBlindness;
const float PI = 3.14159265359;
const float WALL_HEIGHT = 74.0;
const mat2 TURN = mat2(0.7986, 0.6018, -0.6018, 0.7986);
${NOISE}
struct Surface {
  vec3 albedo;
  vec2 bump;
  float height;
};

float fieldAt(vec2 world) {
  return texture(uField, world / uWorldSize).r;
}
float wallProfile(float d) {
  float face = 1.0 - smoothstep(-7.0, 27.0, d);
  float rubble = 1.0 - smoothstep(6.0, 96.0, d);
  return WALL_HEIGHT * (face * 0.86 + rubble * rubble * 0.14);
}
Surface material(sampler2D colorMap, sampler2D detailMap, vec2 world, float choice) {
  // Two differently turned and scaled copies; the taller stone wins, so the tile never visibly repeats.
  // The level of detail is constant on screen, so it is passed in: implicit derivatives break inside branches.
  vec2 uvA = world / 540.0;
  vec2 uvB = TURN * world / 455.0 + 0.37;
  vec3 a = textureLod(detailMap, uvA, uDetailLevel).rgb;
  vec3 b = textureLod(detailMap, uvB, uDetailLevel).rgb;
  float weight = smoothstep(-0.12, 0.12, choice - 0.5 + (b.b - a.b) * 0.35);
  vec2 bumpB = (b.rg * 2.0 - 1.0) * TURN;
  Surface surface;
  surface.albedo = mix(textureLod(colorMap, uvA, uDetailLevel).rgb, textureLod(colorMap, uvB, uDetailLevel).rgb, weight);
  surface.bump = mix(a.rg * 2.0 - 1.0, bumpB, weight);
  surface.height = mix(a.b, b.b, weight);
  return surface;
}
float stoneHeight(vec2 world, float rockMix, float choice) {
  vec2 uv = choice < 0.5 ? world / 540.0 : TURN * world / 455.0 + 0.37;
  return rockMix > 0.5 ? textureLod(uRockDetail, uv, uDetailLevel + 1.0).b : textureLod(uFloorDetail, uv, uDetailLevel + 1.0).b;
}
float caveShadow(vec2 world, vec2 light, float onRock, float jitter) {
  // Light is absorbed by the length of rock it has to cross, which gives soft edges and lit wall tops.
  float inside = 0.0;
  float count = float(uShadowSteps);
  float span = distance(world, light) / count;
  for (int i = 0; i < 20; i += 1) {
    if (i >= uShadowSteps) break;
    float d = fieldAt(mix(world, light, (float(i) + jitter) / count));
    inside += smoothstep(3.0, -13.0, d);
  }
  return exp(-inside * span / mix(23.0, 46.0, onRock));
}
float stoneShadow(vec2 world, vec3 toLight, float rockMix, float choice, float height) {
  vec2 direction = normalize(toLight.xy + 0.001);
  float rise = toLight.z / (length(toLight.xy) + 1.0) * 0.045;
  float shade = 0.0;
  for (int i = 1; i <= 4; i += 1) {
    float reach = float(i * i) * 0.9 + 1.2;
    shade = max(shade, stoneHeight(world + direction * reach, rockMix, choice) - height - rise * reach);
  }
  return 1.0 - smoothstep(0.015, 0.20, shade) * 0.78;
}
float specularGGX(vec3 n, vec3 v, vec3 l, float roughness) {
  vec3 h = normalize(l + v);
  float a2 = pow(roughness, 4.0);
  float nh = max(dot(n, h), 0.0);
  float denominator = nh * nh * (a2 - 1.0) + 1.0;
  float k = roughness * roughness * 0.5;
  float nl = max(dot(n, l), 0.0);
  float nv = max(dot(n, v), 0.05);
  float visibility = 0.25 / ((nl * (1.0 - k) + k) * (nv * (1.0 - k) + k));
  float fresnel = 0.035 + 0.965 * pow(1.0 - max(dot(h, v), 0.0), 5.0);
  return min(a2 / (PI * denominator * denominator) * visibility * fresnel, 6.0) * nl;
}
void main() {
  vec2 screen = vec2(vUv.x, 1.0 - vUv.y);
  vec2 world = uCamera + screen * uViewSize;
  vec4 field = texture(uField, world / uWorldSize);
  float d = field.r;
  if (d < -190.0) {
    fragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  float choice = smoothstep(0.36, 0.64, noise2(world / 210.0));
  float edge = noise2(world / 11.0) * 10.0 - 5.0;
  float rockMix = 1.0 - smoothstep(12.0, 34.0, d + edge);
  Surface surface;
  if (rockMix <= 0.0) surface = material(uFloorColor, uFloorDetail, world, choice);
  else if (rockMix >= 1.0) surface = material(uRockColor, uRockDetail, world, choice);
  else {
    Surface ground = material(uFloorColor, uFloorDetail, world, choice);
    Surface wall = material(uRockColor, uRockDetail, world, choice);
    float blend = smoothstep(0.35, 0.65, rockMix + (wall.height - ground.height) * 0.4);
    surface.albedo = mix(ground.albedo, wall.albedo, blend);
    surface.bump = mix(ground.bump, wall.bump, blend);
    surface.height = mix(ground.height, wall.height, blend);
  }
  surface.albedo = pow(surface.albedo, vec3(1.12)) * 1.25;
  // Worn, pale lip; dark weathered rock above it.
  surface.albedo *= mix(1.0, 0.34, smoothstep(4.0, -34.0, d)) * (1.0 + 0.75 * exp(-pow((d - 3.0) / 8.0, 2.0)));

  float onRock = 1.0 - smoothstep(-8.0, 8.0, d);
  float ground = wallProfile(d);
  float steep = (wallProfile(d - 2.0) - wallProfile(d + 2.0)) * 0.25;
  vec2 macro = field.gb * min(steep, 2.2);
  float hill = noise2(world / 130.0 + 5.0) - noise2((world + vec2(6.0, 0.0)) / 130.0 + 5.0);
  float hillY = noise2(world / 130.0 + 5.0) - noise2((world + vec2(0.0, 6.0)) / 130.0 + 5.0);
  macro += vec2(hill, hillY) * 2.4;

  // Still water lies in the lowest parts of the floor.
  float basin = noise2(world / 118.0 + 40.0) * 0.72 + noise2(world / 37.0) * 0.28;
  float water = smoothstep(0.665, 0.735, basin + (0.42 - surface.height) * 0.55) * smoothstep(24.0, 52.0, d);
  float damp = clamp(smoothstep(0.42, 0.66, basin) * 0.8 + (0.5 - surface.height) * 0.6 + noise2(world / 60.0 + 9.0) * 0.3, 0.0, 1.0);
  vec2 ripple = vec2(noise2(world / 13.0 + uTime * 0.35), noise2(world / 13.0 - uTime * 0.31 + 50.0)) - 0.5;
  vec2 bump = mix(surface.bump * 1.15, ripple * 0.10 + surface.bump * 0.05, water);
  vec3 normal = normalize(vec3(macro * (1.0 - water) + bump, 1.0));
  float roughness = mix(mix(0.86, 0.40, damp), 0.13, water);
  surface.albedo *= mix(mix(1.0, 0.68, damp), 0.38, water) * uTint;

  float cavity = mix(smoothstep(0.02, 0.55, surface.height) * 0.62 + 0.38, 1.0, water);
  float foot = 1.0 - 0.52 * exp(-pow((d - 32.0) / 17.0, 2.0));
  float occlusion = mix(0.30, 1.0, field.a) * cavity * foot;
  vec3 view = normalize(vec3((0.5 - screen) * vec2(0.55, 0.5) + vec2(0.0, 0.42), 1.0));
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * mod(floor(uTime * 60.0), 64.0), vec2(0.06711056, 0.00583715))));

  vec3 color = vec3(0.0);
  vec3 air = vec3(0.0);
  for (int i = 0; i < 16; i += 1) {
    if (i >= uLightCount) break;
    vec4 light = uLights[i];
    vec3 toLight = vec3(light.xy - world, light.z - ground);
    float flatDistance = length(toLight.xy);
    if (flatDistance > light.w) continue;
    float window = 1.0 - pow(flatDistance / light.w, 4.0);
    float core = light.w * 0.24;
    float strength = uLightColors[i].a * window * window / (1.0 + dot(toLight.xy, toLight.xy) / (core * core));
    float shadow = 1.0;
    if (i < 3 && strength > 0.004) shadow = caveShadow(world, light.xy, onRock, jitter);
    else shadow = mix(1.0, 0.5, onRock);
    vec3 radiance = uLightColors[i].rgb * strength * shadow;
    air += radiance * (i < 3 ? 1.0 : 0.6);
    vec3 direction = normalize(toLight);
    float facing = max(dot(normal, direction), 0.0);
    // A little wrap stands in for light bouncing off nearby stone.
    float wrapped = facing * 0.86 + max(dot(normal, direction) * 0.5 + 0.5, 0.0) * 0.14;
    float relief = i == 0 && water < 0.5 ? stoneShadow(world, toLight, rockMix, choice, surface.height) : 1.0;
    color += radiance * (surface.albedo * wrapped * relief * occlusion + specularGGX(normal, view, direction, roughness) * relief * mix(0.55, 1.0, cavity));
  }

  // Water mirrors the lit air above it.
  color += water * air * (0.012 + 0.030 * noise2(world / vec2(90.0, 34.0) + ripple * 0.5 + uTime * 0.06));

  float memory = texture(uMemory, world / uWorldSize).r;
  float skylight = 0.35 + 0.65 * max(dot(normal, normalize(vec3(-0.45, -0.62, 0.62))), 0.0);
  float sight = 1.0 - uBlindness;
  color += surface.albedo * vec3(0.110, 0.140, 0.190) * skylight * occlusion * memory * sight;
  // Faint cold light everywhere, so the way ahead can be read before the beam reaches it.
  float rim = exp(-abs(d - 4.0) / 9.0);
  color += surface.albedo * vec3(0.066, 0.092, 0.132) * (skylight * occlusion + rim * 0.9) * (1.0 - memory * 0.7) * sight;
  color *= 1.0 - smoothstep(18.0, 150.0, -d);

  vec2 drift = vec2(uTime * 7.0, -uTime * 3.0);
  float haze = noise2((world + drift) / 170.0) * 0.6 + noise2((world - drift * 1.7) / 64.0) * 0.4;
  color += air * (0.010 + 0.030 * haze * haze);
  vec2 moteSpace = (world + drift * 1.6) / 38.0;
  vec2 moteCell = floor(moteSpace);
  vec2 mote = fract(moteSpace) - 0.5 - 0.36 * vec2(sin(uTime * 0.5 + hash21(moteCell) * 40.0), cos(uTime * 0.4 + hash21(moteCell + 9.0) * 40.0));
  float speck = smoothstep(0.036, 0.0, length(mote)) * step(0.76, hash21(moteCell + 3.0));
  color += air * speck * 0.30 * smoothstep(-10.0, 20.0, d);

  float collapse = 1.0 - smoothstep(uCollapseX - 90.0, uCollapseX + 60.0, world.x + noise2(world / 40.0 + uTime) * 60.0 - 30.0);
  color *= 1.0 - collapse * 0.985;
  color += vec3(0.42, 0.045, 0.012) * exp(-abs(world.x - uCollapseX) / 20.0) * (0.35 + haze) * smoothstep(-20.0, 10.0, d) * step(0.0, uCollapseX);
  fragColor = vec4(max(color, vec3(0.0)), 1.0);
}
`;

export const BEAM_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPosition;
layout(location = 1) in vec2 aData;
layout(location = 2) in vec4 aColor;
uniform vec2 uCamera;
uniform vec2 uViewSize;
out vec2 vData;
out vec4 vColor;
out vec2 vWorld;
void main() {
  vec2 view = (aPosition - uCamera) / uViewSize;
  gl_Position = vec4(view.x * 2.0 - 1.0, 1.0 - view.y * 2.0, 0.0, 1.0);
  vData = aData;
  vColor = aColor;
  vWorld = aPosition;
}
`;

export const BEAM_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vData;
in vec4 vColor;
in vec2 vWorld;
out vec4 fragColor;
uniform float uTime;
${NOISE}
void main() {
  float along = clamp(vData.y, 0.0, 1.0);
  float flutter = (noise2(vWorld / 23.0 + uTime * 2.6) - 0.5) * mix(0.55, 0.10, along);
  float edge = abs(vData.x + flutter);
  float filament = exp(-edge * edge * 90.0);
  float body = exp(-edge * edge * 13.0);
  float halo = exp(-edge * edge * 3.6) * (1.0 - smoothstep(0.7, 1.0, abs(vData.x)));
  float ember = 0.72 + 0.56 * noise2(vWorld / 9.0 - uTime * 3.4);
  float fade = smoothstep(0.0, 0.75, along) * (0.45 + 0.55 * along) * vColor.a;
  float cover = clamp(body * 0.75 * fade, 0.0, 0.85);
  vec3 hot = vec3(1.0, vColor.g * 1.85, vColor.b * 5.5);
  vec3 emission = hot * filament * 5.5 + vColor.rgb * body * 4.2 * ember + vec3(vColor.r, vColor.gb * 0.5) * halo * 0.8 * ember;
  fragColor = vec4(emission * fade, cover);
}
`;

export const SPRITE_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec2 aCenter;
layout(location = 2) in vec2 aSize;
layout(location = 3) in vec4 aColor;
layout(location = 4) in vec4 aParams;
uniform vec2 uCamera;
uniform vec2 uViewSize;
out vec2 vLocal;
out vec4 vColor;
flat out int vShape;
flat out float vSeed;
void main() {
  float angle = aParams.y;
  mat2 rotation = mat2(cos(angle), sin(angle), -sin(angle), cos(angle));
  vec2 world = aCenter + rotation * (aCorner * aSize);
  vec2 view = (world - uCamera) / uViewSize;
  gl_Position = vec4(view.x * 2.0 - 1.0, 1.0 - view.y * 2.0, 0.0, 1.0);
  vLocal = aCorner;
  vColor = aColor;
  vShape = int(aParams.x + 0.5);
  vSeed = aParams.z;
}
`;

// Output is premultiplied: alpha 0 adds light, alpha 1 covers what is behind.
export const SPRITE_FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
in vec2 vLocal;
in vec4 vColor;
flat in int vShape;
flat in float vSeed;
out vec4 fragColor;
uniform float uTime;
${NOISE}
vec4 crystals(vec2 p) {
  vec4 result = vec4(0.0);
  float shadow = 1.0 - smoothstep(0.2, 0.62, length((p - vec2(0.05, 0.60)) * vec2(0.85, 2.1)));
  result = vec4(0.0, 0.0, 0.0, shadow * 0.72);
  int count = 4 + int(hash21(vec2(vSeed, 1.0)) * 3.0);
  for (int i = 0; i < 6; i += 1) {
    if (i >= count) break;
    float n = float(i);
    float pick = hash21(vec2(vSeed * 7.1, n + 2.0));
    float lean = ((n + 0.5) / float(count) - 0.5) * 2.0 * (i % 2 == 0 ? 1.0 : -0.72) + (pick - 0.5) * 0.4;
    float size = mix(0.62, 1.42, hash21(vec2(vSeed * 3.7, n + 11.0))) * (1.0 - abs(lean) * 0.32);
    float width = size * mix(0.105, 0.165, pick);
    vec2 base = vec2(lean * 0.24, 0.60 - abs(lean) * 0.05);
    vec2 axis = normalize(vec2(lean * 0.92, -1.0));
    vec2 q = p - base;
    float v = dot(q, axis) / size;
    float u = dot(q, vec2(-axis.y, axis.x)) / width;
    float shoulder = 0.70 + 0.10 * (pick - 0.5);
    float profile = v < shoulder ? mix(0.80, 1.0, v / shoulder) : 1.0 - (v - shoulder) / (1.0 - shoulder);
    float inside = smoothstep(0.0, 0.09, profile - abs(u)) * step(0.0, v) * step(v, 1.0);
    if (inside <= 0.0) continue;
    float ridge = (pick - 0.5) * 0.7;
    float side = smoothstep(-0.05, 0.05, u - ridge * profile);
    float tip = smoothstep(-0.015, 0.015, v - shoulder - (u - ridge) * 0.07);
    float facet = mix(mix(0.92, 0.34, side), mix(1.35, 0.62, side), tip);
    float seam = exp(-abs(u - ridge * profile) * 16.0) * 0.55 + exp(-abs(v - shoulder - (u - ridge) * 0.07) * 60.0) * 0.4;
    float rim = smoothstep(0.24, 0.02, profile - abs(u)) * 0.38;
    float depth = mix(0.42, 1.12, smoothstep(0.0, 0.9, v));
    float vein = 0.86 + 0.28 * noise2(vec2(u * 2.0 + n * 9.0, v * 7.0 + vSeed));
    vec3 tint = mix(vColor.rgb, vec3(0.80, 0.95, 1.0), 0.18 + 0.5 * tip * (1.0 - side));
    vec3 lit = tint * (facet * depth * vein * 1.15 + seam + rim) * vColor.a;
    result = mix(result, vec4(lit, 1.0), inside);
  }
  return result;
}
void main() {
  vec2 p = vLocal;
  float radius = length(p);
  float cut = 1.0 - smoothstep(0.72, 1.0, radius);
  if (vShape == 1) {
    fragColor = crystals(p);
  } else if (vShape == 2) {
    // Daylight falling through a break in the roof: a bright ragged gap, slow shafts and drifting dust.
    float angle = atan(p.y, p.x);
    float ragged = 0.23 + (noise2(vec2(cos(angle), sin(angle)) * 2.4 + vSeed) - 0.5) * 0.19;
    float gap = 1.0 - smoothstep(ragged - 0.05, ragged + 0.035, radius);
    float shafts = pow(noise2(vec2(cos(angle), sin(angle)) * 5.0 + vec2(uTime * 0.11, vSeed)), 2.0);
    float glow = exp(-radius * 3.1) * cut;
    float cloud = 0.80 + 0.35 * noise2(p * 7.0 + uTime * 0.16);
    vec3 sky = mix(vec3(0.62, 0.86, 1.0), vec3(1.0, 0.98, 0.92), smoothstep(ragged, 0.0, radius)) * cloud;
    fragColor = vec4((sky * gap * 2.2 + vColor.rgb * glow * (0.30 + shafts * 1.7)) * vColor.a, gap * 0.9);
  } else if (vShape == 3) {
    // A thing that eats light: smoke with a hard, dark heart.
    float angle = atan(p.y, p.x);
    float tendrils = noise2(vec2(cos(angle), sin(angle)) * 2.6 + vec2(uTime * 0.8, -uTime * 0.6)) * 0.42;
    float body = 1.0 - smoothstep(0.30 + tendrils * 0.7, 0.58 + tendrils, radius);
    fragColor = vec4(vec3(0.05, 0.004, 0.002) * body * (1.0 - body) * 4.0 * vColor.a, body * vColor.a);
  } else if (vShape == 4) {
    vec2 left = (p - vec2(-0.40, 0.0)) * vec2(3.4, 1.9);
    vec2 right = (p - vec2(0.40, 0.0)) * vec2(3.4, 1.9);
    float eye = max(1.0 - smoothstep(0.55, 0.95, length(left)), 1.0 - smoothstep(0.55, 0.95, length(right)));
    float slit = min(abs(left.x), abs(right.x));
    float glint = exp(-min(length(left - vec2(-0.2, -0.35)), length(right - vec2(-0.2, -0.35))) * 9.0);
    fragColor = vec4((vColor.rgb * eye * smoothstep(0.02, 0.34, slit) * 1.7 + vec3(1.0, 0.9, 0.8) * glint * eye * 2.4) * vColor.a, eye * vColor.a);
  } else if (vShape == 6) {
    // A boulder on its way down: the shadow closes in and darkens, then the stone fills it.
    float ready = vColor.a;
    float wide = mix(1.25, 0.78, ready);
    float shadow = (1.0 - smoothstep(wide * 0.55, wide, radius)) * mix(0.25, 0.88, ready);
    float rim = exp(-pow((radius - 0.80) * 13.0, 2.0)) * (0.35 + 0.65 * step(0.5, fract(ready * 5.0)));
    float drop = smoothstep(0.82, 1.0, ready);
    vec2 q = p / max(drop * 0.75, 0.02);
    float shape = 0.78 + 0.32 * noise2(vec2(atan(q.y, q.x) * 1.6 + vSeed, vSeed)) ;
    float stone = drop * (1.0 - smoothstep(shape - 0.08, shape, length(q)));
    float grain = 0.55 + 0.6 * noise2(q * 5.0 + vSeed) + 0.5 * dot(normalize(vec3(-q, 0.8)), vec3(0.4, 0.6, 0.6));
    vec3 warning = vec3(1.0, 0.24, 0.05) * rim * ready * 1.1;
    fragColor = vec4(mix(warning, vColor.rgb * grain, stone), max(shadow, stone));
  } else if (vShape == 7) {
    float ring = exp(-pow((radius - 0.78) * 11.0, 2.0)) * (0.7 + 0.3 * sin(atan(p.y, p.x) * 5.0 + uTime * 3.0));
    fragColor = vec4(vColor.rgb * ring * vColor.a * 1.6, 0.0);
  } else if (vShape == 8) {
    // A gate or blade: solid when it hurts, a broken line while it charges up (alpha below 1).
    float ends = 1.0 - smoothstep(0.93, 1.0, abs(p.x));
    float crackle = (noise2(vec2(p.x * 9.0 + vSeed, uTime * 9.0)) - 0.5) * 0.5;
    float core = exp(-pow((p.y + crackle) * 5.0, 2.0));
    float halo = exp(-p.y * p.y * 5.0) * (1.0 - smoothstep(0.7, 1.0, abs(p.y)));
    float solid = step(0.995, vColor.a);
    float broken = mix(step(0.55, fract(p.x * 7.0 - uTime * 1.5)), 1.0, solid);
    vec3 heat = vColor.rgb * halo * 1.3 + mix(vColor.rgb, vec3(1.0, 0.95, 0.9), 0.6) * core * 3.2;
    fragColor = vec4(heat * ends * broken * mix(vColor.a * 0.5, 1.0, solid), 0.0);
  } else if (vShape == 9) {
    // A mine: a dark spiked shell with a slow heartbeat, white hot once it is lit.
    float angle = atan(p.y, p.x);
    float spikes = 0.50 + 0.20 * pow(abs(cos(angle * 4.0)), 7.0);
    float shell = 1.0 - smoothstep(spikes - 0.05, spikes, radius);
    float edge = shell * smoothstep(spikes - 0.24, spikes - 0.04, radius);
    float beat = vColor.a > 1.5 ? 5.0 : 0.6 + 0.9 * pow(0.5 + 0.5 * sin(uTime * 5.0 + vSeed), 6.0);
    float eye = exp(-radius * radius * 30.0);
    vec3 metal = vec3(0.10, 0.085, 0.08) * (0.7 + 0.8 * max(0.0, dot(p, vec2(-0.7, -0.7)))) + vec3(0.30, 0.20, 0.14) * edge;
    fragColor = vec4(metal * shell + vColor.rgb * (eye * 2.6 + exp(-radius * 4.0) * 0.35) * beat, shell);
  } else if (vShape == 5) {
    float spark = exp(-p.y * p.y * 9.0) * exp(-p.x * p.x * 3.0) * cut;
    fragColor = vec4((vColor.rgb * spark * 1.6 + vec3(1.0, 0.92, 0.75) * pow(spark, 4.0) * 1.5) * vColor.a, 0.0);
  } else {
    fragColor = vec4(vColor.rgb * (exp(-radius * radius * 7.0) + exp(-radius * radius * 60.0) * 1.8) * cut * vColor.a, 0.0);
  }
}
`;

export const DOWNSAMPLE_FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uSource;
uniform vec2 uTexel;
void main() {
  vec3 color = texture(uSource, vUv).rgb * 4.0;
  for (int i = 0; i < 4; i += 1) {
    vec2 direction = vec2(float(i % 2) * 2.0 - 1.0, float(i / 2) * 2.0 - 1.0);
    color += texture(uSource, vUv + direction * uTexel).rgb * 3.0;
  }
  // Clamped so a single hot pixel cannot flicker across the whole glow.
  fragColor = vec4(min(color / 16.0, vec3(12.0)), 1.0);
}
`;

export const UPSAMPLE_FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uSource;
uniform vec2 uTexel;
void main() {
  vec3 color = texture(uSource, vUv).rgb * 4.0;
  color += (texture(uSource, vUv + vec2(uTexel.x, 0.0)).rgb + texture(uSource, vUv - vec2(uTexel.x, 0.0)).rgb
          + texture(uSource, vUv + vec2(0.0, uTexel.y)).rgb + texture(uSource, vUv - vec2(0.0, uTexel.y)).rgb) * 2.0;
  color += texture(uSource, vUv + uTexel).rgb + texture(uSource, vUv - uTexel).rgb
         + texture(uSource, vUv + vec2(uTexel.x, -uTexel.y)).rgb + texture(uSource, vUv - vec2(uTexel.x, -uTexel.y)).rgb;
  fragColor = vec4(color / 16.0, 1.0);
}
`;

export const FINISH_FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uTime;
uniform float uExposure;
uniform float uBloomStrength;
uniform float uFlash;
${NOISE}
vec3 filmic(vec3 color) {
  return clamp((color * (2.51 * color + 0.03)) / (color * (2.43 * color + 0.59) + 0.14), 0.0, 1.0);
}
void main() {
  vec3 hdr = texture(uScene, vUv).rgb + texture(uBloom, vUv).rgb * uBloomStrength;
  // A flash brightens the stone it falls on instead of covering the picture.
  hdr *= 1.0 + vec3(2.4, 1.9, 1.3) * uFlash;
  hdr += vec3(1.0, 0.58, 0.24) * uFlash * 0.012;
  vec2 centered = vUv * 2.0 - 1.0;
  hdr *= 1.0 - dot(centered, centered) * 0.16;
  vec3 color = pow(filmic(hdr * uExposure), vec3(1.0 / 2.2));
  float grain = hash21(gl_FragCoord.xy + floor(uTime * 24.0) * 17.0) - 0.5;
  fragColor = vec4(color + grain * mix(0.022, 0.008, dot(color, vec3(0.333))), 1.0);
}
`;
