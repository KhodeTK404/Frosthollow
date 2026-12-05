# Nordic Realm

A first-person (with a third-person toggle) open-world action RPG set in the
valley of Frosthollow: snow, pine forest, a river, a village, a barrow full of
draugr, a ring of ancient stones, a bandit camp and one dragon.

Everything you see is generated in code — there are no image, model or audio
files. Terrain, textures, characters, the soundtrack and the wind are all built
at runtime.

## Running it

Open the project's preview with **Run**. There is no build step: the browser
loads `index.html`, then `src/main.js`, and every other module from there.

On a phone, play it from GitHub instead — the repository is mirrored to a public
one, which a CDN serves as a web page:

- <https://rawcdn.githack.com/KhodeTK404/Frosthollow/main/index.html>

The first visit shows a "One more step" notice; tap **Open the page** once, then
add it to the home screen. The mirror lives at
<https://github.com/KhodeTK404/Frosthollow>, and `main` there must be pushed
whenever `pc` moves here, or the CDN keeps serving the older game.

## Controls

| Action | Desktop | Touch |
|---|---|---|
| Move | `W A S D` / arrow keys | left joystick |
| Look | mouse (pointer lock) | drag anywhere on the world |
| Sprint | `Shift` | push the joystick to its rim |
| Jump | `Space` | jump button |
| Attack | left click | sword button |
| Block | right click (shield equipped) | shield button |
| Interact / talk / loot | `E` | hand button |
| Inventory & skills | `Tab` | book button |
| Journal | `J` | — |
| Pause | `Esc` or `P` | pause button |
| Weapon slots | `1` sword/axe, `2` bow, `3` fireball, `4` frostbite, `5` healing | the HUD hotbar shows the slot |
| Cycle weapon | `Q` | — |
| Toggle spell / melee | `F` | — |
| Third person | `V` | — |
| Sneak | hold `C` | — |
| Quick potion | `R` | — |
| Music on/off | `M` | Options |

## The shape of the code

| File | What it holds |
|---|---|
| `src/main.js` | renderer, camera, frame loop |
| `src/scene.js` | the Scene base class and the manager that runs one at a time |
| `src/scenes/GameScene.js` | the valley: build order, game modes, the update loop, save/load |
| `src/game/terrain.js` | the height function, chunked mesh, water, land colouring |
| `src/game/sky.js` | sky dome, sun and moon, stars, snowfall, aurora, day cycle |
| `src/game/scenery.js` | instanced forest, rocks and grass; village, barrow, ruins, camp |
| `src/game/characters.js` | procedural humanoids, wolf and dragon, first-person arms |
| `src/game/player.js` | player state (stats, inventory, skills) and the body/camera |
| `src/game/enemies.js` | wolf, bandit and draugr AI, and the dragon's flight and breath |
| `src/game/combat.js` | projectiles, particle pools, ground loot, chests |
| `src/game/npcs.js` | villagers and their idle behaviour |
| `src/game/quests.js` | quest state machine |
| `src/game/data.js` | items, spells, skills, enemy stats, quests, dialogue |
| `src/game/ui.js` | HUD and every menu, built as DOM over the canvas |
| `src/game/input.js` | keyboard, mouse, pointer lock and the touch controls |
| `src/game/audio.js` | Web Audio wind, music sequencer and sound effects |
| `src/game/collision.js` | static boxes and circles that walkers are pushed out of |
| `src/textures.js` | every canvas-painted texture |
| `src/noise.js` | value noise, fBm, ridged noise, seeded RNG |

## Where to look first

- **The world feels too big / too empty:** `WORLD` in `terrain.js` sets the size,
  and the counts at the top of `buildWorld()` in `GameScene.js` set how many
  trees, rocks and grass tufts there are.
- **Combat numbers:** `ENEMY_DEFS` and the weapon entries in `data.js`.
- **Difficulty:** `PlayerState` in `player.js` (health, regeneration, armour).
- **Draw calls:** the per-mesh material cloning in `Enemy.build()` is what makes
  enemies individually flash red; it costs one material per body part and is the
  first thing to revisit if a low-end phone struggles.
