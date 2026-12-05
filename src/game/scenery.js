// ============================================================================
// SCENERY — everything planted on the terrain: forest, rocks, the village, the
// barrow, the ruins, the bandit camp, and the containers you loot.
//
// Trees and boulders are InstancedMesh: one draw call for two thousand pines.
// Buildings are small merged groups, because there are only a few dozen.
// ============================================================================

import * as THREE from 'three';
import { heightAt, slopeAt, WORLD, riverX } from './terrain.js';
import { addBox, addCircle } from './collision.js';
import { woodTexture, stoneTexture, caveRockTexture, thatchTexture, furTexture, clothTexture } from '../textures.js';
import { mulberry32, smoothstep, clamp } from '../noise.js';

// ---------------------------------------------------------------- SHARED ---
// Rebuilt for every scene: these geometries belong to the scene graph and are
// disposed with it, so a cached copy from a previous run would be dead.
const shared = {
  pineTrunk: null,
  pineNeedles: [],
  rock: null,
  snowCap: null
};

/// Empties the cache so a restarted scene builds fresh geometry.
export function resetSceneryCache() {
  shared.pineTrunk = null;
  shared.pineNeedles = [];
}

function pineGeometries() {
  if (shared.pineTrunk) return shared;
  shared.pineTrunk = new THREE.CylinderGeometry(0.22, 0.36, 3.6, 6);
  shared.pineTrunk.translate(0, 1.8, 0);
  // Three stacked cones, narrowing, for a stylised spruce silhouette.
  const tiers = [
    { r: 2.0, h: 4.4, y: 1.6 },
    { r: 1.5, h: 3.8, y: 3.6 },
    { r: 0.95, h: 3.0, y: 5.4 }
  ];
  shared.pineNeedles = tiers.map(({ r, h, y }) => {
    const geometry = new THREE.ConeGeometry(r, h, 7);
    geometry.translate(0, y + h / 2 - 1.0, 0);
    return geometry;
  });
  return shared;
}

/// The ground under a point, as a position the builders can place things on.
function groundAt(x, z) {
  return { x, z, y: heightAt(x, z) };
}

// ---------------------------------------------------------------- TREES ----
export function buildForest(root, count = 1400, seed = 7) {
  pineGeometries();
  const rng = mulberry32(seed);

  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x3d2d20 });
  // White: each instance carries its own colour, which multiplies this one.
  const needleMat = new THREE.MeshLambertMaterial({ color: 0xffffff });

  const matrices = [];
  const colors = [];
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const position = new THREE.Vector3();
  const scaleVec = new THREE.Vector3();
  const color = new THREE.Color();

  let attempts = 0;
  while (matrices.length < count && attempts < count * 22) {
    attempts++;
    const x = (rng() - 0.5) * (WORLD.size - 16);
    const z = (rng() - 0.5) * (WORLD.size - 16);
    const h = heightAt(x, z);

    // No trees in the river, on cliff faces, above the treeline, or in the
    // built landmarks.
    if (h < WORLD.waterLevel + 0.8 || h > 30) continue;
    if (h > 20 && rng() > 0.35) continue; // thin out near the treeline
    if (slopeAt(x, z) > 0.34) continue;
    if (Math.abs(x - riverX(z)) < 14) continue;
    if (Math.hypot(x - WORLD.village.x, z - WORLD.village.z) < 32) continue;
    if (Math.hypot(x - WORLD.ruins.x, z - WORLD.ruins.z) < 26) continue;
    if (Math.hypot(x - WORLD.barrow.x, z - WORLD.barrow.z) < 28) continue;
    if (Math.hypot(x - WORLD.camp.x, z - WORLD.camp.z) < 20) continue;
    if (Math.hypot(x - WORLD.peak.x, z - WORLD.peak.z) < 34) continue;

    const s = 0.62 + rng() * 0.85;
    position.set(x, h - 0.25, z);
    quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng() * Math.PI * 2);
    scaleVec.set(s, s * (0.85 + rng() * 0.4), s);
    matrix.compose(position, quaternion, scaleVec);
    matrices.push(matrix.clone());

    // Snow-laden at height, deep green in the valley.
    const snow = clamp((h - 8) / 20, 0, 1) * 0.8;
    color.setHex(0x2d4a37).lerp(new THREE.Color(0xdfe9f2), snow);
    color.offsetHSL(0, 0, (rng() - 0.5) * 0.07);
    colors.push(color.clone());
  }

  const group = new THREE.Group();
  group.name = 'forest';

  // Trunks: one instanced mesh.
  const trunkMesh = new THREE.InstancedMesh(shared.pineTrunk, trunkMat, matrices.length);
  trunkMesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  for (let i = 0; i < matrices.length; i++) trunkMesh.setMatrixAt(i, matrices[i]);
  trunkMesh.instanceMatrix.needsUpdate = true;
  trunkMesh.castShadow = true;
  group.add(trunkMesh);

  // Needles: one instanced mesh per tier, so three draw calls for the whole
  // forest. Each instance carries its own colour in the shared buffer.
  for (const geometry of shared.pineNeedles) {
    const mesh = new THREE.InstancedMesh(geometry, needleMat, matrices.length);
    mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    for (let i = 0; i < matrices.length; i++) {
      mesh.setMatrixAt(i, matrices[i]);
      mesh.setColorAt(i, colors[i]);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = true;
    group.add(mesh);
  }

  root.add(group);
  return group;
}

// ---------------------------------------------------------------- ROCKS ----
export function buildRocks(root, count = 420, seed = 21) {
  const rng = mulberry32(seed);
  const geometry = new THREE.DodecahedronGeometry(1, 0);
  // Rough the geometry up once: a dodecahedron alone reads as a faceted ball.
  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(
      i,
      pos.getX(i) * (0.75 + rng() * 0.5),
      pos.getY(i) * (0.6 + rng() * 0.5),
      pos.getZ(i) * (0.75 + rng() * 0.5)
    );
  }
  geometry.computeVertexNormals();

  const material = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);

  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const position = new THREE.Vector3();
  const scaleVec = new THREE.Vector3();
  const color = new THREE.Color();
  const snow = new THREE.Color(0xdfe9f2);
  const up = new THREE.Vector3(0, 1, 0);

  let placed = 0;
  let attempts = 0;
  while (placed < count && attempts < count * 20) {
    attempts++;
    const x = (rng() - 0.5) * (WORLD.size - 8);
    const z = (rng() - 0.5) * (WORLD.size - 8);
    const h = heightAt(x, z);
    if (h < WORLD.waterLevel - 1.2) continue;
    if (Math.hypot(x - WORLD.village.x, z - WORLD.village.z) < 30) continue;
    if (Math.hypot(x - WORLD.ruins.x, z - WORLD.ruins.z) < 22) continue;
    if (Math.hypot(x - WORLD.barrow.x, z - WORLD.barrow.z) < 24) continue;
    if (Math.hypot(x - WORLD.camp.x, z - WORLD.camp.z) < 16) continue;
    if (Math.abs(x - riverX(z)) < 10) continue;

    const s = 0.5 + rng() * 2.4;
    position.set(x, h + s * 0.25, z);
    quaternion.setFromAxisAngle(up, rng() * Math.PI * 2);
    scaleVec.set(s, s * (0.6 + rng() * 0.5), s);
    matrix.compose(position, quaternion, scaleVec);
    mesh.setMatrixAt(placed, matrix);

    color.setHex(0x7c8188).lerp(snow, clamp((h - 6) / 26, 0, 1) * 0.75);
    mesh.setColorAt(placed, color);
    placed++;
  }
  mesh.count = placed;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'rocks';
  root.add(mesh);
  return mesh;
}

// ---------------------------------------------------------------- GRASS ----
// Tufts of grass across the lowland: two instanced blades per spot, each with
// its own tint, so the ground reads as turf rather than a flat colour.
export function buildGrass(root, count = 2200, seed = 33) {
  const rng = mulberry32(seed);
  const geometry = new THREE.PlaneGeometry(0.9, 0.7);
  geometry.translate(0, 0.35, 0);
  const material = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide
  });

  const mesh = new THREE.InstancedMesh(geometry, material, count * 2);
  mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const position = new THREE.Vector3();
  const scaleVec = new THREE.Vector3();
  const color = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);
  let index = 0;

  for (let i = 0; i < count; i++) {
    const x = (rng() - 0.5) * (WORLD.size - 20);
    const z = (rng() - 0.5) * (WORLD.size - 20);
    const h = heightAt(x, z);
    if (h < WORLD.waterLevel + 0.6 || h > 18) continue;
    if (slopeAt(x, z) > 0.3) continue;
    if (Math.abs(x - riverX(z)) < 9) continue;

    const s = 0.7 + rng() * 0.9;
    for (let k = 0; k < 2 && index < mesh.count; k++) {
      position.set(x, h - 0.05, z);
      quaternion.setFromAxisAngle(up, rng() * Math.PI);
      scaleVec.set(s, s * (0.8 + rng() * 0.5), s);
      matrix.compose(position, quaternion, scaleVec);
      mesh.setMatrixAt(index, matrix);
      color.setHex(0x6f8a52).offsetHSL((rng() - 0.5) * 0.06, 0, (rng() - 0.5) * 0.14);
      mesh.setColorAt(index, color);
      index++;
    }
  }
  mesh.count = index;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  root.add(mesh);
  return mesh;
}

// -------------------------------------------------------------- BUILDING ---
/// A Nordic longhouse: stone footings, timber walls, a steep thatched roof,
/// and a door facing +Z.
export function buildHouse({ x, z, y, yaw = 0, width = 6, depth = 8, height = 3.2, rng }) {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  group.rotation.y = yaw;

  // Solid to anything that walks.
  addBox(x, z, width / 2 + 0.35, depth / 2 + 0.35, yaw);

  const woodMat = new THREE.MeshLambertMaterial({ map: woodTexture() });
  const stoneMat = new THREE.MeshLambertMaterial({ map: stoneTexture() });
  const roofMat = new THREE.MeshLambertMaterial({ map: thatchTexture() });

  // Footing, sunk well below the walls so a slope never shows a gap.
  const base = new THREE.Mesh(new THREE.BoxGeometry(width + 0.5, 1.6, depth + 0.5), stoneMat);
  base.position.y = 0.0;
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);

  // Walls.
  const walls = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), woodMat);
  walls.position.y = 0.7 + height / 2;
  walls.castShadow = true;
  walls.receiveShadow = true;
  group.add(walls);

  // Corner posts, slightly proud of the walls.
  const postGeo = new THREE.BoxGeometry(0.36, height + 0.6, 0.36);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const post = new THREE.Mesh(postGeo, woodMat);
    post.position.set((sx * width) / 2, 0.7 + (height + 0.6) / 2, (sz * depth) / 2);
    post.castShadow = true;
    group.add(post);
  }

  // Gable roof: a rotated box per slope, plus a triangular gable at each end.
  const roofHeight = 2.2;
  const roofLength = Math.hypot(width / 2 + 0.8, roofHeight);
  const slopeAngle = Math.atan2(roofHeight, width / 2 + 0.8);
  for (const side of [-1, 1]) {
    const slope = new THREE.Mesh(new THREE.BoxGeometry(roofLength, 0.28, depth + 1.2), roofMat);
    slope.position.set((side * (width / 2 + 0.8)) / 2, 0.7 + height + roofHeight / 2, 0);
    slope.rotation.z = -side * slopeAngle;
    slope.castShadow = true;
    slope.receiveShadow = true;
    group.add(slope);
  }

  const gableShape = new THREE.Shape();
  gableShape.moveTo(-width / 2, 0);
  gableShape.lineTo(width / 2, 0);
  gableShape.lineTo(0, roofHeight);
  gableShape.closePath();
  const gableGeo = new THREE.ShapeGeometry(gableShape);
  for (const side of [-1, 1]) {
    const gable = new THREE.Mesh(gableGeo, woodMat);
    gable.position.set(0, 0.7 + height, (side * depth) / 2);
    gable.rotation.y = side > 0 ? 0 : Math.PI;
    group.add(gable);
  }

  // Door and its frame.
  const doorMat = new THREE.MeshLambertMaterial({ color: 0x2a1d12 });
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.1, 0.14), doorMat);
  door.position.set(0, 0.7 + 1.05, depth / 2 + 0.02);
  group.add(door);

  // Two shuttered windows.
  // Lit from within, so the village reads at night without a light per house.
  const windowMat = new THREE.MeshBasicMaterial({ color: 0xe8a24a });
  for (const side of [-1, 1]) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.7, 0.12), windowMat);
    win.position.set(side * width * 0.3, 0.7 + height * 0.62, depth / 2 + 0.02);
    group.add(win);
  }

  // Snow on the ridge.
  const snowMat = new THREE.MeshLambertMaterial({ color: 0xe9f1f8 });
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.16, depth + 1.3), snowMat);
  ridge.position.set(0, 0.7 + height + roofHeight - 0.02, 0);
  group.add(ridge);

  return group;
}

/// A barrel, a crate, a stack of firewood — the village clutter.
export function buildProp(kind, x, y, z, rng) {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  const woodMat = new THREE.MeshLambertMaterial({ map: woodTexture() });

  if (kind === 'barrel') {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.36, 1.0, 10), woodMat);
    barrel.position.y = 0.5;
    barrel.castShadow = true;
    group.add(barrel);
    const bandMat = new THREE.MeshLambertMaterial({ color: 0x3a3a3a });
    for (const y0 of [0.22, 0.78]) {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.07, 10), bandMat);
      band.position.y = y0;
      group.add(band);
    }
  } else if (kind === 'crate') {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 0.8), woodMat);
    crate.position.y = 0.4;
    crate.rotation.y = rng() * Math.PI;
    crate.castShadow = true;
    group.add(crate);
  } else if (kind === 'firewood') {
    const logGeo = new THREE.CylinderGeometry(0.13, 0.13, 1.3, 6);
    const logMat = new THREE.MeshLambertMaterial({ color: 0x4a3524 });
    for (let i = 0; i < 6; i++) {
      const log = new THREE.Mesh(logGeo, logMat);
      log.rotation.z = Math.PI / 2;
      log.position.set(0, 0.14 + Math.floor(i / 3) * 0.26, (i % 3) * 0.28 - 0.28);
      log.castShadow = true;
      group.add(log);
    }
  } else if (kind === 'fence') {
    const railGeo = new THREE.BoxGeometry(2.6, 0.12, 0.1);
    for (const y0 of [0.55, 1.0]) {
      const rail = new THREE.Mesh(railGeo, woodMat);
      rail.position.y = y0;
      group.add(rail);
    }
    const postGeo = new THREE.BoxGeometry(0.14, 1.3, 0.14);
    for (const sx of [-1.2, 1.2]) {
      const post = new THREE.Mesh(postGeo, woodMat);
      post.position.set(sx, 0.65, 0);
      post.castShadow = true;
      group.add(post);
    }
  } else if (kind === 'well') {
    const stoneMat = new THREE.MeshLambertMaterial({ map: stoneTexture() });
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.15, 0.9, 12), stoneMat);
    ring.position.y = 0.45;
    ring.castShadow = true;
    ring.receiveShadow = true;
    group.add(ring);
    const water = new THREE.Mesh(
      new THREE.CircleGeometry(0.95, 12),
      new THREE.MeshLambertMaterial({ color: 0x1d3a4a })
    );
    water.rotation.x = -Math.PI / 2;
    water.position.y = 0.75;
    group.add(water);
    for (const sx of [-1, 1]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.2, 0.12), woodMat);
      beam.position.set(sx * 0.9, 1.1, 0);
      group.add(beam);
    }
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.12, 0.12), woodMat);
    top.position.y = 2.2;
    group.add(top);
  }

  return group;
}

// ---------------------------------------------------------------- VILLAGE ---
/// Lays out Frosthollow around its well: six houses on a ring, a smithy, a
/// watchtower, fences, and the clutter of a working settlement.
export function buildVillage(root) {
  const rng = mulberry32(4242);
  const group = new THREE.Group();
  group.name = 'village';
  const { x: vx, z: vz } = WORLD.village;

  const houseSpots = [
    { x: vx + 4, z: vz - 22, yaw: 0.0, width: 9, depth: 12, height: 3.8 },   // Jarl's hall
    { x: vx - 20, z: vz + 12, yaw: 2.3, width: 6, depth: 7, height: 3.0 },
    { x: vx + 22, z: vz + 10, yaw: -2.2, width: 6, depth: 7.5, height: 3.2 },
    { x: vx - 16, z: vz - 12, yaw: 0.9, width: 5.5, depth: 6.5, height: 2.9 },
    { x: vx + 17, z: vz - 12, yaw: -0.8, width: 5.5, depth: 6.5, height: 2.9 },
    { x: vx - 10, z: vz + 30, yaw: 0.2, width: 6, depth: 7, height: 3.0 },
    { x: vx + 14, z: vz + 30, yaw: 3.0, width: 6, depth: 7, height: 3.0 }
  ];

  for (const spot of houseSpots) {
    group.add(buildHouse({ ...spot, y: heightAt(spot.x, spot.z), rng }));
  }

  // The well in the middle of the square.
  const wellGround = groundAt(vx, vz);
  group.add(buildProp('well', wellGround.x, wellGround.y, wellGround.z, rng));
  addCircle(vx, vz, 1.4);

  // Fences: two runs of three segments, scattered around the meadow.
  const fenceRuns = [
    { x: vx - 28, z: vz - 2, yaw: 0.3, n: 4 },
    { x: vx + 28, z: vz - 4, yaw: -0.2, n: 4 },
    { x: vx - 4, z: vz + 38, yaw: 1.6, n: 3 }
  ];
  for (const run of fenceRuns) {
    for (let i = 0; i < run.n; i++) {
      const fx = run.x + Math.cos(run.yaw) * i * 2.6;
      const fz = run.z + Math.sin(-run.yaw) * i * 2.6;
      const g = groundAt(fx, fz);
      const fence = buildProp('fence', g.x, g.y, g.z, rng);
      fence.rotation.y = -run.yaw;
      group.add(fence);
    }
  }

  // Barrels, crates and firewood by the houses.
  const clutter = [
    ['barrel', vx + 9, vz - 16], ['barrel', vx + 10.5, vz - 16.8], ['crate', vx - 16, vz + 8],
    ['crate', vx + 18, vz + 6], ['firewood', vx - 13, vz - 8], ['firewood', vx + 13, vz - 9],
    ['barrel', vx - 6, vz + 26], ['crate', vx + 10, vz + 26], ['barrel', vx + 1, vz + 4],
    ['crate', vx - 3, vz + 6]
  ];
  for (const [kind, x, z] of clutter) {
    const g = groundAt(x, z);
    group.add(buildProp(kind, g.x, g.y, g.z, rng));
  }

  // Torch posts along the road: a pole with a flickering flame sprite.
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2 + 0.4;
    const x = vx + Math.cos(angle) * 14;
    const z = vz + Math.sin(angle) * 14;
    const g = groundAt(x, z);
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.1, 2.4, 5),
      new THREE.MeshLambertMaterial({ color: 0x3a2a1c })
    );
    pole.position.set(g.x, g.y + 1.2, g.z);
    group.add(pole);

    const flame = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 6, 5),
      new THREE.MeshBasicMaterial({ color: 0xffa63c })
    );
    flame.position.set(g.x, g.y + 2.5, g.z);
    flame.name = 'torchFlame';
    group.add(flame);

    // Every light costs on every surface, so only two of the six torches
    // actually light the square; the rest are bright flames.
    if (i % 3 === 0) {
      const light = new THREE.PointLight(0xff9a3c, 2.2, 22, 2);
      light.position.set(g.x, g.y + 2.6, g.z);
      group.add(light);
    }
  }

  root.add(group);
  return group;
}

// ----------------------------------------------------------------- RUINS ---
/// A ring of broken standing stones on a low plinth, with a chest at the
/// centre. This is the landmark the east of the valley was built around.
export function buildRuins(root, chestFactory) {
  const group = new THREE.Group();
  group.name = 'ruins';
  const { x, z } = WORLD.ruins;
  const y = heightAt(x, z);
  group.position.set(x, y, z);

  const stoneMat = new THREE.MeshLambertMaterial({ map: stoneTexture() });
  const runeMat = new THREE.MeshBasicMaterial({ color: 0x77e0c0 });

  // Plinth.
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(13, 13.6, 1.0, 16), stoneMat);
  plinth.position.y = 0.2;
  plinth.receiveShadow = true;
  group.add(plinth);

  // Nine standing stones, some cracked and leaning.
  const rng = mulberry32(99);
  for (let i = 0; i < 9; i++) {
    const angle = (i / 9) * Math.PI * 2;
    const r = 10.5;
    const height = 3.2 + rng() * 3.4;
    const broken = rng() > 0.72;
    const stone = new THREE.Mesh(
      new THREE.BoxGeometry(1.5 + rng() * 0.5, broken ? height * 0.55 : height, 0.9),
      stoneMat
    );
    stone.position.set(Math.cos(angle) * r, 0.7 + height / 2, Math.sin(angle) * r);
    stone.rotation.y = angle + (rng() - 0.5) * 0.4;
    stone.rotation.z = (rng() - 0.5) * 0.16;
    stone.castShadow = true;
    stone.receiveShadow = true;
    group.add(stone);
    addCircle(x + Math.cos(angle) * r, z + Math.sin(angle) * r, 0.95);

    // A rune band on the inward face, faintly lit.
    const rune = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 1.6), runeMat);
    rune.position.set(
      Math.cos(angle) * (r - 0.55),
      0.7 + height * 0.55,
      Math.sin(angle) * (r - 0.55)
    );
    rune.rotation.y = -angle + Math.PI / 2;
    group.add(rune);
  }

  // Fallen lintels, half-sunk in the snow.
  for (let i = 0; i < 5; i++) {
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.7, 1.0), stoneMat);
    lintel.position.set((rng() - 0.5) * 16, 0.6, (rng() - 0.5) * 16);
    lintel.rotation.y = rng() * Math.PI;
    lintel.rotation.z = (rng() - 0.5) * 0.2;
    lintel.receiveShadow = true;
    group.add(lintel);
  }

  chestFactory('ruins', x + 0.5, y + 0.7, z + 0.5, 0.3);

  root.add(group);
  return group;
}

// ---------------------------------------------------------------- BARROW ---
/// The draugr hall: a stone doorway in the rock face, descending by three
/// steps to a chamber with pillars and a sealed inner door.
export function buildBarrow(root, chestFactory) {
  const group = new THREE.Group();
  group.name = 'barrow';
  const { x, z } = WORLD.barrow;
  const y = heightAt(x, z);
  group.position.set(x, y, z);

  const stoneMat = new THREE.MeshLambertMaterial({ map: stoneTexture() });
  const darkMat = new THREE.MeshLambertMaterial({ map: caveRockTexture() });
  const runeMat = new THREE.MeshBasicMaterial({ color: 0x6ad0ff });

  // Doorway: two uprights and a lintel, big enough to walk through.
  for (const sx of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(1.4, 6.4, 1.6), stoneMat);
    post.position.set(sx * 2.6, 3.2, 0);
    post.castShadow = true;
    post.receiveShadow = true;
    group.add(post);
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(7.4, 1.5, 2.0), stoneMat);
  lintel.position.set(0, 6.6, 0);
  lintel.castShadow = true;
  group.add(lintel);

  // A leaning slab roof over the entrance.
  const roof = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.6, 3.4), stoneMat);
  roof.position.set(0, 7.6, 0.6);
  roof.rotation.x = -0.14;
  group.add(roof);

  // The passage: a box of floor, walls and ceiling, open at the near end.
  const passage = 9;
  const floor = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.3, passage), darkMat);
  floor.position.set(0, 0.05, -passage / 2 + 0.4);
  floor.receiveShadow = true;
  group.add(floor);

  for (const sx of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.7, 4.6, passage), darkMat);
    wall.position.set(sx * 2.9, 2.3, -passage / 2 + 0.4);
    wall.receiveShadow = true;
    group.add(wall);
  }
  const ceiling = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.7, passage), darkMat);
  ceiling.position.set(0, 4.6, -passage / 2 + 0.4);
  group.add(ceiling);

  // The chamber at the end.
  const chamberZ = -passage - 7;
  const chamberFloor = new THREE.Mesh(new THREE.BoxGeometry(16, 0.4, 16), darkMat);
  chamberFloor.position.set(0, 0.0, chamberZ);
  chamberFloor.receiveShadow = true;
  group.add(chamberFloor);

  for (const sx of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.8, 6, 16), darkMat);
    wall.position.set(sx * 8, 3, chamberZ);
    group.add(wall);
  }
  // The back wall is whole; the front wall is split by a doorway from the
  // passage, 3.2 wide.
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(16, 6, 0.8), darkMat);
  backWall.position.set(0, 3, chamberZ - 8);
  group.add(backWall);
  for (const sx of [-1, 1]) {
    const frontWall = new THREE.Mesh(new THREE.BoxGeometry(6.4, 6, 0.8), darkMat);
    frontWall.position.set(sx * 4.8, 3, chamberZ + 8);
    group.add(frontWall);
  }
  const chamberCeiling = new THREE.Mesh(new THREE.BoxGeometry(16, 0.8, 16), darkMat);
  chamberCeiling.position.set(0, 5.9, chamberZ);
  group.add(chamberCeiling);

  // Pillars and the sealed inner door at the back of the chamber.
  for (const sx of [-1, 1]) {
    for (const pz of [-4, 4]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.8, 5.6, 8), stoneMat);
      pillar.position.set(sx * 4.5, 2.8, chamberZ + pz);
      pillar.castShadow = true;
      group.add(pillar);
    }
  }
  const innerDoor = new THREE.Mesh(new THREE.BoxGeometry(3.2, 4.2, 0.5), stoneMat);
  innerDoor.position.set(0, 2.1, chamberZ - 7.4);
  group.add(innerDoor);
  const rune = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.2), runeMat);
  rune.position.set(0, 2.6, chamberZ - 7.1);
  group.add(rune);

  // A brazier in the chamber, for the draugr's comfort.
  const brazier = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.5, 0.8, 8), stoneMat);
  brazier.position.set(0, 0.5, chamberZ + 6);
  group.add(brazier);
  const fire = new THREE.Mesh(new THREE.SphereGeometry(0.5, 7, 6), new THREE.MeshBasicMaterial({ color: 0x6ad0ff }));
  fire.position.set(0, 1.2, chamberZ + 6);
  fire.name = 'brazierFlame';
  group.add(fire);
  const light = new THREE.PointLight(0x7fd4ff, 3.2, 20, 2);
  light.position.set(0, 1.6, chamberZ + 6);
  group.add(light);

  // Solid walls, in world space (the barrow group is not rotated). The
  // doorway posts, the passage walls, the chamber walls, and the pillars.
  for (const sx of [-1, 1]) {
    addBox(x + sx * 2.6, z, 0.7, 0.8);
    addBox(x + sx * 2.9, z - passage / 2 + 0.4, 0.35, passage / 2);
    addBox(x + sx * 8, z + chamberZ, 0.4, 8);
    addBox(x + sx * 4.8, z + chamberZ + 8, 3.2, 0.4);
    for (const pz of [-4, 4]) addCircle(x + sx * 4.5, z + chamberZ + pz, 0.9);
  }
  addBox(x, z + chamberZ - 8, 8, 0.4);

  // The barrow's own chest, in the back corner of the chamber.
  chestFactory('barrow', x + 5.5, y + 0.2, z + chamberZ - 5, 0);

  root.add(group);
  return group;
}

/// A simple ring of tents and a fire for the bandit camp.
export function buildCamp(root, chestFactory) {
  const group = new THREE.Group();
  group.name = 'camp';
  const { x, z } = WORLD.camp;
  const y = heightAt(x, z);
  group.position.set(x, y, z);
  const rng = mulberry32(1717);

  const canvasMat = new THREE.MeshLambertMaterial({ map: clothTexture('#4a3a2a') });
  const woodMat = new THREE.MeshLambertMaterial({ color: 0x3a2a1c });

  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2 + 0.5;
    const tx = Math.cos(angle) * 6;
    const tz = Math.sin(angle) * 6;
    const tent = new THREE.Mesh(new THREE.ConeGeometry(2.0, 2.6, 5), canvasMat);
    tent.position.set(tx, 1.3, tz);
    tent.rotation.y = rng() * Math.PI;
    tent.castShadow = true;
    group.add(tent);
    addCircle(x + tx, z + tz, 1.8);
  }

  // Campfire.
  const fireBase = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.9, 0.3, 8), new THREE.MeshLambertMaterial({ map: stoneTexture() }));
  fireBase.position.y = 0.15;
  group.add(fireBase);
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.42, 7, 6), new THREE.MeshBasicMaterial({ color: 0xffa63c }));
  flame.position.y = 0.7;
  flame.name = 'campFire';
  group.add(flame);
  const fireLight = new THREE.PointLight(0xff8a2c, 3.0, 18, 2);
  fireLight.position.y = 1.2;
  group.add(fireLight);

  // A rack of spears and a stolen crate.
  for (let i = 0; i < 4; i++) {
    const spear = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.4, 4), woodMat);
    spear.position.set(-3.5 + i * 0.3, 1.2, -2.5);
    spear.rotation.z = (rng() - 0.5) * 0.2;
    group.add(spear);
  }

  chestFactory('camp', x + 3.2, y, z - 3.4, 0.8);
  root.add(group);
  return group;
}
