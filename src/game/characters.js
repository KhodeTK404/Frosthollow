// ============================================================================
// CHARACTERS — the procedural bodies of everyone in the valley.
//
// Every figure is a Group of boxes and cylinders with a small named rig:
// shoulders and hips are pivot Groups, so a swing is a rotation, not a mesh
// rebuild. Nothing here is textured from a file — the Nordic look comes from
// the palette and from simple shapes read at a distance.
// ============================================================================

import * as THREE from 'three';
import { furTexture, clothTexture } from '../textures.js';

/// Rebuilt for every scene. These belong to the scene graph, which disposes
/// them on teardown, so a cached copy from a previous run would be dead.
const geometryCache = new Map();
const materialCache = new Map();

/// Empties both caches. Called by the scene's dispose(), after the graph has
/// already released what it held.
export function resetCharacterCaches() {
  geometryCache.clear();
  materialCache.clear();
}

function box(w, h, d) {
  const key = `b${w}|${h}|${d}`;
  let geometry = geometryCache.get(key);
  if (!geometry) {
    geometry = new THREE.BoxGeometry(w, h, d);
    geometryCache.set(key, geometry);
  }
  return geometry;
}

function cylinder(rTop, rBottom, h, seg) {
  const key = `c${rTop}|${rBottom}|${h}|${seg}`;
  let geometry = geometryCache.get(key);
  if (!geometry) {
    geometry = new THREE.CylinderGeometry(rTop, rBottom, h, seg);
    geometryCache.set(key, geometry);
  }
  return geometry;
}

function material(color, extra = {}) {
  const key = `${color}|${extra.map ?? ''}|${extra.flat ?? ''}|${extra.emissive ?? ''}`;
  let mat = materialCache.get(key);
  if (!mat) {
    const { flat, ...rest } = extra;
    mat = new THREE.MeshLambertMaterial({ color, flatShading: flat ?? false, ...rest });
    materialCache.set(key, mat);
  }
  return mat;
}

const SKIN = 0xd9b291;
const HAIR = 0x8a6a44;
const CLOTH = 0x5a6a7a;
const LEATHER = 0x4a3826;

// ------------------------------------------------------------- HUMANOIDS ---
/// A Nordic villager, bandit or draugr.
///
/// opts: { skin, hair, beard, tunic, cloak, armour, scale, helmet, undead,
///         armed }
export function makeHumanoid(opts = {}) {
  const {
    skin = SKIN,
    hair = HAIR,
    beard = null,
    tunic = CLOTH,
    cloak = null,
    armour = null,
    scale = 1,
    helmet = null,
    undead = false,
    armed = true
  } = opts;

  const group = new THREE.Group();
  const body = new THREE.Group();
  body.scale.setScalar(scale);
  group.add(body);

  const skinMat = material(undead ? 0x8a9a8a : skin, { flat: true });
  const tunicMat = material(tunic, { flat: true });
  const legMat = material(undead ? 0x3a4038 : LEATHER, { flat: true });
  const hairMat = material(undead ? 0x2a2a26 : hair, { flat: true });
  const bootMat = material(0x2a2018, { flat: true });

  // ---- torso
  const torso = new THREE.Mesh(box(0.66, 0.86, 0.38), armour ? material(armour, { flat: true }) : tunicMat);
  torso.position.y = 1.22;
  torso.castShadow = true;
  body.add(torso);

  // A cloak or cape hanging off the shoulders.
  if (cloak !== null) {
    const cape = new THREE.Mesh(box(0.72, 1.0, 0.1), material(cloak, { flat: true }));
    cape.position.set(0, 1.12, -0.24);
    cape.rotation.x = 0.06;
    cape.castShadow = true;
    body.add(cape);
  }

  // Belt.
  const belt = new THREE.Mesh(box(0.7, 0.12, 0.42), material(0x2a1e14, { flat: true }));
  belt.position.y = 0.92;
  body.add(belt);

  // ---- head, with hair and (optionally) a beard and a helmet
  const head = new THREE.Group();
  head.position.y = 1.82;
  body.add(head);

  const skull = new THREE.Mesh(box(0.34, 0.38, 0.32), skinMat);
  skull.castShadow = true;
  head.add(skull);

  const hairCap = new THREE.Mesh(box(0.37, 0.2, 0.35), hairMat);
  hairCap.position.set(0, 0.14, -0.01);
  head.add(hairCap);

  if (beard) {
    const beardMesh = new THREE.Mesh(box(0.3, 0.26, 0.16), material(beard, { flat: true }));
    beardMesh.position.set(0, -0.19, 0.12);
    head.add(beardMesh);
  }

  // Eyes: two dark pins. At distance they are what makes a face read.
  const eyeMat = undead ? new THREE.MeshBasicMaterial({ color: 0x7fe0ff }) : new THREE.MeshBasicMaterial({ color: 0x241a12 });
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(box(0.06, 0.05, 0.02), eyeMat);
    eye.position.set(sx * 0.08, 0.03, 0.165);
    head.add(eye);
  }

  if (helmet) {
    const dome = new THREE.Mesh(cylinder(0.21, 0.23, 0.24, 8), material(0x7a7f88, { flat: true }));
    dome.position.y = 0.19;
    dome.castShadow = true;
    head.add(dome);
    const rim = new THREE.Mesh(box(0.4, 0.06, 0.38), material(0x5a5f68, { flat: true }));
    rim.position.y = 0.08;
    head.add(rim);
  } else if (undead) {
    // A draugr's cracked crown.
    const crown = new THREE.Mesh(box(0.4, 0.1, 0.36), material(0x4a5060, { flat: true }));
    crown.position.y = 0.2;
    head.add(crown);
  }

  // ---- arms. The pivot sits at the shoulder; the limb hangs below it.
  const makeArm = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.42, 1.56, 0);
    body.add(pivot);

    const upper = new THREE.Mesh(box(0.17, 0.62, 0.19), tunicMat);
    upper.position.y = -0.31;
    upper.castShadow = true;
    pivot.add(upper);

    const hand = new THREE.Mesh(box(0.15, 0.16, 0.17), skinMat);
    hand.position.y = -0.68;
    hand.castShadow = true;
    pivot.add(hand);

    return { pivot, hand };
  };
  const rightArm = makeArm(1);
  const leftArm = makeArm(-1);

  // ---- legs. Pivot at the hip.
  const makeLeg = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.17, 0.82, 0);
    body.add(pivot);

    const thigh = new THREE.Mesh(box(0.21, 0.82, 0.22), legMat);
    thigh.position.y = -0.41;
    thigh.castShadow = true;
    pivot.add(thigh);

    const boot = new THREE.Mesh(box(0.24, 0.16, 0.32), bootMat);
    boot.position.set(0, -0.84, 0.05);
    boot.castShadow = true;
    pivot.add(boot);

    return pivot;
  };
  const rightLeg = makeLeg(1);
  const leftLeg = makeLeg(-1);

  // ---- weapon in the right hand
  let weapon = null;
  if (armed) {
    weapon = makeHeldWeapon(opts.weapon ?? 'sword');
    weapon.position.set(0, -0.72, 0.06);
    weapon.rotation.x = 0.3;
    rightArm.pivot.add(weapon);
  }

  return {
    group,
    body,
    parts: { torso, head, rightArm: rightArm.pivot, leftArm: leftArm.pivot, rightLeg, leftLeg, weapon }
  };
}

/// A small weapon for a character's hand: a blade, an axe, a bow, or a club.
export function makeHeldWeapon(kind) {
  const group = new THREE.Group();
  const steelMat = material(0x9aa4b0, { flat: true });
  const darkSteel = material(0x5a6068, { flat: true });
  const woodMat = material(0x4a3524, { flat: true });

  if (kind === 'sword') {
    const blade = new THREE.Mesh(box(0.09, 1.0, 0.03), steelMat);
    blade.position.y = 0.5;
    group.add(blade);
    const guard = new THREE.Mesh(box(0.32, 0.07, 0.09), darkSteel);
    group.add(guard);
    const grip = new THREE.Mesh(box(0.06, 0.24, 0.06), woodMat);
    grip.position.y = -0.14;
    group.add(grip);
  } else if (kind === 'axe') {
    const haft = new THREE.Mesh(box(0.07, 1.1, 0.07), woodMat);
    haft.position.y = 0.45;
    group.add(haft);
    const blade = new THREE.Mesh(box(0.34, 0.42, 0.05), darkSteel);
    blade.position.set(0.14, 0.85, 0);
    group.add(blade);
  } else if (kind === 'bow') {
    const limbGeo = cylinder(0.035, 0.035, 1.25, 5);
    const bow = new THREE.Mesh(limbGeo, woodMat);
    bow.rotation.z = 0.35;
    group.add(bow);
    const string = new THREE.Mesh(box(0.008, 1.2, 0.008), material(0xdedede));
    string.position.x = -0.2;
    string.rotation.z = 0.35;
    group.add(string);
  } else {
    // A crude club for draugr and wolves-turned-bandits.
    const club = new THREE.Mesh(cylinder(0.07, 0.12, 1.0, 5), woodMat);
    club.position.y = 0.42;
    group.add(club);
  }
  return group;
}

/// Walks the rig forward by `phase` radians. Call with a phase accumulated
/// from speed × dt, so it is frame-rate independent.
export function animateHumanoid(parts, phase, speed, swing = 0) {
  const amplitude = Math.min(0.85, 0.22 + speed * 0.16);
  const s = Math.sin(phase) * amplitude;

  parts.rightLeg.rotation.x = s;
  parts.leftLeg.rotation.x = -s;
  parts.rightArm.rotation.x = -s * 0.8 + swing;
  parts.leftArm.rotation.x = s * 0.8 - swing * 0.35;

  // A little vertical bob and shoulder roll so the walk has weight.
  parts.torso.position.y = 1.22 + Math.abs(Math.cos(phase)) * 0.035 * Math.min(1, speed);
  parts.torso.rotation.z = Math.sin(phase) * 0.03 * Math.min(1, speed * 0.5);
  parts.head.rotation.z = -parts.torso.rotation.z * 0.5;
}

// ------------------------------------------------------------------ WOLF ---
export function makeWolf() {
  const group = new THREE.Group();
  const body = new THREE.Group();
  body.scale.setScalar(1);
  group.add(body);

  const furMat = new THREE.MeshLambertMaterial({ map: furTexture(), color: 0x9a8f80 });
  const darkFur = new THREE.MeshLambertMaterial({ color: 0x6a6055 });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.6, 1.5), furMat);
  torso.position.y = 1.0;
  torso.castShadow = true;
  body.add(torso);

  const haunch = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.62, 0.6), furMat);
  haunch.position.set(0, 1.02, -0.55);
  body.add(haunch);

  const neck = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.5), furMat);
  neck.position.set(0, 1.2, 0.8);
  neck.rotation.x = -0.35;
  body.add(neck);

  const head = new THREE.Group();
  head.position.set(0, 1.34, 1.12);
  body.add(head);
  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.44), furMat);
  head.add(skull);
  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.18, 0.34), darkFur);
  snout.position.set(0, -0.06, 0.34);
  head.add(snout);
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.22, 4), darkFur);
    ear.position.set(sx * 0.12, 0.24, -0.04);
    head.add(ear);
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.02), new THREE.MeshBasicMaterial({ color: 0xffd24a }));
    eye.position.set(sx * 0.1, 0.05, 0.21);
    head.add(eye);
  }

  // Legs.
  const legs = [];
  for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    const pivot = new THREE.Group();
    pivot.position.set(sx * 0.2, 0.78, sz * 0.5);
    body.add(pivot);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.78, 0.18), furMat);
    leg.position.y = -0.39;
    leg.castShadow = true;
    pivot.add(leg);
    const paw = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.26), darkFur);
    paw.position.set(0, -0.74, 0.04);
    pivot.add(paw);
    legs.push(pivot);
  }

  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.7), darkFur);
  tail.position.set(0, 1.12, -1.0);
  tail.rotation.x = -0.5;
  body.add(tail);

  return { group, body, parts: { head, legs, tail, torso } };
}

export function animateWolf(parts, phase, speed, attacking = 0) {
  const amplitude = Math.min(0.95, 0.2 + speed * 0.14);
  // A trotting gait: diagonal legs move together.
  parts.legs[0].rotation.x = Math.sin(phase) * amplitude;
  parts.legs[3].rotation.x = Math.sin(phase) * amplitude;
  parts.legs[1].rotation.x = -Math.sin(phase) * amplitude;
  parts.legs[2].rotation.x = -Math.sin(phase) * amplitude;

  parts.tail.rotation.y = Math.sin(phase * 0.5) * 0.3;
  parts.tail.rotation.x = -0.5 + Math.sin(phase * 0.8) * 0.12;
  parts.head.rotation.x = attacking > 0 ? -0.5 : Math.sin(phase * 0.5) * 0.06;
  parts.torso.position.y = 1.0 + Math.abs(Math.sin(phase)) * 0.04;
}

// ---------------------------------------------------------------- DRAGON ---
/// Kravvyn: a long-necked, two-winged, four-legged shape, big enough to fill
/// the sky. Built once, so it can afford detail.
export function makeDragon() {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);

  const scaleMat = new THREE.MeshLambertMaterial({ color: 0x3a4048, flatShading: true });
  const bellyMat = new THREE.MeshLambertMaterial({ color: 0x6a6e74, flatShading: true });
  const membraneMat = new THREE.MeshLambertMaterial({
    color: 0x2a2e34,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92,
    flatShading: true
  });
  const hornMat = new THREE.MeshLambertMaterial({ color: 0xdcd6c8, flatShading: true });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffb43c });

  // Torso.
  const torso = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.4, 5.4), scaleMat);
  torso.position.y = 3.0;
  torso.castShadow = true;
  body.add(torso);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(2.9, 2.7, 2.2), scaleMat);
  chest.position.set(0, 3.1, 2.0);
  chest.castShadow = true;
  body.add(chest);

  const belly = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.7, 5.0), bellyMat);
  belly.position.set(0, 1.95, 0.2);
  body.add(belly);

  // Neck: three segments rising forward, with the head on the end.
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 3.6, 2.6);
  body.add(neckPivot);
  let parent = neckPivot;
  const neckSegments = [];
  for (let i = 0; i < 3; i++) {
    const seg = new THREE.Group();
    seg.position.set(0, 0.55, 0.5);
    parent.add(seg);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.0 - i * 0.16, 1.1, 1.2), scaleMat);
    mesh.position.y = 0.4;
    mesh.castShadow = true;
    seg.add(mesh);
    neckSegments.push(seg);
    parent = seg;
  }

  // Head.
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.7, 0.9);
  parent.add(headPivot);
  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.8, 1.6), scaleMat);
  skull.castShadow = true;
  headPivot.add(skull);

  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.5, 1.2), scaleMat);
  snout.position.set(0, -0.1, 1.3);
  headPivot.add(snout);

  const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.26, 1.2), bellyMat);
  jaw.position.set(0, -0.42, 1.28);
  headPivot.add(jaw);

  // Teeth.
  for (let i = 0; i < 5; i++) {
    for (const sx of [-1, 1]) {
      const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.24, 4), hornMat);
      tooth.position.set(sx * 0.24, -0.28, 0.9 + i * 0.2);
      tooth.rotation.x = Math.PI;
      headPivot.add(tooth);
    }
  }

  // Horns sweeping back from the skull.
  for (const sx of [-1, 1]) {
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.5, 5), hornMat);
    horn.position.set(sx * 0.4, 0.48, -0.4);
    horn.rotation.x = -0.9;
    horn.rotation.z = sx * 0.28;
    headPivot.add(horn);

    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.1), eyeMat);
    eye.position.set(sx * 0.42, 0.12, 0.55);
    headPivot.add(eye);
  }

  // Tail: six segments tapering away.
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 3.0, -2.7);
  body.add(tailPivot);
  const tailSegments = [];
  let tailParent = tailPivot;
  for (let i = 0; i < 6; i++) {
    const seg = new THREE.Group();
    seg.position.set(0, -0.06, -0.85);
    tailParent.add(seg);
    const w = 1.5 - i * 0.22;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.2, w), Math.max(0.2, w * 0.8), 0.95), scaleMat);
    mesh.position.z = -0.4;
    seg.add(mesh);
    tailSegments.push(seg);
    tailParent = seg;
  }
  // A spade at the end.
  const spade = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.12, 1.2), scaleMat);
  spade.position.set(0, 0, -0.9);
  tailParent.add(spade);

  // Wings: a bone arm and three membrane panels per side.
  const wings = [];
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 1.3, 3.8, 0.6);
    body.add(shoulder);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.32, 0.34), scaleMat);
    arm.position.set(side * 1.2, 0, 0);
    shoulder.add(arm);

    const elbow = new THREE.Group();
    elbow.position.set(side * 2.4, 0, 0);
    shoulder.add(elbow);
    const forearm = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.26, 0.28), scaleMat);
    forearm.position.set(side * 1.1, 0.05, 0);
    elbow.add(forearm);

    // Membrane: a large triangle of thin cloth, fanning back from the bones.
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(side * 2.2, 0.1);
    shape.lineTo(side * 3.4, -4.6);
    shape.lineTo(side * 0.4, -2.4);
    shape.closePath();
    const membrane = new THREE.Mesh(new THREE.ShapeGeometry(shape), membraneMat);
    membrane.position.set(side * 2.6, 0.05, 0);
    membrane.rotation.x = -Math.PI / 2;
    membrane.rotation.z = 0;
    membrane.castShadow = true;
    elbow.add(membrane);

    const membrane2 = new THREE.Mesh(new THREE.ShapeGeometry(shape), membraneMat);
    membrane2.position.set(side * 1.2, 0, 0);
    membrane2.rotation.x = -Math.PI / 2;
    membrane2.scale.set(0.62, 0.62, 1);
    shoulder.add(membrane2);

    wings.push({ shoulder, elbow, side });
  }

  // Four legs, tucked while flying.
  const legs = [];
  for (const [sx, sz] of [[-1, 1.4], [1, 1.4], [-1, -1.4], [1, -1.4]]) {
    const pivot = new THREE.Group();
    pivot.position.set(sx * 1.1, 2.2, sz);
    body.add(pivot);
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.5, 0.55), scaleMat);
    thigh.position.y = -0.75;
    pivot.add(thigh);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.3, 0.9), hornMat);
    foot.position.set(0, -1.5, 0.2);
    pivot.add(foot);
    legs.push(pivot);
  }

  return {
    group,
    body,
    parts: { torso, chest, headPivot, neckPivot, neckSegments, tailSegments, wings, legs, jaw }
  };
}

/// Flaps the wings and undulates the neck and tail. `phase` accumulates with
/// dt, `agitation` rises with speed and while breathing fire.
export function animateDragon(parts, phase, agitation = 0) {
  const flapRate = 0.7 + agitation * 0.5;
  const flap = Math.sin(phase * flapRate);

  for (const wing of parts.wings) {
    wing.shoulder.rotation.z = wing.side * (0.25 + flap * 0.55);
    wing.elbow.rotation.z = wing.side * (flap * 0.45 - 0.1);
    wing.shoulder.rotation.x = -0.15 + flap * 0.1;
  }

  parts.neckSegments.forEach((seg, i) => {
    seg.rotation.x = Math.sin(phase * 0.7 + i * 0.5) * 0.07 - 0.12;
    seg.rotation.y = Math.sin(phase * 0.4 + i * 0.4) * 0.06;
  });

  parts.tailSegments.forEach((seg, i) => {
    seg.rotation.y = Math.sin(phase * 0.9 + i * 0.6) * 0.11;
    seg.rotation.x = Math.sin(phase * 0.5 + i * 0.3) * 0.04;
  });

  parts.legs.forEach((leg, i) => {
    leg.rotation.x = 0.5 + Math.sin(phase * 0.8 + i) * 0.08;
  });

  parts.jaw.rotation.x = Math.max(0, Math.sin(phase * 3.1)) * 0.2;
}

// ------------------------------------------------------ FIRST-PERSON ARMS ---
/// The hands and weapon seen from the player's own eyes, parented to the
/// camera. A separate scene layer is not needed: they are simply close.
export function makeFirstPersonWeapon(kind) {
  const group = new THREE.Group();
  const sleeveMat = material(0x4a3a2a, { flat: false });
  const skinMat = material(SKIN);

  if (kind === 'sword' || kind === 'axe' || kind === 'club') {
    const forgeMat = new THREE.MeshStandardMaterial({ color: 0xb8c0c8, metalness: 0.8, roughness: 0.35 });
    const gripMat = new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.9 });

    if (kind === 'sword') {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.0, 0.02), forgeMat);
      blade.position.set(0, 0.52, -0.02);
      group.add(blade);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 4), forgeMat);
      tip.position.set(0, 1.06, -0.02);
      group.add(tip);
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.06, 0.08), new THREE.MeshStandardMaterial({ color: 0x8a7a52, metalness: 0.7, roughness: 0.4 }));
      group.add(guard);
    } else {
      const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 1.05, 6), gripMat);
      haft.position.y = 0.42;
      group.add(haft);
      const headGeo = new THREE.BoxGeometry(0.05, 0.4, 0.34);
      const head = new THREE.Mesh(headGeo, forgeMat);
      head.position.set(0, 0.88, 0.1);
      group.add(head);
    }

    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.24, 6), gripMat);
    grip.position.y = -0.06;
    group.add(grip);

    // The hand and a sleeve, so the weapon is held rather than floating.
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.15, 0.13), skinMat);
    hand.position.set(0, -0.1, 0.02);
    group.add(hand);
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.5, 0.15), sleeveMat);
    sleeve.position.set(0, -0.4, 0.06);
    sleeve.rotation.x = -0.25;
    group.add(sleeve);
  } else if (kind === 'bow') {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x5a4028, roughness: 0.8 });
    const riser = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 6), woodMat);
    riser.position.set(0, 0, 0);
    group.add(riser);
    for (const dir of [-1, 1]) {
      const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.016, 0.6, 6), woodMat);
      limb.position.set(0, dir * 0.5, 0);
      limb.rotation.z = dir * 0.22;
      group.add(limb);
    }
    const string = new THREE.Mesh(new THREE.BoxGeometry(0.005, 1.58, 0.005), new THREE.MeshBasicMaterial({ color: 0xd8d8d8 }));
    string.position.set(0, 0, 0.06);
    group.add(string);

    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 0.13), skinMat);
    hand.position.set(0, -0.06, 0.02);
    group.add(hand);
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.5, 0.14), sleeveMat);
    sleeve.position.set(0.02, -0.35, 0.12);
    sleeve.rotation.x = -0.5;
    group.add(sleeve);
  } else {
    // Spell: a bare hand with a glow at the palm, added by the caster.
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.19, 0.16), skinMat);
    group.add(hand);
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.55, 0.16), sleeveMat);
    sleeve.position.set(0, -0.38, 0.1);
    sleeve.rotation.x = -0.4;
    group.add(sleeve);
  }

  return group;
}

/// A round wooden shield for the off hand.
export function makeShield() {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x5a4128, roughness: 0.85 });
  const plank = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.06, 12), woodMat);
  plank.rotation.x = Math.PI / 2;
  group.add(plank);
  const boss = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), new THREE.MeshStandardMaterial({ color: 0x9aa4b0, metalness: 0.75, roughness: 0.35 }));
  boss.position.z = 0.06;
  boss.scale.z = 0.6;
  group.add(boss);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.026, 5, 14), new THREE.MeshStandardMaterial({ color: 0x6a7078, metalness: 0.6, roughness: 0.5 }));
  rim.position.z = 0.02;
  group.add(rim);
  return group;
}

/// Releases every cached geometry and material. The scene graph has already
/// disposed what it held by the time this runs, so it only forgets the map
/// entries; double-disposing a geometry Three.js has freed is a warning, and
/// reusing one is a crash, so forgetting is the safe half.
export function resetCharacterCaches() {
  geometryCache.clear();
  materialCache.clear();
}
