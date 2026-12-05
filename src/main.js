// Entry point: the renderer, the camera and the frame loop, and nothing else.
// Gameplay lives in scenes under src/scenes/.

import * as THREE from 'three';

const stage = document.getElementById('stage');

// There is no console here: an exception that escapes a frame, or a module that
// fails to parse, leaves a black screen and nothing to read. Both are printed
// into the page instead, naming the file, so a failure can be reported rather
// than guessed at.
function reportError(title, detail) {
  const box = document.createElement('pre');
  box.textContent = `${title}\n\n${detail}`;
  Object.assign(box.style, {
    position: 'fixed',
    inset: '0',
    margin: '0',
    padding: '24px',
    font: '13px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace',
    color: '#ffd9d9',
    background: 'rgba(12, 10, 14, 0.94)',
    whiteSpace: 'pre-wrap',
    overflow: 'auto',
    zIndex: '99'
  });
  document.body.appendChild(box);
}

window.addEventListener('error', (event) => {
  if (event.error) reportError(event.message, event.error.stack ?? '');
});
window.addEventListener('unhandledrejection', (event) => {
  reportError('Unhandled rejection', String(event.reason?.stack ?? event.reason));
});

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance'
});

// Phones report a device pixel ratio of 3, which means rendering nine times the
// pixels for a difference nobody can see and a frame rate everybody can.
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setClearColor(0x9fc4e8);
renderer.shadowMap.enabled = true;
// PCFSoftShadowMap is deprecated in r185, where it is PCFShadowMap anyway.
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
stage.appendChild(renderer.domElement);

// Far has to reach the sky dome (radius 700) or the horizon is clipped and the
// sky renders as a black band.
const camera = new THREE.PerspectiveCamera(68, 1, 0.08, 1200);
camera.position.set(0, 40, 60);
camera.lookAt(0, 6, 0);

// The game's modules, loaded one at a time rather than imported at the top of
// this file: a single module that does not parse would take the whole page
// down without a word, and loading them by name turns that into a message that
// names the file. The browser caches them, so the game's own imports below are
// already there.
const MODULES = [
  './noise.js',
  './textures.js',
  './scene.js',
  './game/collision.js',
  './game/data.js',
  './game/characters.js',
  './game/terrain.js',
  './game/sky.js',
  './game/audio.js',
  './game/scenery.js',
  './game/combat.js',
  './game/enemies.js',
  './game/npcs.js',
  './game/quests.js',
  './game/player.js',
  './game/input.js',
  './game/ui.js',
  './scenes/GameScene.js'
];

async function loadGame() {
  for (const path of MODULES) {
    try {
      await import(path);
    } catch (error) {
      reportError(`${path} failed to load`, String(error?.stack ?? error));
      return;
    }
  }

  try {
    const { SceneManager } = await import('./scene.js');
    const { GameScene } = await import('./scenes/GameScene.js');
    // On window so the running game can be inspected from outside the graph.
    window.game = new SceneManager(renderer, camera, stage);
    window.game.start(GameScene);
    window.game.run();
  } catch (error) {
    reportError('The game could not start', String(error?.stack ?? error));
  }
}

loadGame();
