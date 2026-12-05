// ============================================================================
// UI — the HUD, the menus, the inventory and journal, dialogue and the shop.
//
// Three has no text and no hit-testing, so every readout and every button is a
// DOM element in #hud. This file builds them once and updates them in place;
// it never re-creates a node per frame.
// ============================================================================

import * as THREE from 'three';
import { ITEMS, SPELLS, SKILLS, SKILL_KEYS, QUESTS, MERCHANT_STOCK } from './data.js';
import { EQUIP_SLOTS as PLAYER_SLOTS } from './player.js';
import { hasTouchScreen } from './input.js';
import { audio } from './audio.js';

const hud = () => document.getElementById('hud');
const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

// ============================================================================
// HUD
// ============================================================================
export class HUD {
  constructor(game) {
    this.game = game;
    this.damageNodes = [];
    this.build();
  }

  build() {
    clearHUD();
    const host = hud();

    // ---- compass
    this.compass = el('div');
    this.compass.id = 'compass';
    const needle = el('div', 'needle');
    this.compass.appendChild(needle);
    // The mark strip: cardinals and intercardinals, positioned by angle.
    this.compassMarks = [];
    const marks = [
      { label: 'N', angle: Math.PI, card: true },
      { label: 'NE', angle: Math.PI * 0.75 },
      { label: 'E', angle: Math.PI * 0.5, card: true },
      { label: 'SE', angle: Math.PI * 0.25 },
      { label: 'S', angle: 0, card: true },
      { label: 'SW', angle: -Math.PI * 0.25 },
      { label: 'W', angle: -Math.PI * 0.5, card: true },
      { label: 'NW', angle: -Math.PI * 0.75 }
    ];
    for (const mark of marks) {
      const node = el('div', `mark${mark.card ? ' card' : ''}`, mark.label);
      this.compass.appendChild(node);
      this.compassMarks.push({ node, angle: mark.angle });
    }
    host.appendChild(this.compass);

    // ---- crosshair
    const cross = el('div');
    cross.id = 'crosshair';
    cross.appendChild(el('span', 'dot'));
    host.appendChild(cross);
    this.crosshair = cross;

    // ---- bars
    const bars = el('div');
    bars.id = 'bars';
    this.healthBar = this.makeBar('health', 'Health');
    this.magickaBar = this.makeBar('magicka', 'Magicka');
    this.staminaBar = this.makeBar('stamina', 'Stamina');
    bars.append(this.healthBar.wrap, this.magickaBar.wrap, this.staminaBar.wrap);
    host.appendChild(bars);

    // ---- status row
    const status = el('div');
    status.id = 'statusrow';
    this.goldEl = el('div', 'gold', '25 gold');
    this.weaponEl = el('div', 'wep', 'Iron Sword');
    this.levelEl = el('div', 'lvl', 'Level 1');
    this.hotbarEl = el('div', 'hotbar');
    status.append(this.goldEl, this.weaponEl, this.levelEl, this.hotbarEl);
    host.appendChild(status);
    this.hotbar = [];
    for (let i = 0; i < 5; i++) {
      const slot = el('div', 'slot', String(i + 1));
      this.hotbarEl.appendChild(slot);
      this.hotbar.push(slot);
    }

    // ---- quest tracker
    this.tracker = el('div');
    this.tracker.id = 'tracker';
    host.appendChild(this.tracker);

    // ---- interaction prompt
    this.prompt = el('div');
    this.prompt.id = 'prompt';
    host.appendChild(this.prompt);

    // ---- target health bar
    this.targetBar = el('div');
    this.targetBar.id = 'targetbar';
    this.targetName = el('div', 'tb-name', '');
    this.targetTrack = el('div', 'tb-track');
    this.targetFill = el('div', 'tb-fill');
    this.targetTrack.appendChild(this.targetFill);
    this.targetBar.append(this.targetName, this.targetTrack);
    host.appendChild(this.targetBar);

    // ---- toasts
    this.toasts = el('div');
    this.toasts.id = 'toasts';
    host.appendChild(this.toasts);

    // ---- damage numbers
    this.dmgLayer = el('div');
    this.dmgLayer.id = 'dmgLayer';
    host.appendChild(this.dmgLayer);

    // ---- damage flash and vignette
    this.flash = el('div');
    this.flash.id = 'damageFlash';
    host.appendChild(this.flash);

    const vignette = el('div');
    vignette.id = 'vignette';
    host.appendChild(vignette);

    // ---- menu root: screens are children of this, above the HUD
    this.screenRoot = el('div');
    this.screenRoot.id = 'screens';
    host.appendChild(this.screenRoot);

    this.refreshHotbar();
  }

  makeBar(kind, label) {
    const wrap = el('div', `bar ${kind}`);
    const fill = el('i');
    const text = el('span', 'bar-label', label);
    wrap.append(fill, text);
    return { wrap, fill, text };
  }

  // ---------------------------------------------------------------- update --
  update(dt, player, extra) {
    const state = player.state;

    // Bars, as percentages of their maximum.
    this.healthBar.fill.style.width = `${Math.max(0, (state.health / state.maxHealth) * 100)}%`;
    this.magickaBar.fill.style.width = `${Math.max(0, (state.magicka / state.maxMagicka) * 100)}%`;
    this.staminaBar.fill.style.width = `${Math.max(0, (state.stamina / state.maxStamina) * 100)}%`;

    this.goldEl.textContent = `${state.gold} gold`;
    this.levelEl.textContent = `Level ${state.level}${state.skillPoints > 0 ? ` — ${state.skillPoints} point${state.skillPoints > 1 ? 's' : ''}` : ''}`;

    // The weapon readout names what is actually in hand.
    if (state.activeWeapon === 'spell') {
      this.weaponEl.textContent = SPELLS[state.spellSlot].name;
    } else if (state.activeWeapon === 'bow') {
      this.weaponEl.textContent = `${state.equippedName()} · ${state.arrows} arrows`;
    } else {
      this.weaponEl.textContent = state.equippedName();
    }

    // Compass: marks are placed by the angle between the player's facing and
    // the bearing of that cardinal. Anything beyond the half-fov is hidden.
    const facing = (player.yaw % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    const width = this.compass.clientWidth || 320;
    const half = Math.PI / 2; // 90° either side of the centre of the strip
    for (const mark of this.compassMarks) {
      // A mark to the right of the facing direction has a smaller bearing,
      // because turning right lowers the yaw.
      let delta = facing - mark.angle;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      if (Math.abs(delta) > half) {
        mark.node.style.display = 'none';
      } else {
        mark.node.style.display = '';
        mark.node.style.left = `${50 + (delta / half) * 50}%`;
        mark.node.style.opacity = String(1 - Math.abs(delta / half) * 0.55);
      }
    }

    // Quest tracker.
    const active = this.game.questState.activeList?.() ?? [];
    if (active.length) {
      this.tracker.style.display = '';
      const primary = active[0];
      const quest = QUESTS[primary.id];
      const done = primary.count ? Math.min(primary.progress, primary.count) : 0;
      const total = primary.count || 1;
      this.tracker.replaceChildren(
        el('b', null, quest.title),
        el('div', null, primary.stepText ?? quest.objective.text),
        el('div', null, primary.count ? `${done} / ${total}` : '')
      );
    } else {
      this.tracker.style.display = 'none';
    }

    // Interaction prompt.
    if (extra.prompt) {
      this.prompt.style.display = 'block';
      const key = this.promptKey();
      this.prompt.innerHTML = `${key ? `<kbd>${key}</kbd>` : ''}${extra.prompt}`;
    } else {
      this.prompt.style.display = 'none';
    }

    // Target bar.
    if (extra.target && !extra.target.dead) {
      this.targetBar.style.display = 'block';
      this.targetName.textContent = extra.target.name;
      this.targetFill.style.width = `${Math.max(0, (extra.target.health / extra.target.maxHealth) * 100)}%`;
      this.targetBar.style.opacity = extra.targetCombatTime > 0 ? '1' : '0.35';
    } else {
      this.targetBar.style.display = 'none';
    }

    // Crosshair dims while blocking or when a menu is open.
    this.crosshair.style.opacity = player.blocking ? '0.35' : '0.85';

    // Damage flash decay.
    if (this.flashTime > 0) {
      this.flashTime -= dt;
      this.flash.style.opacity = String(Math.max(0, this.flashTime) * 0.9);
    }

    this.updateDamageNumbers(dt);
  }

  // --------------------------------------------------------------- helpers --
  promptKey() {
    return hasTouchScreen() ? '' : 'E';
  }

  refreshHotbar() {
    const state = this.game.player.state;
    this.hotbar.forEach((slot, i) => {
      slot.classList.toggle('on', i === this.hotbarIndex());
    });
  }

  hotbarIndex() {
    const state = this.game.player.state;
    if (state.activeWeapon === 'bow') return 1;
    if (state.activeWeapon === 'spell') {
      return state.spellSlot === 'fireball' ? 2 : state.spellSlot === 'frostbite' ? 3 : 4;
    }
    return 0;
  }

  toast(message, duration = 3.4) {
    const node = el('div', 'toast', message);
    node.style.animationDuration = `${duration}s`;
    this.toasts.appendChild(node);
    setTimeout(() => node.remove(), duration * 1000 + 60);
    // Keep the list short.
    while (this.toasts.children.length > 3) this.toasts.firstChild.remove();
  }

  flashDamage() {
    this.flashTime = 0.35;
    this.flash.style.opacity = '0.9';
  }

  /// A floating number over a world position, projected into screen space.
  /// `kind` is 'damage', 'crit', 'hurt' or 'heal'.
  damageNumber(worldPosition, amount, kind = 'damage') {
    const sign = kind === 'heal' ? '+' : '-';
    const node = el('div', `dmg ${kind}`, `${sign}${Math.round(amount)}`);
    this.dmgLayer.appendChild(node);
    this.damageNodes.push({
      node,
      world: worldPosition.clone(),
      life: 0,
      maxLife: 0.85,
      driftX: (Math.random() - 0.5) * 50,
      driftY: -46 - Math.random() * 24
    });
    while (this.damageNodes.length > 14) {
      const old = this.damageNodes.shift();
      old.node.remove();
    }
  }

  updateDamageNumbers(dt) {
    if (!this.damageNodes.length) return;
    const camera = this.game.camera;
    const width = window.innerWidth;
    const height = window.innerHeight;
    for (let i = this.damageNodes.length - 1; i >= 0; i--) {
      const entry = this.damageNodes[i];
      entry.life += dt;
      const t = entry.life / entry.maxLife;
      if (t >= 1) {
        entry.node.remove();
        this.damageNodes.splice(i, 1);
        continue;
      }
      _projection.copy(entry.world).project(camera);
      if (_projection.z > 1) {
        entry.node.style.display = 'none';
        continue;
      }
      entry.node.style.display = '';
      const x = (_projection.x * 0.5 + 0.5) * width + entry.driftX * t;
      const y = (-_projection.y * 0.5 + 0.5) * height + entry.driftY * t;
      entry.node.style.left = `${x}px`;
      entry.node.style.top = `${y}px`;
      entry.node.style.opacity = String(1 - t * t);
      entry.node.style.transform = `translate(-50%, -50%) scale(${1 + (1 - t) * 0.25})`;
    }
  }

  /// Hides the in-world readouts behind the main menu. The vignette stays.
  setVisible(visible) {
    for (const id of ['compass', 'crosshair', 'bars', 'statusrow', 'tracker', 'prompt', 'targetbar', 'toasts']) {
      const node = document.getElementById(id);
      if (node) node.style.visibility = visible ? '' : 'hidden';
    }
  }

  showScreen(node) {
    this.screenRoot.replaceChildren(node);
  }

  hideScreen() {
    this.screenRoot.replaceChildren();
  }
}

const _projection = new THREE.Vector3();

// ============================================================================
// SCREENS
// ============================================================================
export function buildMainMenu({ onNew, onContinue, onLoad, onSettings, hasSave }) {
  const screen = el('div', 'screen');
  const card = el('div', 'menu-card');
  card.appendChild(el('h1', 'menu-title', 'Nordic Realm'));
  card.appendChild(el('div', 'menu-sub', 'Frosthollow · Children of the Snow'));

  const start = el('button', 'btn', 'New Game');
  start.addEventListener('click', () => { audio.init(); audio.play('menu'); onNew(); });
  card.appendChild(start);

  const cont = el('button', 'btn', 'Resume');
  cont.disabled = !hasSave?.();
  cont.addEventListener('click', () => { audio.init(); onContinue(); });
  card.appendChild(cont);

  const load = el('button', 'btn ghost', 'Load Saved Character');
  load.addEventListener('click', () => { audio.play('menu'); onLoad(); });
  card.appendChild(load);

  const settings = el('button', 'btn ghost', 'Options');
  settings.addEventListener('click', () => onSettings());
  card.appendChild(settings);

  card.appendChild(el('div', 'menu-line'));
  card.appendChild(el('div', 'hint',
    hasTouchScreen()
      ? 'Tap to look. The stick walks, the sword swings, the shield blocks.'
      : 'WASD to move · mouse to look · left click attacks · right click blocks · Tab inventory · Esc pause'
  ));

  screen.appendChild(card);
  return screen;
}

export function buildPauseMenu({ onResume, onInventory, onJournal, onSkills, onOptions, onSave, onQuit, hasSave }) {
  const screen = el('div', 'screen');
  const card = el('div', 'menu-card');
  card.appendChild(el('h2', 'menu-title', 'Paused'));
  card.appendChild(el('div', 'menu-sub', 'Frosthollow holds its breath'));

  const entries = [
    ['Resume', onResume],
    ['Inventory & Skills', onInventory],
    ['Journal', onJournal],
    ['Options', onOptions],
    ['Save Game', () => { onSave(); card.querySelector('#saveNote')?.replaceChildren(el('div', 'hint', 'Saved in memory.')); }],
    ['Abandon and Return to Menu', onQuit]
  ];
  for (const [label, action] of entries) {
    const button = el('button', 'btn', label);
    button.addEventListener('click', () => { audio.play('menu'); action(); });
    card.appendChild(button);
  }
  const note = el('div');
  note.id = 'saveNote';
  card.appendChild(note);

  card.appendChild(el('div', 'menu-line'));
  card.appendChild(el('div', 'hint', hasTouchScreen()
    ? 'Progress is held in memory only: a reload clears it.'
    : 'Esc or P to resume · progress is held in memory only'));
  screen.appendChild(card);
  return screen;
}

export function buildDeathScreen({ onLoad, onNew, stats, hasSave }) {
  const screen = el('div', 'screen');
  const card = el('div', 'menu-card');
  card.appendChild(el('h1', 'death-title', 'You Died'));
  card.appendChild(el('div', 'death-sub', stats.cause ?? 'The cold took you'));
  card.appendChild(el('div', 'hint',
    `Level ${stats.level} · ${stats.gold} gold · ${stats.kills} foes slain · ${stats.quests} quests done`
  ));

  const load = el('button', 'btn', 'Load Last Save');
  load.disabled = !hasSave;
  load.addEventListener('click', () => { audio.play('menu'); onLoad(); });
  card.appendChild(load);

  const revive = el('button', 'btn ghost', 'Rise Again at Frosthollow');
  revive.addEventListener('click', () => { audio.play('menu'); onNew(); });
  card.appendChild(revive);

  screen.appendChild(card);
  return screen;
}

export function buildOptions({ settings, onChange, onBack }) {
  const screen = el('div', 'screen');
  const panel = el('div', 'panel');
  const head = el('div', 'panel-head');
  head.appendChild(el('h2', null, 'Options'));
  const back = el('button', 'btn small', 'Back');
  back.addEventListener('click', () => { audio.play('menu'); onBack(); });
  head.appendChild(back);
  panel.appendChild(head);

  const body = el('div', 'panel-body');
  const rows = [
    { key: 'sensitivity', label: 'Look sensitivity', min: 0.5, max: 2.5, step: 0.1 },
    { key: 'volume', label: 'Master volume', min: 0, max: 1, step: 0.05 }
  ];
  for (const row of rows) {
    const wrap = el('div');
    wrap.style.margin = '14px 0';
    const label = el('div', 'detail', row.label);
    label.style.marginBottom = '6px';
    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(row.min);
    input.max = String(row.max);
    input.step = String(row.step);
    input.value = String(settings[row.key]);
    input.style.width = '100%';
    input.addEventListener('input', () => onChange(row.key, parseFloat(input.value)));
    wrap.append(label, input);
    body.appendChild(wrap);
  }

  const toggles = [
    { key: 'music', label: 'Music' },
    { key: 'thirdPerson', label: 'Third-person camera (V)' },
    { key: 'invertY', label: 'Invert vertical look' }
  ];
  for (const toggle of toggles) {
    const button = el('button', 'btn ghost', `${toggle.label}: ${settings[toggle.key] ? 'On' : 'Off'}`);
    button.addEventListener('click', () => {
      const value = !settings[toggle.key];
      onChange(toggle.key, value);
      button.textContent = `${toggle.label}: ${value ? 'On' : 'Off'}`;
      audio.play('click');
    });
    body.appendChild(button);
  }

  panel.appendChild(body);
  screen.appendChild(panel);
  return screen;
}

// ============================================================================
// INVENTORY
// ============================================================================
export function buildInventory({ game, onClose, onEquip, onUse, onPerk, initialTab = 'Weapons', onTabChange }) {
  const state = game.player.state;
  const screen = el('div', 'screen');
  const panel = el('div', 'panel');

  const head = el('div', 'panel-head');
  head.appendChild(el('h2', null, 'Character'));
  const status = el('div', 'detail',
    `${state.gold} gold · Level ${state.level} · ${state.skillPoints} skill point${state.skillPoints === 1 ? '' : 's'}`
  );
  head.appendChild(status);
  const close = el('button', 'btn small', 'Close');
  close.addEventListener('click', () => { audio.play('click'); onClose(); });
  head.appendChild(close);
  panel.appendChild(head);

  const body = el('div', 'panel-body');
  const tabs = el('div', 'tabs');
  const tabNames = ['Weapons', 'Armour', 'Potions', 'Misc', 'Skills'];
  const content = el('div');
  let activeTab = tabNames.includes(initialTab) ? initialTab : 'Weapons';

  const render = () => {
    content.replaceChildren(...(activeTab === 'Skills'
      ? [buildSkillTree(game, onPerk)]
      : [buildItemList(state, activeTab, onEquip, onUse)]));
    for (const tab of tabs.children) tab.classList.toggle('on', tab.textContent === activeTab);
  };

  for (const name of tabNames) {
    const tab = el('div', 'tab', name);
    tab.addEventListener('click', () => {
      audio.play('click');
      activeTab = name;
      onTabChange?.(name);
      render();
    });
    tabs.appendChild(tab);
  }

  body.append(tabs, content);
  panel.appendChild(body);
  screen.appendChild(panel);
  render();
  return screen;
}

function buildItemList(state, tab, onEquip, onUse) {
  const wrap = el('div', 'cols');

  const wantedType = tab === 'Weapons' ? (item) => item.type === 'weapon' || item.type === 'shield'
    : tab === 'Armour' ? (item) => item.type === 'armor'
      : tab === 'Potions' ? (item) => item.type === 'potion'
        : (item) => item.type === 'misc';

  const entries = state.inventory.filter((entry) => ITEMS[entry.id] && wantedType(ITEMS[entry.id]));

  const left = el('div');
  const list = el('div', 'list');
  const detail = el('div', 'detail');
  let selected = entries.length ? entries[0].id : null;

  const showDetail = (id) => {
    const item = ITEMS[id];
    if (!item) {
      detail.replaceChildren(el('div', 'empty', 'Nothing selected.'));
      return;
    }
    const equipped = PLAYER_SLOTS.some((slot) => state.equipped[slot] === id);
    detail.replaceChildren(
      el('h3', null, item.name),
      el('div', 'sub', `${item.type}${item.slot ? ` · ${item.slot}` : ''}`),
      el('div', null, item.desc ?? ''),
      el('div', 'stat', item.dmg ? `Damage ${item.dmg}` : ''),
      el('div', 'stat', item.armor ? `Armour ${item.armor}` : ''),
      el('div', 'stat', `Value ${item.value} gold`),
      el('div', 'stat', equipped ? 'Equipped' : '')
    );

    if (item.type === 'potion') {
      const use = el('button', 'btn small', 'Drink');
      use.addEventListener('click', () => { onUse(id); });
      detail.appendChild(use);
    } else if (item.type === 'weapon' || item.type === 'shield' || item.type === 'armor') {
      const button = el('button', 'btn small', equipped ? 'Unequip' : 'Equip');
      button.addEventListener('click', () => { onEquip(id, !equipped); });
      detail.appendChild(button);
    }
  };

  if (!entries.length) {
    list.appendChild(el('div', 'empty', `Nothing in ${tab.toLowerCase()}.`));
  }

  for (const entry of entries) {
    const item = ITEMS[entry.id];
    const row = el('button', 'item-row');
    const equipped = PLAYER_SLOTS.some((slot) => state.equipped[slot] === entry.id);
    if (equipped) row.classList.add('on');

    const leftCol = el('span');
    leftCol.appendChild(document.createTextNode(item.name));
    if (entry.qty > 1) leftCol.appendChild(el('span', 'val', ` ×${entry.qty}`));
    leftCol.appendChild(el('span', 'sub', item.desc ?? ''));
    row.appendChild(leftCol);

    const marks = [];
    if (item.dmg) marks.push(`${item.dmg} dmg`);
    if (item.armor) marks.push(`${item.armor} ar`);
    marks.push(`${item.value}g`);
    row.appendChild(el('span', 'val', marks.join(' · ')));

    row.addEventListener('click', () => {
      selected = entry.id;
      for (const child of list.children) child.classList.remove('on');
      row.classList.add('on');
      showDetail(entry.id);
      audio.play('click');
    });
    list.appendChild(row);
  }

  left.appendChild(list);
  wrap.append(left, detail);
  if (selected) showDetail(selected);
  else showDetail(null);
  return wrap;
}

function buildSkillTree(game, onPerk) {
  const state = game.player.state;
  const wrap = el('div');

  const head = el('div', 'detail');
  head.style.marginBottom = '10px';
  head.textContent = `Level ${state.level} · ${state.skillPoints} unspent skill point${state.skillPoints === 1 ? '' : 's'} · ${state.xp} / ${state.xpForLevel()} XP to next level`;
  wrap.appendChild(head);

  for (const key of SKILL_KEYS) {
    const skill = state.skills[key];
    const def = SKILLS[key];
    const card = el('div', 'skill');

    const header = el('div', 'skill-head');
    header.append(el('h3', null, def.name), el('span', null, `level ${skill.level} · ${skill.xp}/100`));
    card.appendChild(header);

    const bar = el('div', 'skill-bar');
    const fill = el('i');
    fill.style.width = `${skill.xp}%`;
    bar.appendChild(fill);
    card.appendChild(bar);

    card.appendChild(el('div', 'detail', def.desc));

    for (const perk of def.perks) {
      const owned = skill.perks.includes(perk.id);
      const row = el('div', `perk${owned ? ' owned' : ''}`);
      const info = el('div');
      info.append(el('b', null, perk.name), document.createTextNode(` — ${perk.desc}`));
      row.appendChild(info);

      if (owned) {
        row.appendChild(el('span', null, 'Known'));
      } else {
        const button = el('button', 'mini-btn', `${perk.cost} pt${perk.cost > 1 ? 's' : ''}`);
        button.disabled = state.skillPoints < perk.cost;
        button.addEventListener('click', () => onPerk(key, perk.id));
        row.appendChild(button);
      }
      card.appendChild(row);
    }
    wrap.appendChild(card);
  }
  return wrap;
}

// ============================================================================
// JOURNAL
// ============================================================================
export function buildJournal({ game, onClose }) {
  const screen = el('div', 'screen');
  const panel = el('div', 'panel');

  const head = el('div', 'panel-head');
  head.appendChild(el('h2', null, 'Journal'));
  const close = el('button', 'btn small', 'Close');
  close.addEventListener('click', () => { audio.play('click'); onClose(); });
  head.appendChild(close);
  panel.appendChild(head);

  const body = el('div', 'panel-body');
  const quests = Object.values(QUESTS);
  const active = quests.filter((q) => game.questState.state[q.id]?.status === 'active');
  const done = quests.filter((q) => game.questState.state[q.id]?.status === 'done');

  if (!active.length && !done.length) {
    body.appendChild(el('div', 'empty', 'No quests yet. Speak to the Jarl of Frosthollow, or to anyone in the village square.'));
  }

  for (const quest of active) {
    const progress = game.questState.state[quest.id];
    const card = el('div', 'quest');
    card.appendChild(el('h3', null, quest.title));
    card.appendChild(el('p', null, quest.desc));
    const objective = el('div', 'obj', quest.objective.text);
    if (progress.count) objective.textContent += `   (${Math.min(progress.progress, progress.count)} / ${progress.count})`;
    card.appendChild(objective);
    card.appendChild(el('div', 'reward', `Reward: ${quest.reward.gold} gold, ${quest.reward.xp} XP${quest.reward.item ? `, ${ITEMS[quest.reward.item].name}` : ''}`));
    body.appendChild(card);
  }

  if (done.length) {
    body.appendChild(el('h2', null, 'Completed'));
    for (const quest of done) {
      const card = el('div', 'quest done');
      card.appendChild(el('h3', null, quest.title));
      card.appendChild(el('div', 'obj done', quest.objective.text));
      body.appendChild(card);
    }
  }

  panel.appendChild(body);
  screen.appendChild(panel);
  return screen;
}

// ============================================================================
// DIALOGUE
// ============================================================================
export function buildDialogue({ name, text, options, onChoose, onClose }) {
  const screen = el('div', 'screen');
  screen.style.background = 'linear-gradient(to top, rgba(4,6,10,0.72), transparent 55%)';
  screen.style.alignItems = 'flex-end';
  screen.style.paddingBottom = 'max(10vh, 70px)';

  const card = el('div', 'dlg-card');
  card.appendChild(el('div', 'dlg-who', name));
  card.appendChild(el('div', 'dlg-text', text));

  options.forEach((option, index) => {
    const button = el('button', 'dlg-opt', `${index + 1}. ${option.label}`);
    button.addEventListener('click', () => { audio.play('click'); onChoose(option); });
    card.appendChild(button);
  });

  screen.appendChild(card);
  screen.addEventListener('click', (event) => {
    if (event.target === screen) onClose();
  });
  return screen;
}

// ============================================================================
// SHOP
// ============================================================================
export function buildShop({ game, npcId, onClose, onBuy, onSell }) {
  const state = game.player.state;
  const screen = el('div', 'screen');
  const panel = el('div', 'panel');

  const head = el('div', 'panel-head');
  head.appendChild(el('h2', null, npcId === 'smith' ? 'Bjorn’s Forge' : 'Jorunn’s Herbs'));
  const gold = el('div', 'detail', `${state.gold} gold`);
  head.appendChild(gold);
  const close = el('button', 'btn small', 'Leave');
  close.addEventListener('click', () => { audio.play('click'); onClose(); });
  head.appendChild(close);
  panel.appendChild(head);

  const body = el('div', 'panel-body');
  const cols = el('div', 'cols');

  const rebuild = () => {
    gold.textContent = `${state.gold} gold`;

    const buyCol = el('div');
    buyCol.appendChild(el('h3', null, 'For Sale'));
    const stock = MERCHANT_STOCK[npcId] ?? [];
    for (const id of stock) {
      const item = ITEMS[id];
      if (!item) continue;
      const row = el('div', 'shop-row');
      const label = el('div');
      label.append(el('span', null, item.name), el('span', 'sub', item.desc ?? ''));
      row.appendChild(label);
      const right = el('div');
      right.style.display = 'flex';
      right.style.alignItems = 'center';
      right.style.gap = '8px';
      right.appendChild(el('span', 'price', `${item.value}g`));
      const buy = el('button', 'mini-btn', 'Buy');
      buy.disabled = state.gold < item.value;
      buy.addEventListener('click', () => onBuy(npcId, id, item.value));
      right.appendChild(buy);
      row.appendChild(right);
      buyCol.appendChild(row);
    }

    const sellCol = el('div');
    sellCol.appendChild(el('h3', null, 'Your Satchel'));
    const sellable = state.inventory.filter((entry) => {
      const item = ITEMS[entry.id];
      return item && !item.quest && item.value > 0;
    });
    if (!sellable.length) sellCol.appendChild(el('div', 'empty', 'Nothing worth selling.'));
    for (const entry of sellable) {
      const item = ITEMS[entry.id];
      const price = Math.max(1, Math.floor(item.value * 0.45));
      const row = el('div', 'shop-row');
      const label = el('div');
      label.textContent = `${item.name}${entry.qty > 1 ? ` ×${entry.qty}` : ''}`;
      row.appendChild(label);
      const right = el('div');
      right.style.display = 'flex';
      right.style.alignItems = 'center';
      right.style.gap = '8px';
      right.appendChild(el('span', 'price', `${price}g`));
      const sell = el('button', 'mini-btn', 'Sell');
      sell.addEventListener('click', () => onSell(entry.id, price));
      right.appendChild(sell);
      row.appendChild(right);
      sellCol.appendChild(row);
    }

    cols.replaceChildren(buyCol, sellCol);
  };

  cols.style.maxHeight = '56vh';
  cols.style.overflowY = 'auto';
  body.appendChild(cols);
  panel.appendChild(body);
  screen.appendChild(panel);

  shopRebuilders.set(game, rebuild);
  rebuild();
  return screen;
}

// The shop screen needs to redraw itself after every transaction.
const shopRebuilders = new WeakMap();
export function rebuildShop(game) {
  shopRebuilders.get(game)?.();
}

// ============================================================================
// MISC
// ============================================================================
export function clearHUD() {
  const host = hud();
  if (host) host.replaceChildren();
}

export function showLoading(message) {
  const host = hud();
  const screen = el('div', 'screen');
  const card = el('div', 'menu-card');
  card.appendChild(el('h1', 'menu-title', 'Nordic Realm'));
  card.appendChild(el('div', 'menu-sub', message));
  screen.appendChild(card);
  host.replaceChildren(screen);
}
