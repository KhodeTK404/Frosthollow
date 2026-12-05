// ============================================================================
// GAME SCENE — the valley, and the loop that runs it.
//
// Order matters here: create() builds the world, then the player, then the UI.
// update() advances time, then the player, then the world that reacts to them,
// then the interface that reports on it.
// ============================================================================

import * as THREE from 'three';
import { Scene } from '../scene.js';
import { heightAt, buildTerrain, buildWater, WORLD } from '../game/terrain.js';
import { SkySystem, SnowSystem, Aurora } from '../game/sky.js';
import {
  buildForest, buildRocks, buildGrass, buildVillage, buildRuins, buildBarrow, buildCamp
} from '../game/scenery.js';
import { PlayerState, PlayerBody } from '../game/player.js';
import { spawnValleyEnemies } from '../game/enemies.js';
import { Effects, GroundItem, Chest } from '../game/combat.js';
import { createVillage } from '../game/npcs.js';
import { QuestSystem } from '../game/quests.js';
import { ITEMS, SPELLS, QUESTS, dialogueFor } from '../game/data.js';
import { audio } from '../game/audio.js';
import { Input, hasTouchScreen } from '../game/input.js';
import {
  HUD, buildMainMenu, buildPauseMenu, buildDeathScreen, buildOptions,
  buildInventory, buildJournal, buildDialogue, buildShop, rebuildShop, clearHUD
} from '../game/ui.js';
import { clamp } from '../noise.js';
import { disposeTextures } from '../textures.js';
import { resetCharacterCaches } from '../game/characters.js';
import { clearColliders } from '../game/collision.js';
import { resetSceneryCache } from '../game/scenery.js';

const SAVE = { character: null, quests: null, position: null, world: null };

export class GameScene extends Scene {
  constructor(game) {
    super(game);
    this.camera = game.camera;
    this.mode = 'menu';           // menu | play | paused | inventory | journal | dialogue | shop | dead
    this.elapsed = 0;
    this.clock = 0;
    this.kills = 0;
    this.questsDone = 0;

    this.settings = {
      sensitivity: 1.0,
      volume: 0.7,
      music: true,
      thirdPerson: false,
      invertY: false
    };

    this.enemies = [];
    this.npcs = [];
    this.chests = [];
    this.groundItems = [];
    this.attackTargets = [];
    this.combatTimer = 0;
    this.target = null;
    this.promptText = null;
    this.nearbyChest = null;
    this.nearbyItem = null;
    this.nearbyNPC = null;
    this.nearbyEnemy = null;

    this.arrowPool = [];
    this.lastHitCause = 'Slain in the wild';
    this.dialogueNPC = null;
    this.paused = false;
  }

  // =========================================================== CREATION ====
  create() {
    // Obstacles register themselves while the scenery is built.
    clearColliders();
    this.buildLighting();
    this.buildWorld();
    this.buildPlayer();
    this.buildEnemies();
    this.buildInteractables();
    this.buildUI();

    this.camera.fov = 68;
    this.camera.updateProjectionMatrix();
    this.camera.rotation.order = 'YXZ';

    this.root.fog = new THREE.Fog(0x9fc4e8, 70, 320);
    this.root.background = null;

    this.bindInput();
    this.showMainMenu();
  }

  buildLighting() {
    this.sky = new SkySystem(this.root);
    this.snow = new SnowSystem(this.root, hasTouchScreen() ? 1500 : 2800);
    this.aurora = new Aurora(this.root);
  }

  buildWorld() {
    const terrain = buildTerrain();
    this.terrainChunks = terrain.chunks;
    this.root.add(terrain.group);

    const water = buildWater();
    this.water = water.mesh;
    this.waterTexture = water.texture;
    this.root.add(this.water);

    // Scenery. Trees and rocks are instanced; the buildings are groups.
    buildForest(this.root, hasTouchScreen() ? 900 : 1500);
    buildRocks(this.root, hasTouchScreen() ? 260 : 420);
    buildGrass(this.root, hasTouchScreen() ? 1200 : 2400);
    buildVillage(this.root);

    this.chests = [];
    buildRuins(this.root, (id, x, y, z, yaw) => this.makeChest(id, x, y, z, yaw));
    buildBarrow(this.root, (id, x, y, z, yaw) => this.makeChest(id, x, y, z, yaw));
    buildCamp(this.root, (id, x, y, z, yaw) => this.makeChest(id, x, y, z, yaw));
    for (const chest of this.chests) this.root.add(chest.group);

    this.npcs = createVillage();
    for (const npc of this.npcs) this.root.add(npc.model);

    this.effects = new Effects(this.root);
    this.effects.onGroundHit = (projectile) => this.groundImpact(projectile);
  }

  makeChest(id, x, y, z, yaw) {
    const contents = chestContents(id);
    const chest = new Chest(id, x, y + 0.1, z, yaw, contents);
    this.chests.push(chest);
    return chest.group;
  }

  buildPlayer() {
    // Roster of enemies, restored from a save and otherwise built below.
    this.enemies = [];

    this.playerState = new PlayerState();
    this.player = new PlayerBody(this.root, this.camera, this.playerState);
    // The camera belongs to the manager and lives outside the scene graph, so
    // it is added here for the first-person arms to be drawn with the world.
    this.root.add(this.camera);
    this.player.position.set(0, heightAt(0, 26), 26);
    this.player.yaw = Math.PI;
    this.player.snapToGround();

    this.questState = new QuestSystem(this);
  }

  buildEnemies() {
    this.enemies = spawnValleyEnemies();
    for (const enemy of this.enemies) {
      this.root.add(enemy.model);
      // A shout draws every patrol within earshot.
      enemy.onAlert = () => {
        for (const other of this.enemies) {
          if (other === enemy || other.dead || other.isDragon) continue;
          if (other.position.distanceTo(enemy.position) < 22 && other.state === 'patrol') {
            other.state = 'chase';
            other.aggroTimer = 25;
          }
        }
      };
    }
  }

  buildInteractables() {
    this.groundItems = [];
  }

  buildUI() {
    this.hud = new HUD(this);
    this.hud.game = this;
  }

  // ============================================================== INPUT ====
  bindInput() {
    const canvas = this.game.renderer.domElement;
    this.input = new Input(canvas, {
      onKey: (code) => this.onKey(code),
      onPointerLockChange: (locked) => this.onPointerLockChange(locked),
      onHidden: () => {
        if (this.mode === 'play') this.pause();
      }
    });
    this.input.setTouchVisible(false);
    this.currentYaw = 0;
  }

  onKey(code) {
    audio.init();

    // ---- global keys
    if (code === 'KeyM') {
      this.settings.music = !this.settings.music;
      audio.setMusicOn(this.settings.music);
      this.hud?.toast(this.settings.music ? 'Music on' : 'Music off', 1.8);
      return;
    }

    if (code === 'Escape' || code === 'KeyP') {
      if (this.mode === 'play') this.pause();
      else if (this.mode === 'paused') this.resume();
      else if (this.mode === 'inventory' || this.mode === 'journal' || this.mode === 'shop') this.resume();
      else if (this.mode === 'dialogue') this.closeDialogue();
      return;
    }

    if (code === 'Tab') {
      if (this.mode === 'play') this.openInventory();
      else if (this.mode === 'inventory' || this.mode === 'journal') this.resume();
      return;
    }

    if (code === 'KeyJ') {
      if (this.mode === 'play') this.openJournal();
      else if (this.mode === 'journal') this.resume();
      return;
    }

    if (code === 'KeyV') {
      this.toggleThirdPerson();
      return;
    }

    if (this.mode !== 'play') {
      // Number keys choose a dialogue option.
      if (this.mode === 'dialogue' && /^Digit[1-9]$/.test(code)) {
        const index = parseInt(code.slice(5), 10) - 1;
        this.currentDialogueOptions?.[index]?.node?.click();
      }
      return;
    }

    // ---- play-mode keys
    if (code === 'KeyQ') this.cycleWeapon(1);
    if (code === 'KeyF') this.toggleSpellMode();
    if (/^Digit[1-5]$/.test(code)) this.selectWeaponSlot(parseInt(code.slice(5), 10));
    if (code === 'KeyR') this.drinkQuickPotion('potion_health');
  }

  onPointerLockChange(locked) {
    // Losing the pointer while playing is a pause: the player needs their
    // cursor back to press anything in the menu.
    if (!locked && this.mode === 'play' && !hasTouchScreen()) {
      this.pause();
    }
  }

  // ============================================================== MODES ====
  showMainMenu() {
    this.mode = 'menu';
    this.input.setEnabled(false);
    this.input.setTouchVisible(false);
    this.input.exitLock();
    this.player.viewmodel.visible = false;
    this.hud.setVisible(false);
    this.hud.hideScreen();
    const screen = buildMainMenu({
      hasSave: () => !!SAVE.character,
      onNew: () => this.startNewGame(),
      onContinue: () => this.resumeFromSave(),
      onLoad: () => this.loadFromSave(),
      onSettings: () => this.openOptions('menu')
    });
    this.hud.showScreen(screen);
    audio.setWindLevel(1);
  }

  startNewGame() {
    // A brand-new character on a brand-new world: the save is cleared, the
    // roster is rebuilt, and every chest closes again.
    SAVE.character = null;
    SAVE.quests = null;
    SAVE.position = null;
    SAVE.world = null;

    this.playerState = new PlayerState();
    this.player.state = this.playerState;
    this.player.position.set(0, heightAt(0, 26), 26);
    this.player.yaw = Math.PI;
    this.player.pitch = 0;
    this.player.snapToGround();
    this.player.refreshViewmodel();

    this.questState = new QuestSystem(this);
    // The Jarl pressed a letter into the player's hand before the game began;
    // every other quest is picked up by talking to someone.
    this.questState.start('letter', { silent: true });
    this.playerState.addItem('sealed_letter', 1);

    this.resetWorld();

    this.kills = 0;
    this.questsDone = 0;
    this.sky.time = 0.32;
    this.enterPlay();
    this.hud.toast('Frosthollow — the Jarl is waiting in the hall.', 5);
    this.hud.toast('Quest started: A Letter for Jorunn', 4);
  }

  resumeFromSave() {
    if (!SAVE.character) return;
    this.playerState = PlayerState.fromJSON(SAVE.character);
    this.player.state = this.playerState;
    this.player.refreshViewmodel();
    this.questState.fromJSON(SAVE.quests);
    if (SAVE.position) {
      this.player.position.set(SAVE.position.x, SAVE.position.y, SAVE.position.z);
      this.player.yaw = SAVE.position.yaw;
    }
    if (SAVE.world) this.restoreWorld(SAVE.world);
    this.enterPlay();
  }

  loadFromSave() {
    if (!SAVE.character) {
      this.hud.toast('No saved character yet.', 3);
      return;
    }
    this.resumeFromSave();
    this.hud.toast('Character restored.', 3);
  }

  saveGame() {
    SAVE.character = this.playerState.toJSON();
    SAVE.quests = this.questState.toJSON();
    SAVE.position = {
      x: this.player.position.x,
      y: this.player.position.y,
      z: this.player.position.z,
      yaw: this.player.yaw
    };
    SAVE.world = {
      // A roster position, not the id counter: the valley is respawned on
      // load, so "the one at slot 7 was dead" is the only stable name for it.
      dead: this.enemies.filter((e) => e.dead).map((e) => e.slot),
      opened: this.chests.filter((c) => c.opened).map((c) => c.id),
      kills: this.kills,
      time: this.sky.time
    };
  }

  restoreWorld(data) {
    this.resetWorld();
    const deadSlots = new Set(data.dead ?? []);
    for (const enemy of this.enemies) {
      if (deadSlots.has(enemy.slot)) {
        enemy.dead = true;
        enemy.health = 0;
        enemy.model.visible = false;
      }
    }
    const openedIds = new Set(data.opened ?? []);
    for (const chest of this.chests) {
      if (openedIds.has(chest.id)) {
        chest.opened = true;
        chest.glow.visible = false;
        chest.lid.rotation.x = -1.9;
      }
    }
    this.kills = data.kills ?? 0;
    if (typeof data.time === 'number') this.sky.time = data.time;
  }

  /// Puts the valley back as it was at the start: every enemy alive and in
  /// place, every chest shut. Used by a new game and by a revive.
  resetWorld() {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const enemy = this.enemies[i];
      this.root.remove(enemy.model);
      enemy.dispose();
    }
    this.enemies.length = 0;

    this.enemies = spawnValleyEnemies();
    for (const enemy of this.enemies) {
      this.root.add(enemy.model);
      enemy.onAlert = this.makeAlertCallback(enemy);
    }

    for (const chest of this.chests) {
      chest.opened = false;
      chest.items = chestContents(chest.id);
      chest.glow.visible = true;
      chest.lid.rotation.x = 0;
    }

    for (const item of this.groundItems) {
      this.root.remove(item.group);
    }
    this.groundItems.length = 0;

    this.target = null;
    this.combatTimer = 0;
  }

  makeAlertCallback(enemy) {
    return () => {
      for (const other of this.enemies) {
        if (other === enemy || other.dead || other.isDragon) continue;
        if (other.position.distanceTo(enemy.position) < 22 && other.state === 'patrol') {
          other.state = 'chase';
          other.aggroTimer = 25;
        }
      }
    };
  }

  enterPlay() {
    this.mode = 'play';
    this.lastHitCause = 'Slain in the wild';
    this.hud.hideScreen();
    this.hud.setVisible(true);
    this.hud.refreshHotbar();
    this.player.refreshViewmodel();
    // The menu backdrop pushes the fog out; play pulls it back in.
    this.root.fog.near = 70;
    this.root.fog.far = 320;
    this.input.setEnabled(true);
    this.input.setTouchVisible(true);
    if (!hasTouchScreen()) this.input.requestLock();
    audio.init();
    audio.setMusicOn(this.settings.music);
  }

  pause() {
    if (this.mode !== 'play') return;
    this.mode = 'paused';
    this.input.setEnabled(false);
    this.input.setTouchVisible(false);
    this.input.exitLock();
    this.showPauseMenu();
  }

  resume() {
    this.enterPlay();
  }

  showPauseMenu() {
    const screen = buildPauseMenu({
      hasSave: () => !!SAVE.character,
      onResume: () => this.resume(),
      onInventory: () => this.openInventory(),
      onJournal: () => this.openJournal(),
      onOptions: () => this.openOptions('paused'),
      onSave: () => this.saveGame(),
      onQuit: () => this.quitToMenu()
    });
    this.hud.showScreen(screen);
  }

  quitToMenu() {
    this.saveGame();
    this.mode = 'menu';
    this.input.setEnabled(false);
    this.input.exitLock();
    this.showMainMenu();
  }

  openInventory() {
    this.mode = 'inventory';
    this.input.setEnabled(false);
    this.input.exitLock();
    this.input.setTouchVisible(false);
    const rebuild = () => {
      this.hud.showScreen(buildInventory({
        game: this,
        onClose: () => this.resume(),
        onEquip: (id, equip) => this.equipItem(id, equip),
        onUse: (id) => this.useItem(id),
        onPerk: (key, perkId) => this.buyPerk(key, perkId)
      }));
    };
    this.inventoryRebuild = rebuild;
    rebuild();
  }

  openJournal() {
    this.mode = 'journal';
    this.input.setEnabled(false);
    this.input.exitLock();
    this.input.setTouchVisible(false);
    this.hud.showScreen(buildJournal({ game: this, onClose: () => this.resume() }));
  }

  openOptions(returnTo) {
    const rebuild = () => {
      this.hud.showScreen(buildOptions({
        settings: this.settings,
        onChange: (key, value) => {
          this.settings[key] = value;
          this.applySettings(key, value);
        },
        onBack: () => {
          if (returnTo === 'menu') this.showMainMenu();
          else this.showPauseMenu();
        }
      }));
    };
    rebuild();
  }

  applySettings(key, value) {
    if (key === 'volume' && audio.ready) audio.master.gain.setTargetAtTime(value, audio.ctx.currentTime, 0.05);
    if (key === 'music') audio.setMusicOn(value);
    if (key === 'thirdPerson') this.player.setThirdPerson(value);
  }

  toggleThirdPerson() {
    this.settings.thirdPerson = !this.settings.thirdPerson;
    this.player.setThirdPerson(this.settings.thirdPerson);
    this.hud.toast(this.settings.thirdPerson ? 'Third person' : 'First person', 1.5);
  }

  // ============================================================ DIALOGUE ====
  openDialogue(npc) {
    this.dialogueNPC = npc;
    this.mode = 'dialogue';
    this.input.setEnabled(false);
    this.input.exitLock();
    this.input.setTouchVisible(false);
    this.renderDialogue(npc, dialogueFor(npc.id, this));
  }

  renderDialogue(npc, node) {
    const screen = buildDialogue({
      name: node.name ?? npc.name,
      text: node.text,
      options: node.options,
      onClose: () => this.closeDialogue(),
      onChoose: (option) => this.chooseDialogue(option)
    });
    this.hud.showScreen(screen);
    // Bind the option buttons so the number keys can press them.
    const buttons = screen.querySelectorAll('.dlg-opt');
    this.currentDialogueOptions = Array.from(buttons).map((button, index) => ({
      node: { click: () => button.click() },
      option: node.options[index]
    }));
  }

  chooseDialogue(option) {
    const action = option.action;
    if (action.type === 'close') return this.closeDialogue();

    if (action.type === 'node') {
      return this.renderDialogue(this.dialogueNPC, {
        name: this.dialogueNPC.name,
        text: action.node,
        options: dialogueFor(this.dialogueNPC.id, this).options
      });
    }

    if (action.type === 'quest') {
      this.acceptQuest(action.id);
      return this.closeDialogue();
    }

    if (action.type === 'turnin') {
      // The letter: consume it and complete the quest.
      this.playerState.removeItem('sealed_letter', 1);
      this.questState.notify('talk', 'jorunn');
      return this.closeDialogue();
    }

    if (action.type === 'shop') {
      return this.openShop(this.dialogueNPC);
    }
  }

  closeDialogue() {
    this.dialogueNPC = null;
    this.currentDialogueOptions = null;
    this.resume();
  }

  acceptQuest(id) {
    const quest = QUESTS[id];
    if (!quest) return;
    if (this.questState.state[id].status === 'done') {
      this.hud.toast('That deed is already done.', 3);
      return;
    }
    this.questState.start(id);
    if (id === 'letter') {
      this.playerState.addItem('sealed_letter', 1);
      this.hud.toast('Received: Sealed Letter', 3.5);
    }
    if (id === 'dragon') {
      this.hud.toast('The dragon waits on the northern peak.', 4);
    }
  }

  openShop(npc) {
    this.mode = 'shop';
    this.shopNPC = npc;
    this.input.setEnabled(false);
    this.input.setTouchVisible(false);
    const screen = buildShop({
      game: this,
      npcId: npc.merchant,
      onClose: () => this.resume(),
      onBuy: (_npcId, id, price) => this.buyItem(npc, id, price),
      onSell: (id, price) => this.sellItem(npc, id, price)
    });
    this.hud.showScreen(screen);
  }

  buyItem(npc, id, price) {
    if (this.playerState.gold < price) {
      this.hud.toast('Not enough gold.', 2);
      return;
    }
    this.playerState.gold -= price;
    this.playerState.addItem(id, 1);
    audio.play('coin');
    this.hud.toast(`Bought ${ITEMS[id].name}`, 2.4);
    rebuildShop(this);
  }

  sellItem(npc, id, price) {
    const item = ITEMS[id];
    if (!item) return;
    this.playerState.gold += price;
    this.playerState.removeItem(id, 1);
    audio.play('coin');
    this.hud.toast(`Sold ${item.name} for ${price} gold`, 2.4);
    rebuildShop(this);
  }

  // ========================================================= INVENTORY ====
  equipItem(id, equip) {
    const item = ITEMS[id];
    if (!item) return;
    if (equip) {
      // A two-handed bow, or the spell stance, cannot be worn with a shield.
      this.playerState.equip(id);
      this.playerState.activeWeapon = item.kind === 'bow' ? 'bow' : 'melee';
      audio.play('click');
      this.hud.toast(`Equipped ${item.name}`, 2);
    } else {
      this.playerState.unequip(item.slot);
      audio.play('click');
      this.hud.toast(`Unequipped ${item.name}`, 2);
    }
    this.player.refreshViewmodel();
    this.hud.refreshHotbar();
    this.inventoryRebuild?.();
  }

  useItem(id) {
    const item = ITEMS[id];
    if (!item || item.type !== 'potion') return;
    const state = this.playerState;
    if (item.heal) state.health = clamp(state.health + item.heal, 0, state.maxHealth);
    if (item.magicka) state.magicka = clamp(state.magicka + item.magicka, 0, state.maxMagicka);
    if (item.stamina) state.stamina = clamp(state.stamina + item.stamina, 0, state.maxStamina);
    state.removeItem(id, 1);
    audio.play('heal');
    this.hud.toast(`Drank ${item.name}`, 2);
    this.inventoryRebuild?.();
  }

  drinkQuickPotion(id) {
    if (this.playerState.count(id) <= 0) {
      this.hud.toast('No potions left.', 1.8);
      return;
    }
    this.useItem(id);
  }

  buyPerk(key, perkId) {
    if (this.playerState.buyPerk(key, perkId)) {
      audio.play('levelup');
      this.hud.toast('Skill learned.', 2);
      this.inventoryRebuild?.();
    }
  }

  // ============================================================= WEAPONS ====
  selectWeaponSlot(slot) {
    const state = this.playerState;

    if (slot === 1) {
      // Melee: pressing it again swaps between the sword and the axe.
      const melee = state.inventory
        .map((entry) => entry.id)
        .filter((id) => ITEMS[id]?.type === 'weapon' && (ITEMS[id].kind === 'sword' || ITEMS[id].kind === 'axe'));
      if (!melee.length) {
        this.hud.toast('You carry no melee weapon.', 2);
        return;
      }
      const current = state.equipped.mainhand;
      let next = melee.includes(current) ? current : melee[0];
      if (state.activeWeapon === 'melee' && melee.length > 1) {
        next = melee[(melee.indexOf(current) + 1) % melee.length];
      }
      state.equip(next);
      state.activeWeapon = 'melee';
      this.hud.toast(ITEMS[next].name, 1.4);
    } else if (slot === 2) {
      const bow = state.inventory.find((entry) => ITEMS[entry.id]?.kind === 'bow');
      if (!bow) {
        this.hud.toast('You carry no bow.', 2);
        return;
      }
      // Keep the best bow if one is already drawn.
      if (ITEMS[state.equipped.mainhand]?.kind !== 'bow') state.equip(bow.id);
      state.activeWeapon = 'bow';
      this.hud.toast(`${ITEMS[state.equipped.mainhand].name} — ${state.arrows} arrows`, 1.6);
    } else {
      const spellId = slot === 3 ? 'fireball' : slot === 4 ? 'frostbite' : 'healing';
      state.activeWeapon = 'spell';
      state.spellSlot = spellId;
      state.selectedSpell = spellId;
      this.player.setSpellColor(SPELLS[spellId].color);
      this.hud.toast(SPELLS[spellId].name, 1.4);
    }

    this.player.refreshViewmodel();
    this.hud.refreshHotbar();
    audio.play('click');
  }

  /// The slot (1..5) the player is currently holding.
  currentSlot() {
    const state = this.playerState;
    if (state.activeWeapon === 'bow') return 2;
    if (state.activeWeapon === 'spell') {
      return state.spellSlot === 'fireball' ? 3 : state.spellSlot === 'frostbite' ? 4 : 5;
    }
    return 1;
  }

  cycleWeapon(direction) {
    const next = ((this.currentSlot() - 1 + direction + 5) % 5) + 1;
    this.selectWeaponSlot(next);
  }

  toggleSpellMode() {
    if (this.playerState.activeWeapon === 'spell') this.selectWeaponSlot(1);
    else this.selectWeaponSlot(3);
  }

  // ============================================================== COMBAT ====
  /// The swing's hit test: everything in a cone in front of the player, out
  /// to the reach of the weapon.
  meleeAttack() {
    const state = this.playerState;
    const weapon = ITEMS[state.equipped.mainhand];
    const reach = 3.0;
    const player = this.player;
    const forward = player.lookDirection(_tmpA);
    const origin = player.eyePosition;

    let hits = 0;
    for (const enemy of this.enemies) {
      if (enemy.dead) continue;
      const toEnemy = _tmpB.copy(enemy.isDragon ? enemy.position : enemy.position);
      toEnemy.y += enemy.type === 'wolf' ? 1.0 : enemy.isDragon ? 3 : 1.2;
      const distance = toEnemy.distanceTo(origin);
      if (distance > reach + (enemy.isDragon ? 4 : 0)) continue;

      const dir = _tmpC.copy(toEnemy).sub(origin).normalize();
      const dot = dir.dot(forward);
      if (dot < 0.62) continue;

      const critical = Math.random() < (state.hasPerk('oh3') ? 0.35 : 0.2);
      let damage = state.weaponDamage() * (0.85 + Math.random() * 0.3);
      if (critical) damage *= state.hasPerk('oh3') ? 2.4 : 1.8;

      // Sneak attack: enemies that have not noticed yet.
      const sneaking = state.sneaking && enemy.state === 'patrol';
      if (sneaking) damage *= state.hasPerk('sn3') ? 3 : 2;

      const result = enemy.takeDamage(damage, {
        critical,
        knockback: 3.2,
        fromX: player.position.x,
        fromZ: player.position.z,
        stagger: 0.22
      });
      this.hud.damageNumber(toEnemy, result.damage, critical ? 'crit' : 'damage');
      this.effects.hitSpark(toEnemy.x, toEnemy.y - 0.4, toEnemy.z);
      audio.play(critical ? 'crit' : 'hit');
      this.combatTimer = 5;
      this.target = enemy;
      hits++;

      state.addSkillXp('onehanded', 6);
      if (sneaking) state.addSkillXp('sneak', 8);

      if (result.killed) this.onEnemyKilled(enemy);
    }

    if (!hits) {
      // A swing at nothing still trains the arm, a little.
      state.addSkillXp('onehanded', 1);
    }
    return hits;
  }

  bowAttack() {
    const state = this.playerState;
    if (state.arrows <= 0) {
      this.hud.toast('Out of arrows.', 1.6);
      audio.play('click');
      return;
    }
    state.arrows -= 1;
    audio.play('bow');

    const origin = this.player.aimPoint(0.8, _tmpA);
    const dir = this.player.lookDirection(_tmpB);
    const damage = state.weaponDamage() * (0.9 + Math.random() * 0.2);

    const projectile = this.effects.addProjectile({
      x: origin.x, y: origin.y, z: origin.z,
      dir,
      speed: state.hasPerk('ar2') ? 44 : 34,
      damage,
      color: 0xd8c8a0,
      life: 5,
      radius: 0.16,
      kind: 'arrow'
    });    this.combatTimer = 4;
  }

  castSpell() {
    const state = this.playerState;
    const spell = SPELLS[state.spellSlot];
    const cost = state.hasPerk('de2') ? spell.cost * 0.8 : spell.cost;

    if (state.magicka < cost) {
      this.hud.toast('Not enough magicka.', 1.6);
      audio.play('click');
      return false;
    }
    state.magicka -= cost;
    this.player.castTimer = 0.28;

    if (spell.school === 'restoration') {
      const heal = spell.heal * (state.hasPerk('re1') ? 1.3 : 1);
      this.player.heal(heal);
      this.effects.healBurst(this.player.position.x, this.player.position.y + 1.2, this.player.position.z);
      this.hud.damageNumber(
        _tmpA.set(this.player.position.x, this.player.position.y + 2.1, this.player.position.z),
        heal,
        'heal'
      );
      audio.play('heal');
      state.addSkillXp('restoration', 8);
      return true;
    }

    audio.play(spell === SPELLS.fireball ? 'fire' : 'frost');
    const origin = this.player.aimPoint(0.9, _tmpA);
    const dir = this.player.lookDirection(_tmpB);
    const damage = spell.damage * (state.hasPerk('de1') ? 1.25 : 1);

    this.effects.addProjectile({
      x: origin.x, y: origin.y, z: origin.z,
      dir,
      speed: spell.speed,
      damage,
      color: spell.color,
      life: 3,
      radius: spell === SPELLS.fireball ? 0.42 : 0.3,
      kind: spell === SPELLS.fireball ? 'fire' : 'frost'
    });
    state.addSkillXp('destruction', 10);
    this.combatTimer = 5;
    return true;
  }

  onEnemyKilled(enemy) {
    this.kills++;
    const def = enemy.def;
    audio.play('hit');

    if (enemy.isDragon) {
      audio.play('roar');
      this.hud.toast('Kravvyn the Frost-Winged falls!', 6);
      this.effects.fireBurst(enemy.position.x, enemy.position.y, enemy.position.z);
      this.questState.notify('kill', 'dragon');
    } else {
      this.questState.notify('kill', enemy.type);
    }

    // XP and loot.
    const result = this.playerState.addXp(def.xp);
    this.playerState.addSkillXp(def.skill ?? 'onehanded', 12);
    if (result.gained > 0) {
      this.hud.toast(`Level up! You are now level ${result.level}.`, 5);
      audio.play('levelup');
    }

    const gold = def.gold[0] + Math.floor(Math.random() * (def.gold[1] - def.gold[0] + 1));
    this.dropGroundItem(null, 0, enemy.position.x, enemy.position.y, enemy.position.z, gold);

    for (const loot of def.loot ?? []) {
      if (Math.random() <= loot.chance) {
        this.dropGroundItem(loot.id, 1, enemy.position.x + (Math.random() - 0.5) * 1.2,
          enemy.position.y, enemy.position.z + (Math.random() - 0.5) * 1.2, 0);
      }
    }
  }

  dropGroundItem(id, qty, x, y, z, gold) {
    const item = new GroundItem(id ?? 'wolf_pelt', qty, x, heightAt(x, z), z, gold);
    this.groundItems.push(item);
    this.root.add(item.group);
  }

  // ========================================================= INTERACTION ====
  /// Finds whatever the player is closest to and could act on.
  scanNearby() {
    const player = this.player;
    let best = null;
    let bestDist = Infinity;

    this.nearbyNPC = null;
    this.nearbyChest = null;
    this.nearbyItem = null;

    for (const npc of this.npcs) {
      const dist = npc.distanceTo(player);
      if (dist < 3.6 && dist < bestDist) {
        this.nearbyNPC = npc;
        best = { kind: 'npc', label: `Talk to ${npc.name}` };
        bestDist = dist;
      }
    }

    for (const chest of this.chests) {
      if (chest.opened) continue;
      const dist = chest.position.distanceTo(player.position);
      if (dist < 3.0 && dist < bestDist) {
        this.nearbyChest = chest;
        best = { kind: 'chest', label: 'Open chest' };
        bestDist = dist;
      }
    }

    for (const item of this.groundItems) {
      const dist = item.position.distanceTo(player.position);
      if (dist < 2.6 && dist < bestDist) {
        this.nearbyItem = item;
        best = { kind: 'item', label: `Take ${item.label()}` };
        bestDist = dist;
      }
    }

    this.promptText = best ? best.label : null;
    this.promptKind = best?.kind ?? null;
  }

  interact() {
    if (this.nearbyNPC) {
      this.openDialogue(this.nearbyNPC);
      return;
    }
    if (this.nearbyChest) {
      this.openChest(this.nearbyChest);
      return;
    }
    if (this.nearbyItem) {
      this.takeItem(this.nearbyItem);
      return;
    }
    // Nothing in reach: a hint about where the village is, so the player is
    // never lost on a blank hillside.
    const distToVillage = Math.hypot(this.player.position.x - WORLD.village.x, this.player.position.z - WORLD.village.z);
    if (distToVillage > 60) {
      this.hud.toast('Frosthollow lies at the heart of the valley, near the river.', 3);
    }
  }

  openChest(chest) {
    const contents = chest.open();
    this.combatTimer = 3;
    if (!contents.length) {
      this.hud.toast('The chest is empty.', 2.4);
      return;
    }
    for (const entry of contents) {
      if (entry.gold) {
        this.playerState.gold += entry.gold;
        this.hud.toast(`Found ${entry.gold} gold`, 2.8);
      } else if (entry.id) {
        this.grantItem(entry.id, entry.qty ?? 1);
        this.hud.toast(`Found ${ITEMS[entry.id]?.name ?? entry.id}`, 2.8);
      }
    }
    audio.play('pickup');
    this.questState.notify('loot', chest.id);
  }

  /// Gives an item to the player. Arrows go to the quiver, not the satchel.
  grantItem(id, qty) {
    if (id === 'arrows') {
      this.playerState.arrows += (ITEMS.arrows.arrows ?? 10) * qty;
      return;
    }
    this.playerState.addItem(id, qty);
  }

  takeItem(item) {
    if (item.taken) return;
    item.taken = true;
    if (item.gold > 0) {
      this.playerState.gold += item.gold;
      audio.play('coin');
      this.hud.toast(`+${item.gold} gold`, 2);
    } else {
      this.grantItem(item.id, item.qty);
      audio.play('pickup');
      this.hud.toast(`Took ${item.label()}`, 2.2);
    }
    this.root.remove(item.group);
    item.group.traverse((object) => {
      if (object.geometry) object.geometry.dispose();
      if (object.material) object.material.dispose();
    });
    this.groundItems = this.groundItems.filter((entry) => entry !== item);
  }

  // ============================================================== UPDATE ====
  update(dt) {
    this.elapsed += dt;

    if (this.mode === 'menu' || this.mode === 'dead') {
      // The world keeps turning behind the menu, so the backdrop lives.
      this.updateSky(dt, true);
      this.camera.position.set(
        Math.sin(this.elapsed * 0.05) * 60,
        42 + Math.sin(this.elapsed * 0.12) * 6,
        Math.cos(this.elapsed * 0.05) * 60
      );
      this.camera.lookAt(0, 8, 0);
      this.root.fog.near = 120;
      this.root.fog.far = 400;
      return;
    }

    if (this.mode === 'paused' || this.mode === 'inventory' || this.mode === 'journal' || this.mode === 'shop') {
      this.updateSky(dt * 0.15, false);
      return;
    }

    if (this.mode === 'dialogue') {
      this.updateSky(dt * 0.25, false);
      for (const npc of this.npcs) npc.update(dt, this.player);
      this.player.updateCamera();
      return;
    }

    // ---- play
    this.updateSky(dt, false);

    // Look, from the mouse or a drag.
    const look = this.input.consumeLook(0.0022 * this.settings.sensitivity);
    this.player.yaw -= look.x;
    this.player.pitch -= look.y * (this.settings.invertY ? -1 : 1);
    this.player.pitch = clamp(this.player.pitch, -1.45, 1.45);

    // Intent, gathered from whatever device is present. The player reads this
    // one state and never asks which device produced it.
    const intent = {
      moveX: this.input.moveX,
      moveY: this.input.moveY,
      sprint: this.input.sprint,
      jump: this.input.consumeJump(),
      block: this.input.block,
      attack: this.input.attack,
      sneak: this.input.sneaking
    };
    this.playerState.sneaking = intent.sneak;

    // Attacks fire on cooldown, so holding the button swings at the weapon's
    // own pace rather than once per frame.
    if (intent.attack && this.player.attackCooldown <= 0) {
      if (this.playerState.activeWeapon === 'melee') {
        if (this.player.startAttack()) this.meleeAttack();
      } else if (this.playerState.activeWeapon === 'bow') {
        this.player.attackCooldown = 0.75;
        this.player.attackTimer = 0.3;
        this.bowAttack();
      } else {
        this.player.attackCooldown = 0.55;
        this.castSpell();
      }
    }

    this.player.update(dt, intent);

    // The player is dead when health runs out.
    if (this.playerState.health <= 0) {
      this.onPlayerDeath(this.lastHitCause);
      return;
    }

    // The world reacts to the player before interaction, so a prompt is never
    // one frame stale.
    this.updateEnemies(dt);
    this.updateProjectiles(dt);
    this.updateNPCs(dt);
    this.updateItems(dt);
    this.updateChests(dt);
    this.scanNearby();

    if (this.input.consumeInteract()) this.interact();

    // Combat timer for the target bar and for combat music. It is set by every
    // strike and every blow taken, so it decays here, once.
    this.combatTimer = Math.max(0, this.combatTimer - dt);
    audio.setMood(this.combatTimer > 0 ? 1 : 0);

    const target = this.target && !this.target.dead ? this.target : null;
    this.hud.update(dt, this.player, {
      prompt: this.promptText,
      target,
      targetCombatTime: this.combatTimer
    });

    audio.update(dt);
  }

  updateSky(dt, slow) {
    const factor = slow ? dt * 0.4 : dt;
    const fogColor = this.sky.update(factor, this.camera, this.player?.position);
    if (this.root.fog) this.root.fog.color.copy(fogColor);
    this.snow.update(factor, this.camera, 1.0);
    this.aurora.update(this.elapsed, this.camera, this.sky.nightAmount);

    // Torch, brazier and campfire flames breathe. Found once, then reused.
    const flicker = 0.85 + Math.sin(this.elapsed * 9) * 0.1 + Math.sin(this.elapsed * 17) * 0.05;
    if (!this.flames) {
      this.flames = [];
      this.root.traverse((object) => {
        if (object.name === 'torchFlame' || object.name === 'brazierFlame' || object.name === 'campFire') {
          this.flames.push(object);
        }
      });
    }
    for (const flame of this.flames) {
      flame.scale.setScalar(flicker * (flame.name === 'brazierFlame' ? 1.1 : 1));
    }
    this.waterTexture.offset.y += factor * 0.01;
  }

  updateEnemies(dt) {
    const ctx = {
      active: this.mode === 'play',
      onPlayerHit: (amount, source, isBreath = false) => {
        if (amount < 0.4) return;
        this.hud.flashDamage();
        this.hud.damageNumber(
          _tmpA.copy(this.player.position).setY(this.player.position.y + 1.9),
          amount,
          'hurt'
        );
        this.combatTimer = 6;
        this.lastHitCause = isBreath
          ? 'Burned by dragonfire'
          : (source?.name ? `Slain by a ${source.name}` : 'Slain in the wild');
        if (this.playerState.health <= 0) this.onPlayerDeath(this.lastHitCause);
      },
      onDragonAlert: () => {
        this.hud.toast('A roar splits the sky — the dragon is hunting.', 5);
      },
      spawnDragonBreath: (dragon) => this.effects.dragonBreath(
        dragon.position.x + Math.sin(dragon.yaw) * 5,
        dragon.position.y - 1.4,
        dragon.position.z + Math.cos(dragon.yaw) * 5,
        Math.sin(dragon.yaw),
        Math.cos(dragon.yaw)
      )
    };

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const enemy = this.enemies[i];

      // The dead stay in the roster (a save names them by slot) but are hidden
      // once they have sunk away. Far enemies are neither drawn nor simulated.
      if (enemy.dead) {
        if (enemy.deathTimer > (enemy.isDragon ? 14 : 6)) {
          enemy.model.visible = false;
          continue;
        }
      } else {
        const dist = enemy.distanceTo(this.player);
        enemy.model.visible = enemy.isDragon || dist < 150;
        if (!enemy.isDragon && dist > 110) continue;
      }

      enemy.update(dt, this.player, ctx);
    }

    // The nearest living enemy within reach is the target for the health bar.
    if (this.combatTimer > 0) {
      let nearest = null;
      let nearestDist = 30;
      for (const enemy of this.enemies) {
        if (enemy.dead) continue;
        const dist = enemy.distanceTo(this.player);
        if (dist < nearestDist) {
          nearest = enemy;
          nearestDist = dist;
        }
      }
      if (nearest) this.target = nearest;
    }
  }

  updateProjectiles(dt) {
    this.effects.update(dt);

    // Arrows and spells test against enemy centres.
    const pool = this.effects.projectiles;
    for (let i = pool.length - 1; i >= 0; i--) {
      const projectile = pool[i];
      if (projectile.dead) continue;

      for (const enemy of this.enemies) {
        if (enemy.dead) continue;
        const center = _tmpA.copy(enemy.position);
        center.y += enemy.isDragon ? 3.2 : enemy.type === 'wolf' ? 0.9 : 1.1;
        const radius = (enemy.isDragon ? 4.5 : enemy.type === 'wolf' ? 0.9 : 1.0) + projectile.radius;
        if (projectile.position.distanceToSquared(center) > radius * radius) continue;

        const result = enemy.takeDamage(projectile.damage, {
          critical: false,
          knockback: projectile.kind === 'arrow' && this.playerState.hasPerk('ar3') ? 4 : 1.2,
          fromX: projectile.position.x,
          fromZ: projectile.position.z,
          slow: projectile.kind === 'frost' ? (this.playerState.hasPerk('de3') ? 7 : 3.5) : 0,
          stagger: 0.15
        });
        this.hud.damageNumber(center, result.damage, 'damage');
        audio.play(projectile.kind === 'arrow' ? 'arrowhit' : 'hit');
        this.combatTimer = 5;
        this.target = enemy;

        if (projectile.kind === 'fire') {
          this.effects.fireBurst(projectile.position.x, projectile.position.y, projectile.position.z);
          audio.play('explode');
          // Splash: everyone near the blast takes a share.
          this.splashDamage(projectile, enemy);
        } else if (projectile.kind === 'frost') {
          this.effects.frostBurst(projectile.position.x, projectile.position.y, projectile.position.z);
          audio.play('frost');
        }

        projectile.dead = true;
        if (result.killed) this.onEnemyKilled(enemy);
        break;
      }
    }
  }

  /// A fireball that missed everything still bursts where it lands.
  groundImpact(projectile) {
    const p = projectile.position;
    if (projectile.kind === 'fire') {
      this.effects.fireBurst(p.x, p.y + 0.3, p.z);
      audio.play('explode');
      this.splashDamage(projectile, null);
    } else if (projectile.kind === 'frost') {
      this.effects.frostBurst(p.x, p.y + 0.3, p.z);
      audio.play('frost');
    } else {
      this.effects.spark.spawn(p.x, p.y + 0.2, p.z, { size: 0.5, life: 0.3 });
    }
  }

  /// Everyone near a fireball's blast takes a share of its damage.
  splashDamage(projectile, exclude) {
    for (const other of this.enemies) {
      if (other === exclude || other.dead) continue;
      const reach = other.isDragon ? 7 : 4;
      if (other.position.distanceToSquared(projectile.position) > reach * reach) continue;
      const splash = other.takeDamage(projectile.damage * 0.45, {
        fromX: projectile.position.x, fromZ: projectile.position.z, stagger: 0.1
      });
      this.hud.damageNumber(_tmpB.copy(other.position).setY(other.position.y + 1.1), splash.damage, 'damage');
      this.combatTimer = 5;
      if (splash.killed) this.onEnemyKilled(other);
    }
  }

  updateNPCs(dt) {
    for (const npc of this.npcs) npc.update(dt, this.player);
  }

  updateItems(dt) {
    for (const item of this.groundItems) item.update(dt, this.elapsed);
  }

  updateChests(dt) {
    for (const chest of this.chests) chest.update(dt);
  }

  onQuestComplete(id) {
    this.questsDone++;
    if (id === 'letter') {
      this.hud.toast('Jorunn reads the letter twice, and puts it in the fire.', 5);
    }
    if (id === 'dragon') {
      this.hud.toast('Frosthollow is safe. For now.', 5);
    }
  }

  onPlayerDeath(cause) {
    if (this.mode === 'dead') return;
    this.mode = 'dead';
    this.playerState.deaths++;
    audio.play('death');
    audio.setMood(0);
    this.input.setEnabled(false);
    this.input.setTouchVisible(false);
    this.input.exitLock();

    this.player.viewmodel.visible = false;
    this.hud.setVisible(false);

    // Nothing is saved on death: "Load Last Save" means the last save the
    // player made on purpose, not the moment they died.
    const stats = {
      cause,
      level: this.playerState.level,
      gold: this.playerState.gold,
      kills: this.kills,
      quests: Object.values(this.questState.state).filter((q) => q.status === 'done').length
    };
    this.hud.showScreen(buildDeathScreen({
      stats,
      hasSave: !!SAVE.character,
      onLoad: () => this.resumeFromSave(),
      onNew: () => {
        // Rise at the well with full strength; the valley keeps what the
        // player has already cleared, and anything still alive calms down.
        this.player.position.set(0, heightAt(0, 20), 20);
        this.player.velocity.set(0, 0, 0);
        this.player.snapToGround();
        this.playerState.health = this.playerState.maxHealth;
        this.playerState.magicka = this.playerState.maxMagicka;
        this.playerState.stamina = this.playerState.maxStamina;
        for (const enemy of this.enemies) {
          if (enemy.dead) continue;
          enemy.health = enemy.maxHealth;
          enemy.state = 'patrol';
          enemy.aggroTimer = 0;
          enemy.strikeIn = 0;
        }
        this.target = null;
        this.combatTimer = 0;
        this.enterPlay();
      }
    }));
  }

  // ============================================================== RESIZE ====
  resize(width, height) {
    // A narrow panel needs a wider field of view, or the valley feels like a
    // corridor.
    const aspect = width / height;
    this.camera.fov = aspect < 1 ? 82 : 68;
    this.camera.updateProjectionMatrix();
  }

  // ============================================================= DISPOSE ====
  dispose() {
    this.input?.dispose();
    this.player?.dispose();
    this.effects?.dispose();
    this.snow?.dispose();
    this.sky?.dispose();
    this.aurora?.dispose();
    for (const enemy of this.enemies) enemy.dispose();
    this.enemies.length = 0;
    for (const item of this.groundItems) {
      item.group.traverse((object) => {
        if (object.geometry) object.geometry.dispose();
        if (object.material) object.material.dispose();
      });
    }
    this.groundItems.length = 0;
    if (this.camera.parent) this.camera.parent.remove(this.camera);
    clearHUD();
    clearColliders();
    resetCharacterCaches();
    resetSceneryCache();
    disposeTextures();
  }
}

// ============================================================ HELPERS =======
const _tmpA = new THREE.Vector3();
const _tmpB = new THREE.Vector3();
const _tmpC = new THREE.Vector3();

/// What a chest holds. Rolled once when created, so opening it twice is
/// impossible and the contents are fixed for the session.
function chestContents(id) {
  switch (id) {
    case 'ruins':
      return [
        { id: 'ancient_relic', qty: 1 },
        { id: 'potion_health_large', qty: 2 },
        { id: 'arrows', qty: 1 },
        { gold: 140 }
      ];
    case 'camp':
      return [
        { id: 'steel_axe', qty: 1 },
        { id: 'bandit_trove', qty: 1 },
        { id: 'arrows', qty: 2 },
        { gold: 85 }
      ];
    default:
      return [{ gold: 40 }, { id: 'potion_magicka', qty: 1 }, { id: 'arrows', qty: 1 }];
  }
}
