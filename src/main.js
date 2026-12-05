// Entry point: the renderer, the camera and the frame loop, and nothing else.
// Gameplay lives in scenes under src/scenes/.

import * as THREE from 'three';
import { SceneManager } from './scene.js';
import { GameScene } from './scenes/GameScene.js';

const stage = document.getElementById('stage');

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance'
});

// Phones report a device pixel ratio of 3, which means rendering nine times the
// pixels for a difference nobody can see and a frame rate everybody can.
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setClearColor(0x9fc4e8);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
stage.appendChild(renderer.domElement);

// Far has to reach the sky dome (radius 700) or the horizon is clipped and the
// sky renders as a black band.
const camera = new THREE.PerspectiveCamera(68, 1, 0.08, 1200);
camera.position.set(0, 40, 60);
camera.lookAt(0, 6, 0);

// On window so the running game can be inspected from outside the module graph.
window.game = new SceneManager(renderer, camera, stage);

// There is no console here: an exception that escapes a frame leaves a black
// screen and nothing to read. The first one is printed into the page instead,
// naming the file and the line, so a failure can be reported rather than
// guessed at.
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

try {
  window.game.start(GameScene);
  window.game.run();
} catch (error) {
  reportError('The game could not start', error?.stack ?? String(error));
}
