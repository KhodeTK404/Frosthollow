// ============================================================================
// ENEMIES — wolves, bandits, draugr, and the dragon.
//
// One class with a small state machine covers all four: patrol → chase →
// attack → flee. Each type differs by stats, model and a couple of behaviour
// flags, not by a separate implementation. That keeps the AI readable and the
// boss from becoming a second, unmaintainable codebase.
// ============================================================================

import * as THREE from 'three';
import { heightAt, WORLD, slopeAt } from './terrain.js';
import { ENEMY_DEFS } from './data.js';
import { makeHumanoid, makeWolf, makeDragon, animateHumanoid, animateWolf, animateDragon } from './characters.js';
import { clamp, mulberry32 } from '../noise.js';
import { resolveCollisions } from './collision.js';
import { audio } from './audio.js';

let enemyIdCounter = 0;

// --------------------------------------------------------------- ENEMY -----
export class Enemy {
  constructor(type, x, z, { homeRadius = 12, patrol = true, elite = false } = {}) {
    this.id = ++enemyIdCounter;
    this.type = type;
    this.def = ENEMY_DEFS[type];
    this.name = this.def.name;
    this.elite = elite;

    const healthScale = elite ? 1.7 : 1;
    this.maxHealth = Math.round(this.def.health * healthScale);
    this.health = this.maxHealth;
    this.damage = Math.round(this.def.damage * (elite ? 1.35 : 1));

    this.position = new THREE.Vector3(x, heightAt(x, z), z);
    this.homeX = x;
    this.homeZ = z;
    this.homeRadius = homeRadius;
    this.patrol = patrol;

    this.velocity = new THREE.Vector3();
    this.yaw = Math.random() * Math.PI * 2;
    this.state = 'patrol';      // patrol | chase | attack | flee | dead
    this.stateTimer = 0;
    this.attackCooldown = 0;
    this.attackWindup = 0;
    this.phase = Math.random() * 10;
    this.hurtFlash = 0;
    this.staggerTimer = 0;
    this.slowTimer = 0;
    this.dead = false;
    this.deathTimer = 0;
    this.alerted = false;
    this.aggroTimer = 0;
    this.blockTimer = 0;
    this.airborne = false;
    this.strikeIn = 0;
    this.tinted = false;
    this.breathTimer = 0;

    // Patrol target.
    this.patrolTarget = new THREE.Vector2(x, z);
    this.patrolWait = Math.random() * 3;

    this.build();
  }

  build() {
    if (this.type === 'wolf') {
      const model = makeWolf();
      this.model = model.group;
      this.body = model.body;
      this.parts = model.parts;
      this.model.scale.setScalar(this.elite ? 1.25 : 1);
    } else if (this.type === 'dragon') {
      const model = makeDragon();
      this.model = model.group;
      this.body = model.body;
      this.parts = model.parts;
      this.model.scale.setScalar(1.0);
    } else {
      const isDraugr = this.type === 'draugr';
      const model = makeHumanoid({
        tunic: isDraugr ? 0x3a3f36 : 0x6a4a3a,
        armour: isDraugr ? 0x5a6058 : (this.elite ? 0x7a7a82 : 0x4a4038),
        skin: isDraugr ? 0x8a9a8a : 0xc9a07a,
        hair: isDraugr ? 0x2a2a26 : 0x4a3a28,
        beard: isDraugr ? 0x2a2a26 : 0x4a3a28,
        undead: isDraugr,
        helmet: isDraugr,
        weapon: isDraugr ? 'axe' : (this.elite ? 'axe' : 'sword'),
        scale: this.elite ? 1.15 : 1
      });
      this.model = model.group;
      this.body = model.body;
      this.parts = model.parts;
    }

    this.model.position.copy(this.position);
    this.model.traverse((object) => {
      if (!object.isMesh) return;
      object.castShadow = true;
      // Humanoid materials come from a shared cache; tinting one on a hit
      // would redden every villager and bandit in the valley. Each enemy gets
      // its own copies.
      object.material = object.material.clone();
      if (object.material.color) object.userData.baseColor = object.material.color.clone();
    });
  }

  get isDragon() {
    return this.type === 'dragon';
  }

  /// Distance to the player, in the horizontal plane.
  distanceTo(player) {
    return Math.hypot(player.position.x - this.position.x, player.position.z - this.position.z);
  }

  // -------------------------------------------------------------- UPDATE ---
  update(dt, player, ctx) {
    if (this.dead) {
      this.deathTimer += dt;
      if (this.isDragon) {
        // The dragon drops out of the sky and lies where it lands.
        this.fallSpeed = Math.min(30, (this.fallSpeed ?? 0) + 24 * dt);
        const ground = heightAt(this.position.x, this.position.z);
        this.model.position.y = Math.max(ground, this.model.position.y - this.fallSpeed * dt);
        this.model.rotation.x = Math.min(0.5, this.model.rotation.x + dt * 0.4);
      } else {
        // Topple onto the side, lie a moment, then sink away.
        this.model.rotation.z = Math.min(Math.PI / 2, this.model.rotation.z + dt * 4);
        if (this.deathTimer > 3) this.model.position.y -= dt * 0.6;
      }
      return;
    }

    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.attackWindup = Math.max(0, this.attackWindup - dt);
    // A blow lands a moment after the wind-up begins. Counted down here, in
    // game time, so it pauses with the game and dies with its owner.
    if (this.strikeIn > 0) {
      this.strikeIn -= dt;
      if (this.strikeIn <= 0) this.resolveStrike(player, ctx);
    }
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 4);
    this.staggerTimer = Math.max(0, this.staggerTimer - dt);
    this.slowTimer = Math.max(0, this.slowTimer - dt);
    this.blockTimer = Math.max(0, this.blockTimer - dt);
    this.aggroTimer = Math.max(0, this.aggroTimer - dt);

    const dist = this.distanceTo(player);
    const def = this.def;
    const detectRange = def.detect * (player.state.sneaking ? 0.5 : 1) * (player.state.hasPerk('sn1') ? 0.65 : 1);

    if (this.isDragon) {
      this.updateDragon(dt, player, ctx, dist, detectRange);
      return;
    }

    // ---- state selection
    const healthFraction = this.health / this.maxHealth;
    const canFlee = healthFraction < def.fleeBelow && this.state !== 'flee' && this.aggroTimer > 0;

    if (this.state !== 'dead' && canFlee) {
      this.state = 'flee';
      this.stateTimer = 4 + Math.random() * 2;
    }

    if (this.state === 'patrol' && dist < detectRange) {
      this.state = 'chase';
      this.alert();
    }

    if ((this.state === 'chase' || this.state === 'attack' || this.state === 'flee') && dist > detectRange * 1.75) {
      this.state = 'patrol';
      this.aggroTimer = 0;
    }

    if (this.state === 'flee') {
      this.stateTimer -= dt;
      if (this.stateTimer <= 0 || dist > 34) {
        this.state = 'patrol';
        this.aggroTimer = 0;
        // A fleeing enemy recovers a little, so it is not a free kill later.
        this.health = Math.min(this.maxHealth, this.health + this.maxHealth * 0.25);
      }
    }

    if (this.state === 'chase' && dist <= def.attackRange) {
      this.state = 'attack';
    } else if (this.state === 'attack' && dist > def.attackRange * 1.25) {
      this.state = 'chase';
    }

    // ---- movement per state
    let moveSpeed = 0;

    if (this.staggerTimer > 0) {
      // Staggered: no movement, no attack.
      moveSpeed = 0;
    } else if (this.state === 'patrol') {
      this.updatePatrol(dt);
      moveSpeed = def.speed * 0.3;
    } else if (this.state === 'chase') {
      this.steerToward(player.position.x, player.position.z, def.speed * (this.slowTimer > 0 ? 0.45 : 1));
      moveSpeed = def.speed * (this.slowTimer > 0 ? 0.45 : 1);
    } else if (this.state === 'attack') {
      // Face the player, and step in and out of range.
      this.faceToward(player.position.x, player.position.z, dt, 8);
      const wantClose = dist > def.attackRange * 0.72;
      if (wantClose) {
        this.steerToward(player.position.x, player.position.z, def.speed * 0.55);
        moveSpeed = def.speed * 0.55;
      }
      this.tryAttack(player, dist, ctx);
    } else if (this.state === 'flee') {
      const awayX = this.position.x - player.position.x;
      const awayZ = this.position.z - player.position.z;
      const len = Math.hypot(awayX, awayZ) || 1;
      this.steerToward(
        this.position.x + (awayX / len) * 6,
        this.position.z + (awayZ / len) * 6,
        def.speed * 1.05
      );
      moveSpeed = def.speed * 1.05;
    }

    // ---- integrate, with terrain following
    const prevX = this.position.x;
    const prevZ = this.position.z;
    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.z * dt;

    // Do not walk up cliffs: undo the step if the ground rises too sharply.
    const groundAhead = heightAt(this.position.x, this.position.z);
    if (groundAhead - this.position.y > 1.3 || slopeAt(this.position.x, this.position.z) > 0.55) {
      this.position.x = prevX;
      this.position.z = prevZ;
      this.velocity.x *= -0.3;
      this.velocity.z *= -0.3;
    }

    // Walls and houses are solid to everything that walks.
    resolveCollisions(this.position, this.type === 'wolf' ? 0.55 : 0.5);

    this.position.y += (heightAt(this.position.x, this.position.z) - this.position.y) * Math.min(1, 10 * dt);

    // Keep inside the world.
    const limit = WORLD.half - 4;
    this.position.x = clamp(this.position.x, -limit, limit);
    this.position.z = clamp(this.position.z, -limit, limit);

    // ---- animation
    const planarSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    this.phase += dt * (1.2 + planarSpeed * 1.1);

    this.model.position.copy(this.position);
    this.model.rotation.y = this.yaw;

    if (this.type === 'wolf') {
      animateWolf(this.parts, this.phase, planarSpeed, this.attackWindup > 0 ? 1 : 0);
    } else {
      const swing = this.attackWindup > 0 ? 1.6 * (1 - this.attackWindup / 0.35) : 0;
      animateHumanoid(this.parts, this.phase, planarSpeed, swing);
    }

    // Red flash while recently hit.
    this.applyHurtTint();
  }

  updatePatrol(dt) {
    const dx = this.patrolTarget.x - this.position.x;
    const dz = this.patrolTarget.y - this.position.z;
    const d = Math.hypot(dx, dz);

    if (d < 1.6) {
      this.patrolWait -= dt;
      this.velocity.multiplyScalar(0.8);
      if (this.patrolWait <= 0) {
        // Pick a fresh point within the home radius.
        const angle = Math.random() * Math.PI * 2;
        const r = Math.random() * this.homeRadius;
        this.patrolTarget.set(this.homeX + Math.cos(angle) * r, this.homeZ + Math.sin(angle) * r);
        this.patrolWait = 1.5 + Math.random() * 3;
      }
      return;
    }
    this.steerToward(this.patrolTarget.x, this.patrolTarget.y, this.def.speed * 0.3);
  }

  steerToward(tx, tz, speed) {
    const dx = tx - this.position.x;
    const dz = tz - this.position.z;
    const len = Math.hypot(dx, dz) || 1;
    const targetX = (dx / len) * speed;
    const targetZ = (dz / len) * speed;
    this.velocity.x += (targetX - this.velocity.x) * 0.16;
    this.velocity.z += (targetZ - this.velocity.z) * 0.16;
    this.faceToward(tx, tz, 0.016, 5);
  }

  faceToward(tx, tz, dt, rate) {
    const wanted = Math.atan2(tx - this.position.x, tz - this.position.z);
    let delta = wanted - this.yaw;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    this.yaw += delta * Math.min(1, rate * dt);
  }

  tryAttack(player, dist, ctx) {
    if (this.attackCooldown > 0) return;
    this.attackCooldown = this.def.cooldown;
    this.attackWindup = 0.35;
    this.strikeIn = this.type === 'wolf' ? 0.14 : 0.24;
  }

  /// The blow itself, a fraction of a second after the wind-up began. It
  /// misses if the player has stepped out of reach in the meantime.
  resolveStrike(player, ctx) {
    if (this.dead) return;
    if (this.distanceTo(player) > this.def.attackRange * 1.4) return;
    const dealt = player.hurt(this.damage, false, _tmpDir.set(
      this.position.x - player.position.x,
      0,
      this.position.z - player.position.z
    ));
    ctx.onPlayerHit(dealt, this);
  }

  // -------------------------------------------------------------- DRAGON ---
  updateDragon(dt, player, ctx, dist, detectRange) {
    this.phase += dt;
    const def = this.def;

    if (this.state === 'patrol' && dist < detectRange) {
      this.state = 'chase';
      this.alert();
      audio.play('roar');
      ctx.onDragonAlert?.();
    }

    // The dragon stays airborne and circles. It dives to breathe, and lands
    // only when badly hurt.
    const groundAtPlayer = heightAt(player.position.x, player.position.z);
    const flightHeight = this.health / this.maxHealth < 0.35 ? 5 : 16;
    const orbitRadius = 20;
    const angle = this.orbitAngle = (this.orbitAngle ?? Math.random() * 6.28) + dt * (0.5 + (1 - this.health / this.maxHealth) * 0.5);

    let targetX;
    let targetZ;
    let targetY;

    if (this.state === 'patrol') {
      targetX = this.homeX + Math.cos(angle * 0.6) * 26;
      targetZ = this.homeZ + Math.sin(angle * 0.6) * 26;
      targetY = heightAt(targetX, targetZ) + 24;
      this.velocity.set(0, 0, 0);
    } else {
      // Circle the player, closing in to breathe.
      const breathing = this.breathTimer > 0;
      const radius = breathing ? 12 : orbitRadius;
      targetX = player.position.x + Math.cos(angle) * radius;
      targetZ = player.position.z + Math.sin(angle) * radius;
      targetY = groundAtPlayer + (breathing ? 8 : flightHeight);
    }

    const k = Math.min(1, dt * 1.4);
    this.position.x += (targetX - this.position.x) * k;
    this.position.z += (targetZ - this.position.z) * k;
    this.position.y += (targetY - this.position.y) * Math.min(1, dt * 1.1);

    // Face the direction of travel, but square up to the player to breathe.
    const dx = targetX - this.position.x;
    const dz = targetZ - this.position.z;
    if (this.state !== 'patrol' && this.breathTimer > 0) {
      this.faceToward(player.position.x, player.position.z, dt, 4);
    } else if (Math.hypot(dx, dz) > 0.4) {
      this.faceToward(targetX, targetZ, dt, 3);
    } else if (this.state !== 'patrol') {
      this.faceToward(player.position.x, player.position.z, dt, 3);
    }

    this.model.position.copy(this.position);
    this.model.rotation.y = this.yaw;
    this.body.rotation.z = Math.sin(this.phase * 0.7) * 0.12;
    this.body.rotation.x = -0.1;
    animateDragon(this.parts, this.phase, this.breathTimer > 0 ? 1 : 0.3);

    // ---- attacks
    if (this.state !== 'patrol') {
      this.attackCooldown = Math.max(0, this.attackCooldown - dt);
      this.breathTimer = Math.max(0, (this.breathTimer ?? 0) - dt);

      if (this.breathTimer > 0) {
        // Breathe fire along the line to the player.
        if (Math.random() < 0.7) {
          ctx.spawnDragonBreath(this);
        }
        const toPlayer = _tmpDir.set(
          player.position.x - this.position.x,
          player.position.y + 1 - this.position.y,
          player.position.z - this.position.z
        );
        const range = toPlayer.length();
        toPlayer.normalize();
        if (range < 34) {
          // The cone: anything within ~18 degrees of the breath line burns.
          const facing = new THREE.Vector3(Math.sin(this.yaw), toPlayer.y, Math.cos(this.yaw)).normalize();
          const dot = facing.dot(toPlayer);
          if (dot > 0.94) {
            // The burn lands every frame; the report to the HUD is batched so
            // the screen is not buried in numbers.
            this.burnAcc = (this.burnAcc ?? 0) + player.hurt(42 * dt, true);
            this.burnTick = (this.burnTick ?? 0) - dt;
            if (this.burnTick <= 0) {
              ctx.onPlayerHit(this.burnAcc, this, true);
              this.burnAcc = 0;
              this.burnTick = 0.3;
            }
          }
        }
      } else if (this.attackCooldown <= 0 && dist < 60) {
        this.attackCooldown = def.cooldown;
        this.breathTimer = 2.4;
        audio.play('breath');
      }
    }

    this.applyHurtTint();
  }

  // --------------------------------------------------------------- COMBAT ---
  alert() {
    this.alerted = true;
    this.aggroTimer = 30;
    // A shout draws nearby allies.
    this.onAlert?.();
  }

  applyHurtTint() {
    if (this.hurtFlash > 0.01) {
      this.tinted = true;
      const tint = this.hurtFlash * 0.7;
      this.body.traverse((object) => {
        if (object.isMesh && object.userData.baseColor) {
          object.material.color.copy(object.userData.baseColor).lerp(_red, tint);
        }
      });
    } else if (this.tinted) {
      // One restoring pass after the flash ends, not one per frame.
      this.tinted = false;
      this.body.traverse((object) => {
        if (object.isMesh && object.userData.baseColor) {
          object.material.color.copy(object.userData.baseColor);
        }
      });
    }
  }

  /// Applies damage. Returns { damage, killed, critical }.
  takeDamage(amount, { critical = false, knockback = 0, fromX = 0, fromZ = 0, slow = 0, stagger = 0 } = {}) {
    if (this.dead) return { damage: 0, killed: false, critical };
    const damage = Math.round(amount);
    this.health -= damage;
    this.hurtFlash = 1;
    this.aggroTimer = 30;

    if (this.state === 'patrol') {
      this.state = 'chase';
      this.alert();
    }

    if (slow > 0) this.slowTimer = Math.max(this.slowTimer, slow);
    if (stagger > 0) this.staggerTimer = Math.max(this.staggerTimer, stagger);

    // Knockback along the line from the attacker.
    if (knockback > 0 && !this.isDragon) {
      const dx = this.position.x - fromX;
      const dz = this.position.z - fromZ;
      const len = Math.hypot(dx, dz) || 1;
      this.velocity.x += (dx / len) * knockback;
      this.velocity.z += (dz / len) * knockback;
    }

    if (this.health <= 0) {
      this.health = 0;
      this.die();
      return { damage, killed: true, critical };
    }
    return { damage, killed: false, critical };
  }

  die() {
    this.dead = true;
    this.state = 'dead';
    this.deathTimer = 0;
    this.strikeIn = 0;
    this.model.traverse((object) => {
      if (object.isMesh) object.castShadow = false;
    });
  }

  dispose() {
    this.strikeIn = 0;
    // Materials were given to this enemy alone (see build), so they are freed
    // with it. Geometry is shared through the character cache and is left alone.
    this.model.traverse((object) => {
      if (object.isMesh && object.material) object.material.dispose();
    });
  }
}

const _tmpDir = new THREE.Vector3();
const _red = new THREE.Color(0xff3020);

// ----------------------------------------------------------------- SPAWN ---
/// The starting garrison of the valley: wolves by the treeline, bandits at the
/// southern camp, draugr in the barrow, and one dragon on the northern peak.
export function spawnValleyEnemies() {
  const enemies = [];
  const rng = mulberry32(555);

  // Wolves: four packs scattered through the forest.
  const wolfPacks = [
    { x: 60, z: -40, n: 3 }, { x: -70, z: -30, n: 3 }, { x: 78, z: 84, n: 3 },
    { x: -20, z: 120, n: 2 }, { x: 10, z: -70, n: 3 }, { x: -130, z: -10, n: 2 }
  ];
  for (const pack of wolfPacks) {
    for (let i = 0; i < pack.n; i++) {
      const a = rng() * Math.PI * 2;
      const r = 4 + rng() * 8;
      const x = pack.x + Math.cos(a) * r;
      const z = pack.z + Math.sin(a) * r;
      enemies.push(new Enemy('wolf', x, z, { homeRadius: 14 }));
    }
  }

  // Bandits: the camp, plus two scouts on the road.
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const r = 3.5 + rng() * 3;
    enemies.push(new Enemy('bandit', WORLD.camp.x + Math.cos(a) * r, WORLD.camp.z + Math.sin(a) * r, { homeRadius: 16 }));
  }
  enemies.push(new Enemy('bandit', WORLD.village.x - 34, WORLD.village.z - 30, { homeRadius: 10, elite: true }));
  enemies.push(new Enemy('bandit', 34, -22, { homeRadius: 9 }));

  // Draugr: six in the barrow chamber, which lies 16 units down the passage.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const r = 2 + rng() * 3;
    enemies.push(new Enemy('draugr', WORLD.barrow.x + Math.cos(a) * r, WORLD.barrow.z - 16 + Math.sin(a) * r, {
      homeRadius: 4, elite: i === 0
    }));
  }

  // The dragon, high on the northern peak.
  const dragon = new Enemy('dragon', WORLD.peak.x, WORLD.peak.z + 15, { homeRadius: 60 });
  dragon.position.y = heightAt(WORLD.peak.x, WORLD.peak.z + 15) + 28;
  enemies.push(dragon);

  // A stable slot per roster position, so a save can name the ones it killed
  // without depending on the id counter.
  enemies.forEach((enemy, index) => {
    enemy.slot = index;
  });

  return enemies;
}

/// The dragon arrives late in the story: spawn a second, weaker encounter is
/// not wanted, so this is the single boss. Kept as a helper for the quest.
export function findDragon(enemies) {
  return enemies.find((e) => e.isDragon && !e.dead) ?? null;
}
