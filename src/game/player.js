// ============================================================================
// PLAYER — the character's state, its inventory and skills, and the body that
// walks around the valley.
//
// State and presentation are deliberately separate: PlayerState survives a
// save and a reload, PlayerBody is the group in the scene that shows it.
// ============================================================================

import * as THREE from 'three';
import { heightAt, slopeAt, WORLD, isInWater } from './terrain.js';
import { ITEMS, STARTING_INVENTORY, SPELLS, SKILLS, SKILL_KEYS } from './data.js';
import { makeHumanoid, makeFirstPersonWeapon, makeShield, animateHumanoid } from './characters.js';
import { clamp } from '../noise.js';
import { resolveCollisions } from './collision.js';
import { audio } from './audio.js';

export const EQUIP_SLOTS = ['mainhand', 'offhand', 'head', 'body', 'hands', 'feet'];

// ============================================================================
// STATE
// ============================================================================
export class PlayerState {
  constructor() {
    this.name = 'Dovahkiin';
    this.level = 1;
    this.xp = 0;
    this.gold = 25;

    this.maxHealth = 120;
    this.maxMagicka = 100;
    this.maxStamina = 110;
    this.health = this.maxHealth;
    this.magicka = this.maxMagicka;
    this.stamina = this.maxStamina;

    this.healthRegen = 0.7;
    this.magickaRegen = 3.2;
    this.staminaRegen = 13;

    this.inventory = STARTING_INVENTORY.map((entry) => ({ ...entry }));
    this.equipped = {
      mainhand: 'iron_sword',
      offhand: 'iron_shield',
      head: null,
      body: 'fur_armor',
      hands: null,
      feet: 'fur_boots'
    };
    this.selectedSpell = 'fireball';
    this.activeWeapon = 'melee'; // melee | bow | spell
    this.spellSlot = 'fireball';

    this.skills = {};
    for (const key of SKILL_KEYS) this.skills[key] = { xp: 0, level: 0, perkPoints: 0, perks: [] };
    this.skillPoints = 1;

    this.arrows = 30;
    this.sneaking = false;
    this.deaths = 0;
  }

  xpForLevel(level = this.level) {
    return Math.floor(80 * Math.pow(level, 1.35));
  }

  totalArmor() {
    let armor = 0;
    for (const slot of ['head', 'body', 'hands', 'feet', 'offhand']) {
      const id = this.equipped[slot];
      if (id && ITEMS[id] && ITEMS[id].armor) armor += ITEMS[id].armor;
    }
    return armor;
  }

  /// Damage reduction from armour, capped at 70%.
  damageReduction() {
    return Math.min(0.7, this.totalArmor() / 180);
  }

  /// Returns { level, points } describing what the gain earned.
  addXp(amount) {
    this.xp += amount;
    let gained = 0;
    while (this.xp >= this.xpForLevel()) {
      this.xp -= this.xpForLevel();
      this.level++;
      this.skillPoints += 1;
      this.maxHealth += 10;
      this.maxMagicka += 8;
      this.maxStamina += 8;
      this.health = this.maxHealth;
      this.magicka = this.maxMagicka;
      this.stamina = this.maxStamina;
      gained++;
    }
    return { level: this.level, gained };
  }

  addSkillXp(key, amount) {
    const skill = this.skills[key];
    if (!skill) return;
    skill.xp += amount;
    while (skill.xp >= 100) {
      skill.xp -= 100;
      skill.level = Math.min(100, skill.level + 1);
      skill.perkPoints += 1;
    }
  }

  hasPerk(id) {
    for (const key of SKILL_KEYS) {
      if (this.skills[key].perks.includes(id)) return true;
    }
    return false;
  }

  buyPerk(skillKey, perkId) {
    const skill = this.skills[skillKey];
    const def = SKILLS[skillKey].perks.find((p) => p.id === perkId);
    if (!def || skill.perks.includes(perkId)) return false;
    if (this.skillPoints < def.cost) return false;
    this.skillPoints -= def.cost;
    skill.perks.push(perkId);
    return true;
  }

  // ---- inventory helpers
  count(id) {
    const slot = this.inventory.find((entry) => entry.id === id);
    return slot ? slot.qty : 0;
  }

  addItem(id, qty = 1) {
    if (!ITEMS[id]) return false;
    const slot = this.inventory.find((entry) => entry.id === id);
    if (slot) slot.qty += qty;
    else this.inventory.push({ id, qty });
    return true;
  }

  removeItem(id, qty = 1) {
    const index = this.inventory.findIndex((entry) => entry.id === id);
    if (index < 0) return false;
    const slot = this.inventory[index];
    slot.qty -= qty;
    if (slot.qty <= 0) {
      this.inventory.splice(index, 1);
      // Unequip anything that has just run out.
      for (const key of EQUIP_SLOTS) if (this.equipped[key] === id) this.equipped[key] = null;
    }
    return true;
  }

  canEquip(item) {
    return !!item && (item.type === 'weapon' || item.type === 'shield' || item.type === 'armor');
  }

  equip(id) {
    const item = ITEMS[id];
    if (!this.canEquip(item)) return false;
    const slot = item.slot;
    this.equipped[slot] = id;
    if (item.kind === 'sword' || item.kind === 'axe') this.activeWeapon = 'melee';
    if (item.kind === 'bow') this.activeWeapon = 'bow';
    return true;
  }

  unequip(slot) {
    this.equipped[slot] = null;
  }

  /// Weapon damage including the one-handed perk, for the HUD and combat.
  weaponDamage() {
    const id = this.equipped.mainhand;
    const item = id ? ITEMS[id] : null;
    let dmg = item ? item.dmg : 6;
    if (this.hasPerk('oh1') && item && (item.kind === 'sword' || item.kind === 'axe')) dmg *= 1.2;
    if (this.hasPerk('ar1') && item && item.kind === 'bow') dmg *= 1.25;
    return Math.round(dmg);
  }

  equippedName() {
    const id = this.equipped.mainhand;
    return id && ITEMS[id] ? ITEMS[id].name : 'Unarmed';
  }

  toJSON() {
    return JSON.parse(JSON.stringify({
      level: this.level, xp: this.xp, gold: this.gold,
      maxHealth: this.maxHealth, maxMagicka: this.maxMagicka, maxStamina: this.maxStamina,
      health: this.health, magicka: this.magicka, stamina: this.stamina,
      inventory: this.inventory, equipped: this.equipped, selectedSpell: this.selectedSpell,
      activeWeapon: this.activeWeapon, skills: this.skills, skillPoints: this.skillPoints,
      arrows: this.arrows, deaths: this.deaths
    }));
  }

  static fromJSON(data) {
    const state = new PlayerState();
    Object.assign(state, data);
    return state;
  }
}

// ============================================================================
// BODY — movement, camera, and the arm that swings.
// ============================================================================
export class PlayerBody {
  constructor(root, camera, state) {
    this.root = root;
    this.camera = camera;
    this.state = state;

    this.position = new THREE.Vector3(0, 0, 26);
    this.velocity = new THREE.Vector3();
    this.yaw = Math.PI;       // facing north, into the village
    this.pitch = 0;
    this.onGround = true;
    this.thirdPerson = false;
    this.cameraDistance = 4.6;

    this.height = 1.75;
    this.eyeHeight = 1.62;
    this.radius = 0.4;

    this.phase = 0;
    this.bobPhase = 0;
    this.bob = 0;

    this.attackCooldown = 0;
    this.attackTimer = 0;
    this.swingSide = 1;
    this.blocking = false;
    this.blockRaise = 0;
    this.drawTimer = 0;
    this.castTimer = 0;

    this.targetLookYaw = 0;
    this.lastFootstep = 0;
    this.inWater = false;
    this.exhausted = false;
    this.hurtSoundTimer = 0;

    this.buildViewmodel();
    this.buildThirdPersonModel();
    this.snapToGround();
  }

  // The first-person arms live on the camera, so they move with the view.
  buildViewmodel() {
    this.viewmodel = new THREE.Group();
    this.viewmodel.position.set(0.34, -0.36, -0.62);
    this.camera.add(this.viewmodel);

    this.fpWeaponHolder = new THREE.Group();
    this.viewmodel.add(this.fpWeaponHolder);

    this.fpShieldHolder = new THREE.Group();
    this.fpShieldHolder.position.set(-0.42, -0.1, -0.1);
    this.fpShieldHolder.rotation.set(0.15, 0.5, 0.1);
    this.fpShieldHolder.scale.setScalar(0.85);
    this.fpShieldHolder.add(makeShield());
    this.viewmodel.add(this.fpShieldHolder);

    // The hand's glow for spellcasting.
    this.castGlow = new THREE.Mesh(
      new THREE.SphereGeometry(0.13, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xff9a3c, transparent: true, opacity: 0 })
    );
    this.castGlow.position.set(-0.12, -0.02, -0.16);
    this.viewmodel.add(this.castGlow);

    this.refreshViewmodel();
  }

  refreshViewmodel() {
    // Clear the previous weapon.
    this.fpWeaponHolder.clear();
    const kind = this.state.activeWeapon === 'melee'
      ? (ITEMS[this.state.equipped.mainhand]?.kind === 'axe' ? 'axe' : ITEMS[this.state.equipped.mainhand]?.kind ?? 'sword')
      : this.state.activeWeapon === 'bow' ? 'bow' : 'spell';
    const weapon = makeFirstPersonWeapon(kind);
    if (kind === 'spell') {
      weapon.position.set(0.1, 0.05, -0.02);
      weapon.rotation.set(-0.3, 0.4, 0.2);
    }
    this.fpWeaponHolder.add(weapon);
    this.fpShieldHolder.visible = this.state.equipped.offhand && this.state.activeWeapon === 'melee';
  }

  /// Sets the spell glow colour from the selected spell.
  setSpellColor(hex) {
    this.castGlow.material.color.setHex(hex);
  }

  buildThirdPersonModel() {
    const { group, body, parts } = makeHumanoid({
      tunic: 0x4a4a52,
      armour: 0x767a80,
      cloak: 0x2e3a4a,
      hair: 0x6a5540,
      beard: 0x6a5540,
      helmet: true,
      weapon: 'sword',
      armed: true
    });
    this.thirdModel = group;
    this.thirdParts = parts;
    this.thirdBody = body;
    this.thirdModel.visible = false;
    this.root.add(this.thirdModel);
  }

  snapToGround() {
    this.position.y = heightAt(this.position.x, this.position.z);
    this.onGround = true;
  }

  get eyePosition() {
    return _eye.set(
      this.position.x,
      this.position.y + this.eyeHeight,
      this.position.z
    );
  }

  /// The point the player is looking at, `distance` ahead.
  aimPoint(distance, out = new THREE.Vector3()) {
    const dir = this.lookDirection(_dir);
    return out.copy(this.eyePosition).addScaledVector(dir, distance);
  }

  lookDirection(out = new THREE.Vector3()) {
    const cp = Math.cos(this.pitch);
    return out.set(
      Math.sin(this.yaw) * cp,
      Math.sin(this.pitch),
      Math.cos(this.yaw) * cp
    ).normalize();
  }

  forwardFlat(out = new THREE.Vector3()) {
    return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)).normalize();
  }

  rightFlat(out = new THREE.Vector3()) {
    // The camera looks along (sin yaw, cos yaw); its right-hand side is the
    // opposite of (cos yaw, -sin yaw).
    return out.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw)).normalize();
  }

  // ------------------------------------------------------------ UPDATE ----
  /// `intent` is already normalised: { moveX, moveY, sprint, jump, attack,
  /// block, interact, sneak }. Gameplay never asks where those came from.
  update(dt, intent) {
    const state = this.state;

    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.attackTimer = Math.max(0, this.attackTimer - dt);
    this.drawTimer = Math.max(0, this.drawTimer - dt);
    this.castTimer = Math.max(0, this.castTimer - dt);
    this.hurtSoundTimer = Math.max(0, this.hurtSoundTimer - dt);

    this.inWater = isInWater(this.position.x, this.position.z, this.position.y);

    // ---- movement
    const forward = this.forwardFlat(_fwd);
    const right = this.rightFlat(_right);

    let wishX = 0;
    let wishZ = 0;
    if (Math.abs(intent.moveX) > 0.001 || Math.abs(intent.moveY) > 0.001) {
      wishX = forward.x * intent.moveY + right.x * intent.moveX;
      wishZ = forward.z * intent.moveY + right.z * intent.moveX;
      const len = Math.hypot(wishX, wishZ);
      if (len > 0.0001) {
        wishX /= len;
        wishZ /= len;
      }
    }

    const wantsSprint = intent.sprint && state.stamina > 2 && !this.exhausted && !this.blocking;
    if (state.stamina <= 0.5) this.exhausted = true;
    if (state.stamina > 25) this.exhausted = false;

    let speed = state.sneaking ? 2.4 : 5.2;
    if (wantsSprint) speed = 9.2;
    if (this.blocking) speed = 2.2;
    if (this.inWater) speed *= 0.55;

    const targetVX = wishX * speed;
    const targetVZ = wishZ * speed;
    const accel = this.onGround ? 14 : 3.5;
    this.velocity.x += (targetVX - this.velocity.x) * Math.min(1, accel * dt);
    this.velocity.z += (targetVZ - this.velocity.z) * Math.min(1, accel * dt);

    // ---- stamina
    if (wantsSprint && (wishX || wishZ)) {
      state.stamina -= 18 * dt;
    } else {
      state.stamina += state.staminaRegen * dt * (this.blocking ? 0.4 : 1);
      if (this.attackTimer > 0) state.stamina -= 2 * dt;
    }
    state.stamina = clamp(state.stamina, 0, state.maxStamina);

    // ---- jumping and gravity
    if (intent.jump && this.onGround && state.stamina > 8) {
      this.velocity.y = 6.4;
      this.onGround = false;
      state.stamina -= 8;
      audio.play('swing');
    }
    this.velocity.y -= 20 * dt;

    // ---- integrate
    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.z * dt;
    this.position.y += this.velocity.y * dt;

    // World bounds, and keep the player out of the deepest river.
    const limit = WORLD.half - 6;
    this.position.x = clamp(this.position.x, -limit, limit);
    this.position.z = clamp(this.position.z, -limit, limit);
    resolveCollisions(this.position, this.radius);

    const ground = heightAt(this.position.x, this.position.z);

    // Cliff faces are walls: refuse a step onto ground far above the feet.
    if (this.onGround) {
      const ahead = heightAt(this.position.x + this.velocity.x * 0.15, this.position.z + this.velocity.z * 0.15);
      if (ahead - ground > 1.6) {
        this.position.x -= this.velocity.x * dt;
        this.position.z -= this.velocity.z * dt;
        this.velocity.x *= 0.2;
        this.velocity.z *= 0.2;
      }
    }

    if (this.position.y <= ground) {
      if (!this.onGround && this.velocity.y < -7) {
        audio.play('step');
        if (this.velocity.y < -14) {
          // A hard landing costs a little health.
          this.hurt(Math.round((-this.velocity.y - 14) * 2.2), true);
        }
      }
      this.position.y = ground;
      this.velocity.y = 0;
      this.onGround = true;
    } else {
      this.onGround = false;
    }

    // Swimming: float at the surface rather than sink through the bed. The
    // player counts as standing on the water, so a jump still works.
    if (this.inWater && this.position.y < WORLD.waterLevel - 0.8) {
      this.position.y = WORLD.waterLevel - 0.8;
      this.velocity.y = Math.max(0, this.velocity.y);
      this.onGround = true;
    }

    // ---- block and attack timers
    const wantsBlock = intent.block && state.equipped.offhand != null && state.activeWeapon === 'melee' && this.attackTimer <= 0;
    this.blocking = wantsBlock;
    this.blockRaise += ((wantsBlock ? 1 : 0) - this.blockRaise) * Math.min(1, 12 * dt);

    // ---- head bob and footsteps
    const planarSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (this.onGround && planarSpeed > 0.4) {
      this.phase += dt * (3.2 + planarSpeed * 0.72);
      this.bobPhase += dt * planarSpeed * 1.15;
      this.lastFootstep += dt;
      const stride = wantsSprint ? 0.28 : 0.44;
      if (this.lastFootstep > stride) {
        this.lastFootstep = 0;
        audio.play('step');
      }
    } else {
      this.phase += dt * 1.1;
      this.bobPhase += dt * 0.8;
    }
    const bobTarget = this.onGround && planarSpeed > 0.4 ? Math.min(0.055, planarSpeed * 0.007) : 0;
    this.bob += (bobTarget - this.bob) * Math.min(1, 8 * dt);

    // ---- viewmodel sway: the arms lag behind the walk.
    this.updateViewmodel(dt, planarSpeed, intent);

    // ---- camera
    this.updateCamera(dt);
    this.updateThirdPerson(dt, planarSpeed);

    // ---- regeneration
    state.health = clamp(state.health + state.healthRegen * dt, 0, state.maxHealth);
    const magickaRate = state.magickaRegen * (state.hasPerk('re2') ? 1.4 : 1);
    state.magicka = clamp(state.magicka + magickaRate * dt * (this.castTimer > 0 ? 0.25 : 1), 0, state.maxMagicka);
  }

  updateViewmodel(dt, planarSpeed, intent) {
    const sway = Math.sin(this.bobPhase * 2) * 0.012;
    const swayX = Math.cos(this.bobPhase) * 0.018;
    const base = state_weaponOffset(this.state);

    // Attack animation: a fast arc that returns to rest.
    let swingPos = 0;
    let swingRot = 0;
    if (this.attackTimer > 0) {
      const t = 1 - this.attackTimer / 0.42; // 0 → 1 over the swing
      const arc = Math.sin(t * Math.PI);
      swingPos = -arc * 0.18;
      swingRot = arc * 1.9 * this.swingSide;
    }

    // Drawing a bow pulls the arm back.
    let draw = 0;
    if (this.state.activeWeapon === 'bow' && intent.attack) draw = 1;

    this.viewmodel.position.x = 0.34 + swayX + draw * -0.1;
    this.viewmodel.position.y = -0.36 + sway - this.bob * 0.6 - draw * 0.04;
    this.viewmodel.position.z = -0.62 + swingPos + (this.blockRaise * 0.06);

    this.fpWeaponHolder.rotation.set(
      -0.1 + swingRot * 0.25 + draw * 0.1,
      swingRot,
      -0.15 + swingRot * 0.4
    );
    this.fpWeaponHolder.position.set(base.x, base.y, base.z);

    // The shield comes up to cover the chest while blocking.
    this.fpShieldHolder.position.set(
      -0.14 + this.blockRaise * -0.16,
      -0.3 + this.blockRaise * 0.22 + sway,
      -0.28 + this.blockRaise * -0.24
    );
    this.fpShieldHolder.rotation.set(
      0.15 - this.blockRaise * 0.2,
      0.5 - this.blockRaise * 0.9,
      0.1 + this.blockRaise * 0.1
    );

    // Spell glow.
    const casting = this.castTimer > 0;
    const glowTarget = casting ? 0.9 : (this.state.activeWeapon === 'spell' ? 0.45 : 0);
    this.castGlow.material.opacity += (glowTarget - this.castGlow.material.opacity) * Math.min(1, 10 * dt);
    this.castGlow.scale.setScalar(casting ? 1.4 + Math.sin(performance.now() * 0.02) * 0.2 : 1);
    this.castGlow.position.set(0.06, 0.02, -0.12);
  }

  updateCamera() {
    const eye = this.position.y + this.eyeHeight - this.bob;
    const shake = this.velocity.y < -1 ? 0 : 0;

    if (this.thirdPerson) {
      // The camera orbits behind the character, pulled in if it would clip
      // the ground.
      const dir = this.lookDirection(_dir);
      const target = _camTarget.set(
        this.position.x,
        this.position.y + this.eyeHeight + 0.35,
        this.position.z
      );
      let distance = this.cameraDistance;
      const behind = _camBack.copy(target).addScaledVector(dir, -distance);
      const groundY = heightAt(behind.x, behind.z) + 0.6;
      if (behind.y < groundY) {
        // Shorten the boom until it clears the ground.
        distance = Math.max(1.2, distance - (groundY - behind.y) * 1.5);
      }
      this.camera.position.copy(target).addScaledVector(dir, -distance);
      this.camera.position.y += shake;
      this.camera.lookAt(target);
      this.camera.rotation.z = 0;
    } else {
      this.camera.position.set(this.position.x, eye, this.position.z);
      this.camera.rotation.set(0, 0, 0);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.y = this.yaw + Math.PI;
      this.camera.rotation.x = this.pitch;
      // A subtle lean into a sprint.
      this.camera.rotation.z = 0;
    }

    // The first-person arms are hidden in third person.
    this.viewmodel.visible = !this.thirdPerson;
  }

  updateThirdPerson(dt, planarSpeed) {
    this.thirdModel.visible = this.thirdPerson;
    if (!this.thirdPerson) return;

    this.thirdModel.position.copy(this.position);
    this.thirdModel.rotation.y = this.yaw;
    animateHumanoid(this.thirdParts, this.phase, planarSpeed * 0.32, this.attackTimer > 0 ? 1.2 : 0);
  }

  // ------------------------------------------------------------- ACTIONS ---
  /// Starts a melee swing. Returns true if one actually began.
  startAttack() {
    if (this.attackCooldown > 0 || this.state.stamina < 4) return false;
    this.attackCooldown = 0.42;
    this.attackTimer = 0.42;
    this.swingSide *= -1;
    this.state.stamina -= this.state.hasPerk('oh2') ? 9 : 12;
    audio.play('swing');
    return true;
  }

  /// Takes damage, with armour and (optionally) a shield in the way.
  /// Returns the amount actually taken.
  hurt(amount, ignoreArmor = false, fromDirection = null) {
    const state = this.state;
    let damage = amount;
    if (!ignoreArmor) damage *= 1 - state.damageReduction();

    // A raised shield blocks most of a frontal blow.
    if (this.blocking && fromDirection) {
      const facing = this.forwardFlat(_fwd);
      const toSource = _attackDir.copy(fromDirection).setY(0).normalize();
      const dot = facing.dot(toSource);
      if (dot > 0.25) {
        // The source is in front: block it.
        damage *= 0.18;
        audio.play('block');
        state.stamina = clamp(state.stamina - 12, 0, state.maxStamina);
        state.addSkillXp('onehanded', 2);
      }
    }

    // The Ward perk lets a raised shield turn aside fire and frost as well.
    if (ignoreArmor && this.blocking && state.hasPerk('re3')) damage *= 0.5;

    state.health -= damage;
    // Dragonfire hurts every frame; the cry is rate-limited so it is not a buzz.
    if (damage > 0.5 && this.hurtSoundTimer <= 0) {
      audio.play('hurt');
      this.hurtSoundTimer = 0.3;
    }
    return damage;
  }

  heal(amount) {
    this.state.health = clamp(this.state.health + amount, 0, this.state.maxHealth);
  }

  setThirdPerson(on) {
    this.thirdPerson = on;
  }

  dispose() {
    // The third-person model lives in the scene graph and is disposed with it;
    // the viewmodel is parented to the camera, which outlives the scene.
    this.camera.remove(this.viewmodel);
    this.viewmodel.traverse((object) => {
      if (object.geometry) object.geometry.dispose();
      const materials = Array.isArray(object.material) ? object.material : object.material ? [object.material] : [];
      for (const mat of materials) mat.dispose();
    });
  }
}

function state_weaponOffset(state) {
  if (state.activeWeapon === 'bow') return { x: 0.05, y: -0.02, z: 0.02 };
  if (state.activeWeapon === 'spell') return { x: -0.1, y: 0.02, z: 0.06 };
  return { x: 0, y: 0, z: 0 };
}

const _eye = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _camBack = new THREE.Vector3();
const _attackDir = new THREE.Vector3();
