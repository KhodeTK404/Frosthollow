// Opens the game in headless Chromium and prints every error it reports.
//
// The game is written on a phone, where nothing shows a console: a black page
// there is a stack trace nobody can read. This runs the page in CI and prints
// the console, the uncaught errors and the page's own error overlay instead.

import { spawn } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';
import puppeteer from 'puppeteer';

const server = spawn('python3', ['-m', 'http.server', '8080'], { stdio: 'ignore' });
await wait(1500);

const browser = await puppeteer.launch({
  args: [
    '--no-sandbox',
    '--enable-unsafe-swiftshader',
    '--use-gl=angle',
    '--use-angle=swiftshader'
  ]
});

const page = await browser.newPage();
await page.setViewport({ width: 900, height: 600 });

const lines = [];
page.on('console', (message) => lines.push(`console.${message.type()}: ${message.text()}`));
page.on('pageerror', (error) => lines.push(`pageerror: ${error.stack ?? error.message}`));
page.on('requestfailed', (request) => {
  lines.push(`requestfailed: ${request.url()} ${request.failure()?.errorText ?? ''}`);
});

await page.goto('http://127.0.0.1:8080/index.html', { waitUntil: 'load' });
// The world takes a moment: terrain chunks, scenery instances and enemies.
await wait(12000);

const state = await page.evaluate(() => {
  const overlay = document.querySelector('pre');
  const canvas = document.querySelector('#stage canvas');
  return {
    overlay: overlay ? overlay.textContent : '',
    canvas: canvas ? `${canvas.width}x${canvas.height}` : 'none',
    hudNodes: document.getElementById('hud')?.childElementCount ?? 0,
    mode: window.game?.scene?.mode ?? 'no scene'
  };
});

console.log(lines.join('\n'));
console.log('overlay:', state.overlay || '(none)');
console.log('canvas:', state.canvas);
console.log('hud children:', state.hudNodes);
console.log('game mode:', state.mode);

await browser.close();
server.kill();

const failed = lines.some((line) => line.startsWith('pageerror') || line.startsWith('console.error'));
process.exit(failed || state.overlay ? 1 : 0);
