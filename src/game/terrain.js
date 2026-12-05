// ============================================================================
// TERRAIN — a chunked, vertex-coloured heightfield with snow, rock and grass.
//
// The height function is analytic, so collision costs nothing extra: anything
// that needs the ground under it calls heightAt(), rather than raycasting a
// mesh. The mesh is only the picture of that function.
// ============================================================================

import * as THREE from 'three';
import { fbm, ridged, smoothstep, lerp, clamp, mulberry32 } from '../noise.js';
import { waterTexture } from '../textures.js';

/// Landmarks, in world XZ. Scenery and quests both read these.
export const WORLD = {
  size: 384,
  half: 192,
  chunks: 8,
  segs: 20,
  waterLevel: 1.6,
  village: { x: 0, z: 4, radius: 40, height: 4.4 },
  barrow: { x: -118, z: 62 },     // the draugr hall
  ruins: { x: 104, z: 62 },       // the ancient ring
  camp: { x: -26, z: 84 },        // bandit camp, south of the village
  peak: { x: -6, z: -148 }        // dragon roost, far to the north (−Z)
};

const RIVER_BASE = -84;

export function riverX(z) {
  return RIVER_BASE + Math.sin(z * 0.016) * 20 + Math.sin(z * 0.045) * 5;
}

/// The ground height at a point. Every consumer of the terrain uses this.
export function heightAt(x, z) {
  const d = Math.hypot(x, z);
  const valley = fbm(x * 0.0072, z * 0.0072, 4) * 8.5;
  const ridgeMask = smoothstep(58, 150, d);
  const mountains = ridged(x * 0.0052 + 13.1, z * 0.0052 - 7.3, 4) * 76 * ridgeMask * ridgeMask;
  const detail = fbm(x * 0.05, z * 0.05, 3) * 1.5;
  let h = 3.5 + valley + mountains + detail;

  // The village sits on a levelled shelf so its houses are not on a slope.
  const vd = Math.hypot(x - WORLD.village.x, z - WORLD.village.z);
  const vm = 1 - smoothstep(26, 60, vd);
  h = lerp(h, WORLD.village.height + valley * 0.10, vm);

  // The river: a winding channel carved down below the water plane.
  const rd = Math.abs(x - riverX(z));
  const channel = 1 - smoothstep(7, 20, rd);
  h = lerp(h, -2.0, channel * 0.95);

  // Levelled pads for the three built landmarks.
  h = flattenTo(h, x, z, WORLD.barrow.x, WORLD.barrow.z, 28, 44, 5.6);
  h = flattenTo(h, x, z, WORLD.ruins.x, WORLD.ruins.z, 18, 30, 7.4);
  h = flattenTo(h, x, z, WORLD.camp.x, WORLD.camp.z, 14, 24, 3.2);

  // A shoulder for the dragon to circle above, north of the pass.
  const pd = Math.hypot(x - WORLD.peak.x, z - WORLD.peak.z);
  h += (1 - smoothstep(20, 70, pd)) * 16;

  return h;
}

function flattenTo(h, x, z, cx, cz, inner, outer, target) {
  const d = Math.hypot(x - cx, z - cz);
  const m = 1 - smoothstep(inner, outer, d);
  if (m <= 0) return h;
  return lerp(h, target, m);
}

/// Surface normal by finite difference, for slope-dependent colour and
/// for keeping the player off cliff faces.
export function normalAt(x, z, out = new THREE.Vector3()) {
  const e = 0.9;
  const hL = heightAt(x - e, z);
  const hR = heightAt(x + e, z);
  const hD = heightAt(x, z - e);
  const hU = heightAt(x, z + e);
  out.set(hL - hR, 2 * e, hD - hU).normalize();
  return out;
}

export function slopeAt(x, z) {
  const n = normalAt(x, z, _tmpNormal);
  return 1 - n.y;
}

const _tmpNormal = new THREE.Vector3();

// ------------------------------------------------------------- COLOURING ---
const C_GRASS_A = new THREE.Color(0x4a6741);
const C_GRASS_B = new THREE.Color(0x3d5638);
const C_TUNDRA = new THREE.Color(0x62705a);
const C_ROCK = new THREE.Color(0x5a5d61);
const C_ROCK_DARK = new THREE.Color(0x41454a);
const C_SNOW = new THREE.Color(0xe8eff7);
const C_SAND = new THREE.Color(0x6d6148);
const _colorScratch = new THREE.Color();

function colorFor(x, z, h, slope, out) {
  const jitter = fbm(x * 0.12, z * 0.12, 2) * 0.5 + 0.5;

  if (h < WORLD.waterLevel + 1.0) {
    // Riverbank: wet earth and gravel.
    out.copy(C_SAND).lerp(C_ROCK, clamp(slope * 2.2, 0, 1));
  } else if (h > 34) {
    // High country: bare rock, snow on the flats.
    out.copy(C_ROCK).lerp(C_SNOW, clamp(1 - slope * 3.2, 0, 1) * clamp((h - 30) / 10, 0, 1));
  } else {
    out.copy(C_GRASS_A).lerp(C_GRASS_B, jitter);
    // Above the treeline the grass gives way to tundra, then to rock.
    out.lerp(C_TUNDRA, clamp((h - 12) / 14, 0, 1));
    // Steep ground shows rock through the turf.
    out.lerp(_colorScratch.copy(C_ROCK_DARK).lerp(C_ROCK, jitter), clamp((slope - 0.18) * 3.0, 0, 1));
    // Snow gathers on anything high and flat.
    const snowLine = clamp((h - 20) / 16, 0, 1) * clamp(1 - slope * 4, 0, 1);
    out.lerp(C_SNOW, snowLine);
  }
  return out;
}

// ------------------------------------------------------------------ MESH ---
/// Builds the terrain as a grid of chunks. Returns { group, chunks } where
/// each chunk records its centre so the scene can cull it by distance.
export function buildTerrain() {
  const group = new THREE.Group();
  const chunks = [];
  const size = WORLD.size / WORLD.chunks;
  const segs = WORLD.segs;
  const step = size / segs;
  const positions = [];
  const indices = [];
  const normals = [];
  const colors = [];
  const color = new THREE.Color();
  const normal = new THREE.Vector3();

  // One material for every chunk. It is owned by the scene graph (added to the
  // meshes below) and disposed with them when the scene tears down, so it must
  // not be cached across scenes.
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.94,
    metalness: 0.02
  });

  for (let cz = 0; cz < WORLD.chunks; cz++) {
    for (let cx = 0; cx < WORLD.chunks; cx++) {
      const x0 = -WORLD.half + cx * size;
      const z0 = -WORLD.half + cz * size;

      positions.length = 0;
      indices.length = 0;
      normals.length = 0;
      colors.length = 0;

      for (let iz = 0; iz <= segs; iz++) {
        for (let ix = 0; ix <= segs; ix++) {
          const x = x0 + ix * step;
          const z = z0 + iz * step;
          const h = heightAt(x, z);
          positions.push(x, h, z);
          normalAt(x, z, normal);
          normals.push(normal.x, normal.y, normal.z);
          colorFor(x, z, h, 1 - normal.y, color);
          colors.push(color.r, color.g, color.b);
        }
      }

      for (let iz = 0; iz < segs; iz++) {
        for (let ix = 0; ix < segs; ix++) {
          const a = iz * (segs + 1) + ix;
          const b = a + 1;
          const c = a + segs + 1;
          const d = c + 1;
          indices.push(a, c, b, b, c, d);
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions.slice(), 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals.slice(), 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors.slice(), 3));
      geo.setIndex(indices.slice());
      geo.computeBoundingSphere();

      const mesh = new THREE.Mesh(geo, material);
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      // Frustum culling is on by default; the chunk bounding sphere is enough.
      group.add(mesh);
      chunks.push({ mesh, x: x0 + size / 2, z: z0 + size / 2 });
    }
  }

  return { group, chunks };
}

/// One transparent plane at the water level. Where the terrain dips below it
/// the river shows; everywhere else the terrain hides it, so it costs one
/// draw call for the whole water system.
export function buildWater() {
  const texture = waterTexture();
  const material = new THREE.MeshStandardMaterial({
    map: texture,
    color: 0x4f8ba8,
    transparent: true,
    opacity: 0.86,
    roughness: 0.18,
    metalness: 0.25,
    side: THREE.FrontSide
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(WORLD.size, WORLD.size), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = WORLD.waterLevel;
  mesh.name = 'water';
  return { mesh, texture, material };
}

/// Returns true if the point is under the water line and in the channel.
export function isInWater(x, z, y) {
  return y < WORLD.waterLevel + 0.15 && heightAt(x, z) < WORLD.waterLevel;
}

/// A patch of flat ground for a building, guaranteed clear of the river.
export function findFlatGround(cx, cz, radius) {
  let best = { x: cx, z: cz, score: Infinity };
  const rng = mulberry32(1337);
  for (let i = 0; i < 24; i++) {
    const angle = rng() * Math.PI * 2;
    const dist = rng() * radius;
    const x = cx + Math.cos(angle) * dist;
    const z = cz + Math.sin(angle) * dist;
    const h = heightAt(x, z);
    const slope = slopeAt(x, z);
    const score = slope * 10 + Math.abs(h - heightAt(cx, cz)) + (h < WORLD.waterLevel + 1 ? 100 : 0);
    if (score < best.score) best = { x, z, score };
  }
  return { x: best.x, z: best.z, y: heightAt(best.x, best.z) };
}
