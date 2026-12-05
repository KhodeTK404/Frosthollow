// ============================================================================
// NPCS — the villagers: their bodies, their idle behaviour, and the interaction
// range that opens a dialogue.
// ============================================================================

import * as THREE from 'three';
import { makeHumanoid, animateHumanoid } from './characters.js';
import { heightAt } from './terrain.js';
import { NPCS } from './data.js';

export class NPC {
  constructor(def) {
    this.def = def;
    this.id = def.id;
    this.name = def.name;
    this.title = def.title;
    this.merchant = def.merchant;
    this.position = new THREE.Vector3(def.x, heightAt(def.x, def.z), def.z);
    this.yaw = def.yaw;
    this.phase = Math.random() * 6.28;
    this.baseYaw = def.yaw;
    this.talkTimer = 0;

    const model = makeHumanoid({
      skin: def.skin,
      hair: def.hair,
      beard: def.beard,
      tunic: def.tunic,
      cloak: def.cloak,
      weapon: null,
      armed: false,
      scale: 1.0
    });
    this.model = model.group;
    this.body = model.body;
    this.parts = model.parts;
    this.model.position.copy(this.position);
    this.model.rotation.y = this.yaw;
    this.model.traverse((object) => { if (object.isMesh) object.castShadow = true; });
  }

  update(dt, player) {
    const dist = Math.hypot(player.position.x - this.position.x, player.position.z - this.position.z);
    this.phase += dt * 1.1;

    // Face the player when they come close, otherwise drift back to rest.
    if (dist < 5) {
      const wanted = Math.atan2(player.position.x - this.position.x, player.position.z - this.position.z);
      let delta = wanted - this.yaw;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      this.yaw += delta * Math.min(1, 4 * dt);
    } else {
      let delta = this.baseYaw - this.yaw;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      this.yaw += delta * Math.min(1, 1.4 * dt);
    }

    this.model.rotation.y = this.yaw;
    // Standing idle: a slow breath in the shoulders and the arms.
    animateHumanoid(this.parts, this.phase * 0.35, 0.15, 0);
  }

  distanceTo(player) {
    return Math.hypot(player.position.x - this.position.x, player.position.z - this.position.z);
  }
}

export function createVillage() {
  return NPCS.map((def) => new NPC(def));
}

export function findNPC(npcs, id) {
  return npcs.find((npc) => npc.id === id) ?? null;
}
