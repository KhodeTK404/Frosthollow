// ============================================================================
// SKY — the dome, the sun and moon, the stars, snowfall and the day cycle.
//
// The dome is tinted rather than re-textured each frame: one gradient texture
// is uploaded once, and a single colour multiply moves it from dawn through
// noon to a blue-black night. Fog takes the same colour, so the horizon fades
// into the sky instead of ending at a hard line.
// ============================================================================

import * as THREE from 'three';
import { flakeTexture } from '../textures.js';
import { clamp, smoothstep, lerp } from '../noise.js';

const DAWN = new THREE.Color(0xd98c5a);
const DAY = new THREE.Color(0x9fc4e8);
const DUSK = new THREE.Color(0x8a5a80);
const NIGHT = new THREE.Color(0x16203a);

function gradientTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 8;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createLinearGradient(0, 0, 0, 128);
  gradient.addColorStop(0.0, '#ffffff');
  gradient.addColorStop(0.42, '#ffffff');
  gradient.addColorStop(0.62, '#f2f6ff');
  gradient.addColorStop(0.86, '#dfe8f4');
  gradient.addColorStop(1.0, '#c9d6e6');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 8, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class SkySystem {
  constructor(root) {
    this.root = new THREE.Group();
    this.root.name = 'sky';
    root.add(this.root);

    // ---- Dome
    this.skyMaterial = new THREE.MeshBasicMaterial({
      map: gradientTexture(),
      side: THREE.BackSide,
      fog: false,
      depthWrite: false
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(700, 24, 16), this.skyMaterial);
    this.dome.renderOrder = -10;
    this.root.add(this.dome);

    // ---- Stars: a shell of points, faded in at night.
    const starGeometry = new THREE.BufferGeometry();
    const starCount = 700;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(Math.random() * 0.92 + 0.04);
      const r = 640;
      starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = r * Math.cos(phi) + 40;
      starPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    starGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    this.starMaterial = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 2.4,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0,
      fog: false,
      depthWrite: false
    });
    this.stars = new THREE.Points(starGeometry, this.starMaterial);
    this.stars.renderOrder = -9;
    this.root.add(this.stars);

    // ---- Sun and moon: flat discs that always face the camera.
    this.sunDisc = new THREE.Mesh(
      new THREE.CircleGeometry(26, 24),
      new THREE.MeshBasicMaterial({ color: 0xfff0c0, fog: false, transparent: true, opacity: 0.95 })
    );
    this.sunDisc.renderOrder = -8;
    this.root.add(this.sunDisc);

    this.moonDisc = new THREE.Mesh(
      new THREE.CircleGeometry(18, 24),
      new THREE.MeshBasicMaterial({ color: 0xdfe8ff, fog: false, transparent: true, opacity: 0.9 })
    );
    this.moonDisc.renderOrder = -8;
    this.root.add(this.moonDisc);

    // ---- Lights
    this.ambient = new THREE.AmbientLight(0xbfd4ea, 0.9);
    root.add(this.ambient);

    this.hemi = new THREE.HemisphereLight(0xcfe3ff, 0x506070, 0.8);
    root.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xfff2d8, 2.4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 220;
    this.sun.shadow.camera.left = -46;
    this.sun.shadow.camera.right = 46;
    this.sun.shadow.camera.top = 46;
    this.sun.shadow.camera.bottom = -46;
    this.sun.shadow.bias = -0.0016;
    this.sun.shadow.normalBias = 0.5;
    root.add(this.sun);
    root.add(this.sun.target);

    this.time = 0.28;      // 0 = midnight, 0.25 = sunrise, 0.5 = noon, 0.75 = sunset
    this.dayLength = 420;  // seconds for a full cycle
    this.fogColor = new THREE.Color();
    this.sunDirection = new THREE.Vector3();
    this.nightAmount = 0;
    this._camPos = new THREE.Vector3();
  }

  /// Ambient light level from 0 (deep night) to 1 (full day).
  get daylight() {
    const angle = (this.time - 0.25) * Math.PI * 2;
    const elevation = Math.sin(angle);
    return clamp(elevation * 1.6 + 0.42, 0, 1);
  }

  update(dt, camera, focus) {
    this.time = (this.time + dt / this.dayLength) % 1;

    // The sun rises in the east (+X) and sets in the west (−X).
    const angle = (this.time - 0.25) * Math.PI * 2;
    const elevation = Math.sin(angle);
    const azimuth = Math.cos(angle);
    this.sunDirection.set(azimuth * 0.75, elevation, azimuth * 0.34).normalize();

    this._camPos.copy(camera.position);
    this.dome.position.copy(this._camPos);
    this.stars.position.copy(this._camPos);
    this.stars.rotation.y = this.time * Math.PI * 2;

    this.sunDisc.position.copy(this._camPos).addScaledVector(this.sunDirection, 560);
    this.sunDisc.lookAt(this._camPos);
    this.moonDisc.position.copy(this._camPos).addScaledVector(this.sunDirection, -560);
    this.moonDisc.lookAt(this._camPos);

    const day = this.daylight;
    this.nightAmount = 1 - smoothstep(0.0, 0.34, day);

    // Sky tint: night → dawn → day → dusk → night.
    const duskOrDawn = 1 - Math.abs(day * 2 - 1);
    if (elevation > 0) {
      this.skyMaterial.color.copy(NIGHT).lerp(DAY, smoothstep(0.0, 0.55, day));
      this.skyMaterial.color.lerp(DAWN, duskOrDawn * 0.55 * smoothstep(0.05, 0.4, day));
    } else {
      this.skyMaterial.color.copy(NIGHT).lerp(DUSK, smoothstep(-0.1, 0.12, elevation) * 0.8);
      this.skyMaterial.color.lerp(DAY, smoothstep(-0.05, -0.32, elevation) * 0.0);
    }

    this.fogColor.copy(this.skyMaterial.color).multiplyScalar(0.94);

    // Light intensities follow the sun, never fully to zero, so a night scene
    // still shows shapes rather than pure black.
    this.sun.intensity = 0.15 + day * 2.5;
    this.sun.color.setRGB(1.0, lerp(0.68, 0.94, day), lerp(0.48, 0.86, day));
    this.ambient.intensity = 0.35 + day * 0.75;
    this.ambient.color.setRGB(lerp(0.42, 0.76, day), lerp(0.5, 0.85, day), lerp(0.72, 0.94, day));
    this.hemi.intensity = 0.25 + day * 0.7;

    this.starMaterial.opacity = this.nightAmount * 0.9;
    this.sunDisc.visible = elevation > -0.15;
    this.moonDisc.visible = elevation < 0.15;
    this.sunDisc.material.opacity = clamp(elevation * 3, 0, 0.95);
    this.moonDisc.material.opacity = clamp(-elevation * 3, 0, 0.85);

    // The shadow camera follows the player, or the shadows are only correct
    // near the world origin.
    const focusY = focus ? focus.y : 0;
    this.sun.target.position.set(this._camPos.x, focusY, this._camPos.z);
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDirection, 90);
    this.sun.position.y = Math.max(this.sun.position.y, this.sun.target.position.y + 20);
    this.sun.target.updateMatrixWorld();

    return this.fogColor;
  }

  dispose() {
    this.root.traverse((object) => {
      if (object.geometry) object.geometry.dispose();
      const materials = Array.isArray(object.material) ? object.material : object.material ? [object.material] : [];
      for (const material of materials) {
        if (material.map) material.map.dispose();
        material.dispose();
      }
    });
  }
}

// ------------------------------------------------------------- SNOWFALL ----
// A box of points that follows the camera. Flakes that fall out of the box are
// wrapped to the top again, so a few thousand particles cover a whole valley.
export class SnowSystem {
  constructor(root, count = 2600) {
    this.count = count;
    this.box = 90;
    this.height = 46;

    const positions = new Float32Array(count * 3);
    this.speeds = new Float32Array(count);
    this.drift = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * this.box;
      positions[i * 3 + 1] = Math.random() * this.height;
      positions[i * 3 + 2] = (Math.random() - 0.5) * this.box;
      this.speeds[i] = 0.9 + Math.random() * 2.0;
      this.drift[i * 2] = (Math.random() - 0.5) * 0.7;
      this.drift[i * 2 + 1] = (Math.random() - 0.5) * 0.7;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    this.material = new THREE.PointsMaterial({
      size: 0.34,
      map: flakeTexture(),
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      sizeAttenuation: true,
      color: 0xffffff,
      fog: true
    });

    this.points = new THREE.Points(geometry, this.material);
    this.points.frustumCulled = false;
    root.add(this.points);
    this.positions = positions;
    this.origin = new THREE.Vector3();
  }

  update(dt, camera, windStrength = 1) {
    this.origin.copy(camera.position);
    const half = this.box / 2;
    const positions = this.positions;

    for (let i = 0; i < this.count; i++) {
      const o = i * 3;
      positions[o] += (this.drift[i * 2] * 1.6 + 0.6) * windStrength * dt;
      positions[o + 1] -= this.speeds[i] * dt;
      positions[o + 2] += this.drift[i * 2 + 1] * 1.6 * windStrength * dt;

      // Wrap relative to the camera so the snowfall is always around the player.
      const rx = positions[o] - this.origin.x;
      const rz = positions[o + 2] - this.origin.z;
      if (positions[o + 1] < this.origin.y - 6) {
        positions[o + 1] = this.origin.y + this.height - 6;
      } else if (positions[o + 1] > this.origin.y + this.height) {
        positions[o + 1] = this.origin.y - 4;
      }
      if (rx < -half) positions[o] += this.box;
      else if (rx > half) positions[o] -= this.box;
      if (rz < -half) positions[o + 2] += this.box;
      else if (rz > half) positions[o + 2] -= this.box;
    }

    this.points.geometry.attributes.position.needsUpdate = true;
  }

  dispose() {
    this.points.geometry.dispose();
    this.material.dispose();
  }
}

// --------------------------------------------------------------- AURORA ----
// Faint ribbons of green light in the northern sky at night. Two thin,
// additive planes, tilted — cheap, and it sells the setting.
export class Aurora {
  constructor(root) {
    this.group = new THREE.Group();
    const geometry = new THREE.PlaneGeometry(520, 130, 1, 1);
    this.material = new THREE.MeshBasicMaterial({
      color: 0x67e0b0,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false
    });
    for (let i = 0; i < 3; i++) {
      const ribbon = new THREE.Mesh(geometry, this.material);
      ribbon.position.set(i * 40 - 40, 190 + i * 26, -430);
      ribbon.rotation.z = (i - 1) * 0.16;
      ribbon.scale.set(0.7 + i * 0.22, 0.55 + i * 0.18, 1);
      this.group.add(ribbon);
    }
    this.group.renderOrder = -7;
    root.add(this.group);
  }

  update(time, camera, nightAmount) {
    this.group.position.set(camera.position.x, 0, camera.position.z);
    this.material.opacity = nightAmount * 0.22;
    // A slow shimmer, so it does not look like a painted backdrop.
    this.group.children.forEach((ribbon, i) => {
      ribbon.rotation.y = Math.sin(time * 0.12 + i) * 0.16;
      ribbon.position.y = 190 + i * 26 + Math.sin(time * 0.3 + i * 1.7) * 5;
    });
  }

  dispose() {
    this.group.traverse((object) => {
      if (object.geometry) object.geometry.dispose();
      if (object.material) object.material.dispose();
    });
  }
}
