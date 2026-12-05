// ============================================================================
// NOISE — deterministic hash noise used to shape the world.
//
// Value noise rather than Perlin: it needs no permutation table to be seeded,
// it is three lines instead of thirty, and once it is summed into fBm the
// difference is invisible at the scale a landscape is seen from.
// ============================================================================

/// Deterministic 2D hash in 0..1. Same input, same output, on every device.
export function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/// Smootherstep: zero first *and* second derivative at the ends, which is what
/// keeps a summed noise field free of visible ridge lines.
export function fade(t) {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function smoothstep(edge0, edge1, x) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/// Bilinear value noise in -1..1.
export function valueNoise(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = fade(x - xi);
  const yf = fade(y - yi);

  const a = hash2(xi, yi);
  const b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1);
  const d = hash2(xi + 1, yi + 1);

  const top = lerp(a, b, xf);
  const bottom = lerp(c, d, xf);
  return lerp(top, bottom, yf) * 2 - 1;
}

/// Fractal Brownian motion: octaves of noise at rising frequency, falling
/// amplitude. The standard recipe for terrain that looks geological.
export function fbm(x, y, octaves = 4, lacunarity = 2.0, gain = 0.5) {
  let amplitude = 1;
  let frequency = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(x * frequency, y * frequency) * amplitude;
    norm += amplitude;
    amplitude *= gain;
    frequency *= lacunarity;
  }
  return sum / norm;
}

/// Ridged noise: 1 - |noise|, squared. Produces mountain crests rather than the
/// soft rolling hills plain fBm gives.
export function ridged(x, y, octaves = 4) {
  let amplitude = 1;
  let frequency = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(valueNoise(x * frequency, y * frequency));
    sum += n * n * amplitude;
    norm += amplitude;
    amplitude *= 0.5;
    frequency *= 2.0;
  }
  return sum / norm;
}

/// Small seeded PRNG, so a world layout can be reproduced exactly.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
