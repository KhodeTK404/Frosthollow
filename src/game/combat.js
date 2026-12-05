// ============================================================================
// COMBAT — projectiles, explosions, floating damage, and loot on the ground.
//
// Nothing here is a physics engine: projectiles are points moving in a
// straight line with a radius test against enemy centres, and effects are
// sprite pools that are reused. That is exactly as much simulation as an
// arcade RPG needs.
// ============================================================================

import * as THREE from 'three';
import { glowTexture } from '../textures.js';
import { heightAt } from './terrain.js';
import { ITEMS } from './data.js';
import { audio } from './audio.js';

// ---------------------------------------------------------------- POOL -----
/// A fixed set of sprites, reused. Never allocate a sprite in update().
export class SpritePool {
  constructor(root, count, { color = 0xffffff, size = 0.6, blending = THREE.AdditiveBlending, opacity = 1 } = {}) {
    this.items = [];
    this.next = 0;
    const map = glowTexture();
    for (let i = 0; i < count; i++) {
      const material = new THREE.SpriteMaterial({
        map,
        color,
        transparent: true,
        opacity: 0,
        blending,
        depthWrite: false,
        sizeAttenuation: true
      });
      const sprite = new THREE.Sprite(material);
      sprite.visible = false;
      sprite.scale.setScalar(size);
      root.add(sprite);
      this.items.push({ sprite, life: 0, maxLife: 1, velocity: new THREE.Vector3(), gravity: 0, spin: 0 });
    }
  }

  spawn(x, y, z, { color, size = 0.6, life = 0.5, vx = 0, vy = 0, vz = 0, gravity = 0 } = {}) {
    const item = this.items[this.next];
    this.next = (this.next + 1) % this.items.length;
    item.sprite.position.set(x, y, z);
    item.sprite.visible = true;
    item.sprite.scale.setScalar(size);
    item.sprite.material.opacity = 1;
    if (color !== undefined) item.sprite.material.color.setHex(color);
    item.velocity.set(vx, vy, vz);
    item.life = 0;
    item.maxLife = life;
    item.gravity = gravity;
    item.baseSize = size;
    return item;
  }

  update(dt) {
    for (const item of this.items) {
      if (!item.sprite.visible) continue;
      item.life += dt;
      const t = item.life / item.maxLife;
      if (t >= 1) {
        item.sprite.visible = false;
        continue;
      }
      item.velocity.y -= item.gravity * dt;
      item.sprite.position.addScaledVector(item.velocity, dt);
      item.sprite.material.opacity = 1 - t;
      item.sprite.scale.setScalar(item.baseSize * (0.4 + t * 0.9));
    }
  }

  dispose() {
    for (const item of this.items) item.sprite.material.dispose();
  }
}

// ----------------------------------------------------------- PROJECTILES ---
export class Projectile {
  constructor(root, { x, y, z, dir, speed, damage, color, life = 3, radius = 0.5, kind = 'spell', owner = 'player' }) {
    this.position = new THREE.Vector3(x, y, z);
    this.direction = dir.clone().normalize();
    this.speed = speed;
    this.damage = damage;
    this.kind = kind;
    this.owner = owner;
    this.life = life;
    this.radius = radius;
    this.dead = false;

    this.mesh = new THREE.Group();
    // An arrow is a thin shaft pointing along +Z (the way Object3D.lookAt
    // aims); everything else is a glowing orb.
    let coreGeometry;
    if (kind === 'arrow') {
      coreGeometry = new THREE.CylinderGeometry(0.022, 0.022, 0.9, 5);
      coreGeometry.rotateX(Math.PI / 2);
    } else {
      coreGeometry = new THREE.SphereGeometry(radius * 0.55, 8, 6);
    }
    const core = new THREE.Mesh(coreGeometry, new THREE.MeshBasicMaterial({ color }));
    this.mesh.add(core);

    // A trailing glow, scaled up, so the projectile reads at distance.
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(),
      color,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    glow.scale.setScalar(radius * 4.5);
    this.mesh.add(glow);

    this.mesh.position.copy(this.position);
    root.add(this.mesh);
    this.root = root;
  }

  update(dt) {
    if (this.dead) return;
    this.life -= dt;
    if (this.life <= 0) {
      this.dead = true;
      return;
    }
    this.position.addScaledVector(this.direction, this.speed * dt);
    this.mesh.position.copy(this.position);

    // Gravity for arrows; spells fly straight.
    if (this.kind === 'arrow') {
      this.direction.y -= 9.8 * dt * 0.35;
      this.direction.normalize();
      this.mesh.lookAt(_tmp.copy(this.position).add(this.direction));
    }

    if (this.position.y < heightAt(this.position.x, this.position.z)) {
      this.dead = true;
      this.hitGround = true;
    }
  }

  dispose() {
    this.root.remove(this.mesh);
    this.mesh.traverse((object) => {
      if (object.geometry) object.geometry.dispose();
      if (object.material) object.material.dispose();
    });
  }
}

const _tmp = new THREE.Vector3();

// --------------------------------------------------------------- EFFECTS ---
/// Owns all the short-lived visuals: fire, frost, blood, sparks, breath and
/// arrows in flight.
export class Effects {
  constructor(root) {
    this.root = root;
    this.fire = new SpritePool(root, 70, { color: 0xff7a1f });
    this.frost = new SpritePool(root, 50, { color: 0x8fd3f4 });
    this.blood = new SpritePool(root, 60, { color: 0xa02020, blending: THREE.NormalBlending });
    this.spark = new SpritePool(root, 40, { color: 0xffd27a });
    this.heal = new SpritePool(root, 30, { color: 0x8ef09a });
    this.breath = new SpritePool(root, 80, { color: 0xff6a1a });
    this.projectiles = [];
  }

  burst(pool, x, y, z, count, spread = 2.2, opts = {}) {
    for (let i = 0; i < count; i++) {
      pool.spawn(x, y, z, {
        vx: (Math.random() - 0.5) * spread,
        vy: Math.random() * spread * 0.8,
        vz: (Math.random() - 0.5) * spread,
        gravity: opts.gravity ?? 6,
        size: opts.size ?? 0.5 + Math.random() * 0.5,
        life: opts.life ?? 0.4 + Math.random() * 0.4,
        color: opts.color
      });
    }
  }

  hitSpark(x, y, z) {
    this.burst(this.spark, x, y, z, 5, 3.4, { life: 0.28, size: 0.34 });
    this.burst(this.blood, x, y, z, 4, 2.6, { life: 0.45, size: 0.4, gravity: 8 });
  }

  fireBurst(x, y, z) {
    this.burst(this.fire, x, y, z, 22, 6.5, { life: 0.7, size: 1.5, gravity: 2 });
  }

  frostBurst(x, y, z) {
    this.burst(this.frost, x, y, z, 14, 4.5, { life: 0.6, size: 0.9, gravity: 3 });
  }

  healBurst(x, y, z) {
    this.burst(this.heal, x, y, z, 12, 1.8, { life: 0.9, size: 0.7, gravity: -1.6 });
  }

  dragonBreath(x, y, z, dx, dz) {
    for (let i = 0; i < 3; i++) {
      this.breath.spawn(x, y, z, {
        vx: dx * (14 + Math.random() * 6) + (Math.random() - 0.5) * 3,
        vy: (Math.random() - 0.4) * 2.5,
        vz: dz * (14 + Math.random() * 6) + (Math.random() - 0.5) * 3,
        gravity: 1.4,
        size: 2.0 + Math.random() * 1.6,
        life: 0.85
      });
    }
  }

  addProjectile(config) {
    const projectile = new Projectile(this.root, config);
    this.projectiles.push(projectile);
    return projectile;
  }

  update(dt) {
    this.fire.update(dt);
    this.frost.update(dt);
    this.blood.update(dt);
    this.spark.update(dt);
    this.heal.update(dt);
    this.breath.update(dt);

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const projectile = this.projectiles[i];
      projectile.update(dt);
      if (projectile.dead) {
        // A shot that struck the ground, rather than an enemy, ends here.
        if (projectile.hitGround) this.onGroundHit?.(projectile);
        projectile.dispose();
        this.projectiles.splice(i, 1);
      }
    }
  }

  dispose() {
    this.fire.dispose();
    this.frost.dispose();
    this.blood.dispose();
    this.spark.dispose();
    this.heal.dispose();
    this.breath.dispose();
    for (const projectile of this.projectiles) projectile.dispose();
    this.projectiles.length = 0;
  }
}

// ------------------------------------------------------------------ LOOT ---
/// An item lying on the ground, bobbing and spinning, that can be picked up
/// with the interact key.
export class GroundItem {
  constructor(id, qty, x, y, z, gold = 0) {
    this.id = id;
    this.qty = qty;
    this.gold = gold;
    this.position = new THREE.Vector3(x, y, z);
    this.group = new THREE.Group();
    this.group.position.set(x, y + 0.45, z);
    this.taken = false;
    this.phase = Math.random() * 6.28;
    this.build();
  }

  build() {
    const item = ITEMS[this.id];
    let color = 0xc9a227;
    if (item) {
      if (item.type === 'potion') color = 0xc03a3a;
      else if (item.type === 'weapon' || item.type === 'armor' || item.type === 'shield') color = 0x9aa4b0;
      else if (item.type === 'misc') color = 0xd6b06a;
    }

    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.19, 0),
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.55, roughness: 0.4, metalness: 0.4 })
    );
    this.core = core;
    this.group.add(core);

    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(),
      color,
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    halo.scale.setScalar(1.1);
    this.group.add(halo);
  }

  update(dt, time) {
    this.phase += dt;
    this.group.rotation.y += dt * 1.4;
    this.group.position.y = this.position.y + 0.42 + Math.sin(time * 2 + this.phase) * 0.1;
  }

  label() {
    if (this.gold > 0) return `${this.gold} gold`;
    const item = ITEMS[this.id];
    const name = item ? item.name : this.id;
    return this.qty > 1 ? `${name} (${this.qty})` : name;
  }
}

// ----------------------------------------------------------------- CHEST ---
/// A wooden chest with an iron band. Opens once; the contents are rolled when
/// it is first opened, so a chest cannot be farmed.
export class Chest {
  constructor(chestId, x, y, z, yaw = 0, items = []) {
    this.id = chestId;
    this.items = items;
    this.opened = false;
    this.position = new THREE.Vector3(x, y, z);
    this.group = new THREE.Group();
    this.group.position.set(x, y, z);
    this.group.rotation.y = yaw;
    this.build();
  }

  build() {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x4a3420, roughness: 0.85 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x5a6068, metalness: 0.7, roughness: 0.45 });

    const base = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.62, 0.7), woodMat);
    base.position.y = 0.31;
    base.castShadow = true;
    base.receiveShadow = true;
    this.group.add(base);

    // The lid pivots at its back edge so opening is one rotation.
    this.lid = new THREE.Group();
    this.lid.position.set(0, 0.62, -0.35);
    this.group.add(this.lid);

    const lidMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 1.0, 8, 1, false, 0, Math.PI), woodMat);
    lidMesh.rotation.z = Math.PI / 2;
    lidMesh.position.set(0, 0, 0.35);
    lidMesh.castShadow = true;
    this.lid.add(lidMesh);

    for (const x of [-0.36, 0.36]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.66, 0.74), ironMat);
      band.position.set(x, 0.33, 0);
      this.group.add(band);
    }
    const lock = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.2, 0.1), ironMat);
    lock.position.set(0, 0.5, 0.36);
    this.group.add(lock);

    // A faint glow so a chest is findable in a dark barrow.
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(),
      color: 0xc9a227,
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    this.glow.scale.setScalar(1.6);
    this.glow.position.y = 0.6;
    this.group.add(this.glow);
  }

  open() {
    if (this.opened) return [];
    this.opened = true;
    this.glow.visible = false;
    audio.play('pickup');
    return this.items;
  }

  update(dt) {
    if (this.opened && this.lid.rotation.x > -1.9) {
      this.lid.rotation.x -= dt * 4.5;
    }
    if (this.glow.visible) {
      this.glow.material.opacity = 0.25 + Math.sin(performance.now() * 0.003) * 0.12;
    }
  }
}
