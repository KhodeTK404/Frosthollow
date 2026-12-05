// ============================================================================
// DATA — items, spells, skills, enemies, quests and the villagers.
//
// Kept apart from the logic that uses it so the numbers can be tuned in one
// place. Nothing here touches Three.js or the DOM; it is plain objects.
// ============================================================================

// ----------------------------------------------------------------- ITEMS ---
// type:  weapon | shield | armor | potion | misc
// slot:  where an equipped item sits on the character
export const ITEMS = {
  // One-handed weapons.
  iron_sword: {
    name: 'Iron Sword', type: 'weapon', kind: 'sword', slot: 'mainhand',
    dmg: 14, swing: 1.0, value: 55, desc: 'A soldier’s blade, notched from honest use.'
  },
  steel_sword: {
    name: 'Steel Sword', type: 'weapon', kind: 'sword', slot: 'mainhand',
    dmg: 20, swing: 1.02, value: 130, desc: 'Folded steel from the smithy at Whiterun.'
  },
  ebony_sword: {
    name: 'Ebony Blade', type: 'weapon', kind: 'sword', slot: 'mainhand',
    dmg: 31, swing: 1.08, value: 620, desc: 'Black as a midwinter night, and just as cold.'
  },
  iron_axe: {
    name: 'Iron Axe', type: 'weapon', kind: 'axe', slot: 'mainhand',
    dmg: 18, swing: 0.72, value: 70, desc: 'Heavy enough to split shield and skull alike.'
  },
  steel_axe: {
    name: 'Steel Axe', type: 'weapon', kind: 'axe', slot: 'mainhand',
    dmg: 25, swing: 0.76, value: 165, desc: 'A woodcutter’s tool put to a darker trade.'
  },
  hunting_bow: {
    name: 'Hunting Bow', type: 'weapon', kind: 'bow', slot: 'mainhand',
    dmg: 16, swing: 1.0, value: 65, desc: 'Elm and sinew. Quiet, and patient.'
  },
  ebony_bow: {
    name: 'Ebony Bow', type: 'weapon', kind: 'bow', slot: 'mainhand',
    dmg: 27, swing: 1.0, value: 480, desc: 'Draws heavy, hits like a falling star.'
  },

  // Shields and armour.
  iron_shield: {
    name: 'Iron Shield', type: 'shield', slot: 'offhand',
    armor: 12, value: 55, desc: 'Banded oak behind an iron boss.'
  },
  fur_helmet: { name: 'Fur Helmet', type: 'armor', slot: 'head', armor: 4, value: 22, desc: 'Warm, if a little fragrant.' },
  fur_armor: { name: 'Fur Armor', type: 'armor', slot: 'body', armor: 9, value: 40, desc: 'Wolfhide stitched with gut thread.' },
  fur_bracers: { name: 'Fur Bracers', type: 'armor', slot: 'hands', armor: 3, value: 18, desc: 'Keeps the bowstring off bare skin.' },
  fur_boots: { name: 'Fur Boots', type: 'armor', slot: 'feet', armor: 3, value: 18, desc: 'Quiet on snow and on stone.' },
  iron_helmet: { name: 'Iron Helmet', type: 'armor', slot: 'head', armor: 9, value: 60, desc: 'Dented, but it kept the last owner’s thoughts in.' },
  iron_armor: { name: 'Iron Armor', type: 'armor', slot: 'body', armor: 18, value: 140, desc: 'Scale over leather. Heavy, and glad of it.' },
  iron_bracers: { name: 'Iron Bracers', type: 'armor', slot: 'hands', armor: 7, value: 45, desc: 'Cold iron, colder mornings.' },
  iron_boots: { name: 'Iron Boots', type: 'armor', slot: 'feet', armor: 7, value: 45, desc: 'They ring on stone like a bell.' },

  // Potions.
  potion_health: { name: 'Potion of Healing', type: 'potion', value: 30, heal: 45, desc: 'Restores 45 health.' },
  potion_health_large: { name: 'Draught of Vigour', type: 'potion', value: 80, heal: 90, desc: 'Restores 90 health.' },
  potion_magicka: { name: 'Potion of Magicka', type: 'potion', value: 32, magicka: 45, desc: 'Restores 45 magicka.' },
  potion_stamina: { name: 'Potion of Stamina', type: 'potion', value: 26, stamina: 50, desc: 'Restores 50 stamina.' },

  // Quest and loot items.
  sealed_letter: { name: 'Sealed Letter', type: 'misc', value: 0, quest: true, desc: 'Addressed to Jorunn the herbalist, in the Jarl’s hand.' },
  wolf_pelt: { name: 'Wolf Pelt', type: 'misc', value: 14, desc: 'Thick grey winter fur.' },
  dragon_scale: { name: 'Dragon Scale', type: 'misc', value: 220, desc: 'It is still warm. It should not be warm.' },
  ancient_relic: { name: 'Ancient Relic', type: 'misc', value: 180, desc: 'A rune-cut stone humming faintly at the edge of hearing.' },
  bandit_trove: { name: 'Stolen Strongbox Key', type: 'misc', value: 40, desc: 'Somewhere out there is a lock it still fits.' },
  // Arrows never sit in the satchel: picking them up adds to the quiver.
  arrows: { name: 'Arrow Bundle', type: 'misc', value: 2, arrows: 10, desc: 'Ten arrows, fletched with grey goose feather.' }
};

export const STARTING_INVENTORY = [
  { id: 'iron_sword', qty: 1 },
  { id: 'hunting_bow', qty: 1 },
  { id: 'iron_shield', qty: 1 },
  { id: 'fur_armor', qty: 1 },
  { id: 'fur_boots', qty: 1 },
  { id: 'potion_health', qty: 3 },
  { id: 'potion_magicka', qty: 2 },
  { id: 'potion_stamina', qty: 2 }
];

// --------------------------------------------------------------- SPELLS ---
export const SPELLS = {
  fireball: {
    name: 'Fireball', school: 'destruction', cost: 24, damage: 38, speed: 34,
    color: 0xff7a1f, desc: 'A roaring sphere of flame. Explodes on impact.'
  },
  frostbite: {
    name: 'Frostbite', school: 'destruction', cost: 16, damage: 22, speed: 46,
    color: 0x8fd3f4, desc: 'A shard of winter that slows what it strikes.'
  },
  healing: {
    name: 'Healing', school: 'restoration', cost: 26, heal: 48,
    color: 0xffe08a, desc: 'Closes wounds with a warm golden light.'
  }
};

// --------------------------------------------------------------- SKILLS ---
export const SKILL_KEYS = ['onehanded', 'archery', 'destruction', 'restoration', 'sneak'];

export const SKILLS = {
  onehanded: {
    name: 'One-Handed',
    desc: 'Swords and axes swing harder and crit more often.',
    perks: [
      { id: 'oh1', name: 'Armsman', cost: 1, desc: '+20% one-handed damage' },
      { id: 'oh2', name: 'Fighting Stance', cost: 2, desc: '−25% stamina per swing' },
      { id: 'oh3', name: 'Blade Dance', cost: 3, desc: '+15% critical chance, doubled crits' }
    ]
  },
  archery: {
    name: 'Archery',
    desc: 'Bows hit harder and arrows fly straighter.',
    perks: [
      { id: 'ar1', name: 'Overdraw', cost: 1, desc: '+25% bow damage' },
      { id: 'ar2', name: 'Eagle Eye', cost: 2, desc: 'Arrows travel faster and drop less' },
      { id: 'ar3', name: 'Power Shot', cost: 3, desc: 'Arrows stagger enemies back' }
    ]
  },
  destruction: {
    name: 'Destruction',
    desc: 'Fire and frost burn brighter and cost less.',
    perks: [
      { id: 'de1', name: 'Augmented Flames', cost: 1, desc: '+25% spell damage' },
      { id: 'de2', name: 'Destruction Dual', cost: 2, desc: '−20% magicka cost' },
      { id: 'de3', name: 'Deep Freeze', cost: 3, desc: 'Frost slows enemies twice as long' }
    ]
  },
  restoration: {
    name: 'Restoration',
    desc: 'Healing magic grows stronger, magicka returns faster.',
    perks: [
      { id: 're1', name: 'Regeneration', cost: 1, desc: '+30% healing' },
      { id: 're2', name: 'Respite', cost: 2, desc: 'Magicka regenerates 40% faster' },
      { id: 're3', name: 'Ward', cost: 3, desc: 'Blocking also cuts spell damage' }
    ]
  },
  sneak: {
    name: 'Sneak',
    desc: 'Move unheard. Strike from behind for double damage.',
    perks: [
      { id: 'sn1', name: 'Stealth', cost: 1, desc: 'Enemies notice you 35% later' },
      { id: 'sn2', name: 'Muffled Movement', cost: 2, desc: 'Sprinting makes far less noise' },
      { id: 'sn3', name: 'Assassin’s Blade', cost: 3, desc: 'Sneak attacks deal triple damage' }
    ]
  }
};

// -------------------------------------------------------------- ENEMIES ---
export const ENEMY_DEFS = {
  wolf: {
    name: 'Frost Wolf', health: 52, damage: 9, speed: 6.4, detect: 30, attackRange: 2.6,
    cooldown: 1.35, xp: 40, skill: 'onehanded', scale: 1, gold: [2, 9],
    loot: [{ id: 'wolf_pelt', chance: 0.6 }], fleeBelow: 0.15
  },
  bandit: {
    name: 'Bandit Marauder', health: 95, damage: 15, speed: 4.2, detect: 32, attackRange: 3.0,
    cooldown: 1.7, xp: 65, skill: 'onehanded', scale: 1, gold: [8, 26],
    loot: [{ id: 'potion_health', chance: 0.35 }, { id: 'fur_boots', chance: 0.2 }, { id: 'arrows', chance: 0.6 }], fleeBelow: 0.22
  },
  draugr: {
    name: 'Draugr Deathless', health: 130, damage: 19, speed: 3.6, detect: 14, attackRange: 3.0,
    cooldown: 1.9, xp: 90, skill: 'onehanded', scale: 1, gold: [5, 20],
    loot: [{ id: 'ancient_relic', chance: 0.28 }, { id: 'potion_health', chance: 0.4 }], fleeBelow: 0.12
  },
  dragon: {
    name: 'Kravvyn the Frost-Winged', health: 1500, damage: 26, speed: 11, detect: 75, attackRange: 8,
    cooldown: 3.4, xp: 900, skill: 'destruction', scale: 1, gold: [400, 400],
    loot: [{ id: 'dragon_scale', chance: 1 }, { id: 'ebony_bow', chance: 1 }], fleeBelow: 0.0
  }
};

// --------------------------------------------------------------- QUESTS ---
// objective.kind: kill | talk | reach
export const QUESTS = {
  bandits: {
    id: 'bandits',
    title: 'Bandits on the Road',
    giver: 'sigrid',
    desc: 'A bandit crew has made camp in the southern pines and is robbing travellers on the village road.',
    objective: { kind: 'kill', target: 'bandit', count: 3, text: 'Slay the bandits at the southern camp' },
    reward: { gold: 90, xp: 140, item: 'fur_bracers' }
  },
  cave: {
    id: 'cave',
    title: 'The Barrow Beneath the Fell',
    giver: 'halvar',
    desc: 'The old barrow to the west has opened, and the draugr inside have begun to stir.',
    objective: { kind: 'kill', target: 'draugr', count: 4, text: 'Slay the draugr in the barrow' },
    reward: { gold: 150, xp: 240, item: 'steel_sword' }
  },
  letter: {
    id: 'letter',
    title: 'A Letter for Jorunn',
    giver: 'halvar',
    desc: 'Jarl Halvar asks that you carry a sealed letter to Jorunn the herbalist.',
    objective: { kind: 'talk', target: 'jorunn', text: 'Deliver the letter to Jorunn' },
    reward: { gold: 60, xp: 90, item: 'potion_health_large' }
  },
  dragon: {
    id: 'dragon',
    title: 'The Winged Shadow',
    giver: 'halvar',
    desc: 'A dragon has taken the northern peak. The village will not survive its hunger.',
    objective: { kind: 'kill', target: 'dragon', count: 1, text: 'Slay Kravvyn the Frost-Winged' },
    reward: { gold: 500, xp: 800, item: 'ebony_sword' }
  }
};

export const FIRST_QUESTS = ['bandits', 'letter'];

// ----------------------------------------------------------------- NPCS ---
// Positions are in world XZ; the builder drops each one onto the terrain.
export const NPCS = [
  {
    id: 'halvar', name: 'Jarl Halvar', title: 'Jarl of Frosthollow',
    x: 4, z: -9.5, yaw: 0.0,
    cloak: 0x2c3c58, tunic: 0x6b5a44, hair: 0xd8d2c4, skin: 0xd9b291, beard: 0xc9c2b4,
    merchant: null
  },
  {
    id: 'jorunn', name: 'Jorunn', title: 'Herbalist',
    x: -15.5, z: 12, yaw: 2.4,
    cloak: 0x3f6b4a, tunic: 0x7a6a4a, hair: 0x8a4a22, skin: 0xe0bb9a, beard: null,
    merchant: 'herbalist'
  },
  {
    id: 'bjorn', name: 'Bjorn Ironhand', title: 'Blacksmith',
    x: 18, z: 9.5, yaw: -2.2,
    cloak: 0x4a3626, tunic: 0x8a7a62, hair: 0x3a2c1e, skin: 0xc9a07a, beard: 0x5a4230,
    merchant: 'smith'
  },
  {
    id: 'sigrid', name: 'Sigrid', title: 'Farmer',
    x: -12, z: 26, yaw: 1.2,
    cloak: 0x6b4a5a, tunic: 0x8a7a5a, hair: 0xd6b06a, skin: 0xe4c2a2, beard: null,
    merchant: null
  },
  {
    id: 'egil', name: 'Old Egil', title: 'Keeper of Tales',
    x: 14, z: 24, yaw: -1.0,
    cloak: 0x3a3a48, tunic: 0x5a5040, hair: 0xe8e4dc, skin: 0xcfae8c, beard: 0xe8e4dc,
    merchant: null
  }
];

// Merchant stock, priced at `value`; the merchant buys at 45%.
export const MERCHANT_STOCK = {
  smith: ['steel_sword', 'steel_axe', 'iron_armor', 'iron_helmet', 'iron_bracers', 'iron_boots', 'iron_shield', 'hunting_bow'],
  herbalist: ['potion_health', 'potion_health_large', 'potion_magicka', 'potion_stamina']
};

// ------------------------------------------------------------ DIALOGUE ---
/// Builds an NPC's dialogue from the current quest state.
/// Returns { text, options: [{ label, action }] } where action is
/// { type:'node', node } | { type:'quest', id } | { type:'shop' } |
/// { type:'turnin', id } | { type:'close' }.
export function dialogueFor(npcId, game) {
  const q = game.questState.state;
  const has = (id) => q[id] && q[id].status === 'active';
  const done = (id) => q[id] && q[id].status === 'done';
  const notStarted = (id) => !q[id] || q[id].status === 'available';

  const close = { label: 'Farewell.', action: { type: 'close' } };

  if (npcId === 'halvar') {
    const options = [];
    if (npcsHasLetter(game)) {
      options.push({
        label: 'I have the letter. I’ll take it to Jorunn.',
        action: { type: 'close' }
      });
    } else if (notStarted('letter')) {
      options.push({
        label: 'You had a letter for the herbalist?',
        action: { type: 'quest', id: 'letter' }
      });
    }
    if (notStarted('cave')) {
      options.push({ label: 'You spoke of the barrow.', action: { type: 'quest', id: 'cave' } });
    } else if (has('cave')) {
      options.push({
        label: 'The barrow is not yet clear.',
        action: { type: 'node', node: 'Aye. Take a torch, and do not go alone. Or do — the draugr care little either way.' }
      });
    }
    if (notStarted('dragon')) {
      options.push({ label: 'And the dragon on the peak?', action: { type: 'quest', id: 'dragon' } });
    } else if (has('dragon')) {
      options.push({
        label: 'The dragon still flies.',
        action: { type: 'node', node: 'Then it will come down to feed, and this hall will be its table. Bring it down first.' }
      });
    }
    if (done('dragon')) {
      options.push({
        label: 'The dragon is slain, Jarl.',
        action: { type: 'node', node: 'Then the skalds will sing of Frosthollow for a hundred winters. You have my thanks, and my gold.' }
      });
    }
    options.push({ label: 'What is this place?', action: { type: 'node', node: 'Frosthollow. Nine houses, one well, and a stubbornness older than the stones. We have held this valley since before the dragons woke.' } });
    options.push(close);
    return {
      name: 'Jarl Halvar',
      text: npcsHasLetter(game)
        ? 'Still here? The snow will not carry that letter for you.'
        : 'Come in from the cold. There is meat, and there is work — though I would not blame you for wanting the meat alone.',
      options
    };
  }

  if (npcId === 'jorunn') {
    const options = [];
    if (npcsHasLetter(game)) {
      options.push({
        label: 'A letter from the Jarl.',
        action: { type: 'turnin', id: 'letter' }
      });
    }
    if (has('letter')) {
      options.push({ label: 'The Jarl asked me to bring you a letter.', action: { type: 'node', node: 'He did? Then hand it here, and stop dripping on my floor.' } });
    }
    options.push({ label: 'Let me look at your wares.', action: { type: 'shop' } });
    options.push({ label: 'What is there to know about these plants?', action: { type: 'node', node: 'Snowberries for frost, blisterwort for the blood, and nightshade for men who ask too many questions.' } });
    options.push(close);
    return {
      name: 'Jorunn',
      text: 'Mind the bundle by the door — that is not firewood, it is my winter stock of frost salts.',
      options
    };
  }

  if (npcId === 'bjorn') {
    return {
      name: 'Bjorn Ironhand',
      text: 'Steel or leather, friend? The steel I forge. The leather I sold to the last fellow who thought he could fight.',
      options: [
        { label: 'Show me your weapons.', action: { type: 'shop' } },
        { label: 'Can you sharpen this?', action: { type: 'node', node: 'For coin I can make it sing. For free I can tell you to swing it harder.' } },
        { label: 'Any work for a blade?', action: { type: 'node', node: 'Bandits in the southern pines. The Jarl is fretting about them. Go see him.' } },
        close
      ]
    };
  }

  if (npcId === 'sigrid') {
    const options = [];
    if (notStarted('bandits')) {
      options.push({ label: 'You look troubled.', action: { type: 'quest', id: 'bandits' } });
    } else if (has('bandits')) {
      options.push({ label: 'The bandits are still out there.', action: { type: 'node', node: 'Then they will come for the sheep again tonight. Please. I have three left.' } });
    }
    options.push({ label: 'A good harvest?', action: { type: 'node', node: 'Turnips and frost. The frost did better this year.' } });
    options.push(close);
    return {
      name: 'Sigrid',
      text: 'You have the look of someone the wolves have not met yet. Mind the treeline.',
      options
    };
  }

  // Old Egil — the one who explains the world.
  return {
    name: 'Old Egil',
    text: 'Sit, sit. You will want to hear about the barrow, everyone always does, and nobody ever wants to go there.',
    options: [
      {
        label: 'Tell me of the ruins to the east.',
        action: { type: 'node', node: 'Old stones. The Nords raised them before they learned to write their own names. Pillars in a ring, and a chest the clever ones never found.' }
      },
      {
        label: 'How does one fight a dragon?',
        action: { type: 'node', node: 'Not in the air. Bring it down first — frost to slow it, arrows to make it angry. Then, when it lands, get under the wings and do not stop cutting.' }
      },
      {
        label: 'What lies north of the pass?',
        action: { type: 'node', node: 'Cold, and a peak the dragons favour. If you see a shadow cross the sun, do not stand still to admire it.' }
      },
      {
        label: 'Any advice for a traveller?',
        action: { type: 'node', node: 'Tap a potion before a fight, not after. Block with the shield you paid for. And never sprint uphill with wolves behind you — they have four legs and you have two.' }
      },
      close
    ]
  };
}

export function npcsHasLetter(game) {
  const slot = game.player.state.inventory.find((entry) => entry.id === 'sealed_letter');
  return !!slot && slot.qty > 0;
}
