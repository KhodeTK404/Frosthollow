// ============================================================================
// QUESTS — the state machine behind the journal.
//
// A quest is { status: available | active | done, progress, count }. The scene
// calls notify() for the events the valley produces (a bandit died, the player
// spoke to Jorunn) and the quest system decides what that completes.
// ============================================================================

import { QUESTS, ITEMS } from './data.js';
import { audio } from './audio.js';

export class QuestSystem {
  constructor(game) {
    this.game = game;
    this.state = {};
    for (const id of Object.keys(QUESTS)) {
      const quest = QUESTS[id];
      this.state[id] = {
        id,
        status: 'available',
        progress: 0,
        count: quest.objective.count ?? 0,
        stepText: quest.objective.text
      };
    }
    this.tracked = null;
  }

  activeList() {
    return Object.values(this.state).filter((entry) => entry.status === 'active');
  }

  start(id, { silent = false } = {}) {
    const entry = this.state[id];
    if (!entry || entry.status === 'active' || entry.status === 'done') return false;
    entry.status = 'active';
    entry.progress = 0;
    this.tracked = id;
    audio.play('quest');
    if (!silent) this.game.hud?.toast(`Quest started: ${QUESTS[id].title}`, 4);
    return true;
  }

  /// Advances every active quest that matches `kind`/`target`.
  notify(kind, target) {
    const completed = [];
    for (const entry of Object.values(this.state)) {
      if (entry.status !== 'active') continue;
      const quest = QUESTS[entry.id];
      if (quest.objective.kind !== kind || quest.objective.target !== target) continue;

      entry.progress += 1;
      if (entry.progress >= (entry.count || 1)) {
        completed.push(entry.id);
      } else {
        this.game.hud?.toast(`${quest.title}: ${entry.progress} / ${entry.count}`, 2.6);
      }
    }
    for (const id of completed) this.complete(id);
    return completed;
  }

  complete(id) {
    const entry = this.state[id];
    if (!entry || entry.status === 'done') return;
    const quest = QUESTS[id];
    entry.status = 'done';

    const player = this.game.player;
    const state = player.state;
    if (quest.reward.gold) state.gold += quest.reward.gold;
    if (quest.reward.item && ITEMS[quest.reward.item]) {
      state.addItem(quest.reward.item, 1);
      this.game.hud?.toast(`Received ${ITEMS[quest.reward.item].name}`, 4);
    }
    if (quest.reward.xp) {
      const result = state.addXp(quest.reward.xp);
      if (result.gained > 0) {
        this.game.hud?.toast(`Level up! You are now level ${result.level}.`, 5);
        audio.play('levelup');
      }
    }
    audio.play('quest');
    this.game.hud?.toast(`Quest complete: ${quest.title}`, 5);
    this.game.hud?.toast(`Reward: ${quest.reward.gold} gold`, 4);

    // The dragon quest unlocks the others' epilogue, and the letter hands in.
    this.game.onQuestComplete?.(id);
  }

  isDone(id) {
    return this.state[id]?.status === 'done';
  }

  isActive(id) {
    return this.state[id]?.status === 'active';
  }

  toJSON() {
    return JSON.parse(JSON.stringify(this.state));
  }

  fromJSON(data) {
    if (!data) return;
    Object.assign(this.state, data);
  }
}
