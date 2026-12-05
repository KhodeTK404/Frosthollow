// ============================================================================
// TEXTURES — everything is drawn into a canvas at load time.
//
// There are no image files in this project, so every surface that needs more
// than a flat colour gets a small CanvasTexture painted here: wood grain,
// stone, thatch, fur, cloth, a soft glow for particles, and the snowfall dot.
// Each one is cached, so a hundred houses share a single GPU upload.
// ============================================================================

import * as THREE from 'three';

const cache = new Map();

/// Builds (once) and returns a canvas texture by name.
function make(key, width, height, paint, { repeat = [1, 1], srgb = true, wrap = true } = {}) {
  if (cache.has(key)) return cache.get(key);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  paint(ctx, width, height);

  const texture = new THREE.CanvasTexture(canvas);
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  if (wrap) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeat[0], repeat[1]);
  }
  texture.anisotropy = 4;
  cache.set(key, texture);
  return texture;
}

function noiseOverlay(ctx, w, h, strength, alpha = 0.5) {
  const image = ctx.getImageData(0, 0, w, h);
  const data = image.data;
  for (let i = 0; i < data.length; i += 4) {
    const n = (Math.random() - 0.5) * strength;
    data[i] = Math.max(0, Math.min(255, data[i] + n));
    data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + n));
    data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + n));
  }
  ctx.putImageData(image, 0, 0);
  // A few darker streaks read as weathering rather than random static.
  ctx.globalAlpha = alpha;
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? '#000' : '#fff';
    ctx.fillRect(Math.random() * w, Math.random() * h, Math.random() * w * 0.4, 1);
  }
  ctx.globalAlpha = 1;
}

/// Vertical planks with dark gaps and knots — houses, fences, barrels.
export function woodTexture() {
  return make('wood', 128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#5a4128';
    ctx.fillRect(0, 0, w, h);
    const planks = 4;
    const pitch = w / planks;
    for (let i = 0; i < planks; i++) {
      const shade = 0.78 + Math.random() * 0.34;
      ctx.fillStyle = `rgb(${Math.floor(96 * shade)},${Math.floor(70 * shade)},${Math.floor(43 * shade)})`;
      ctx.fillRect(i * pitch + 1, 0, pitch - 2, h);
      // Grain.
      ctx.strokeStyle = 'rgba(40,26,14,0.35)';
      ctx.lineWidth = 1;
      for (let g = 0; g < 6; g++) {
        const gx = i * pitch + 3 + Math.random() * (pitch - 6);
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        for (let y = 0; y <= h; y += 8) ctx.lineTo(gx + Math.sin(y * 0.12 + g) * 1.6, y);
        ctx.stroke();
      }
      // Seam shadow.
      ctx.fillStyle = 'rgba(20,12,6,0.55)';
      ctx.fillRect(i * pitch, 0, 1.5, h);
    }
    noiseOverlay(ctx, w, h, 16);
  }, { repeat: [1, 1] });
}

/// Grey blocky stone with mortar lines — ruins, cave walls, the well.
export function stoneTexture() {
  return make('stone', 128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#7d7f80';
    ctx.fillRect(0, 0, w, h);
    const rows = 5;
    const rowH = h / rows;
    for (let r = 0; r < rows; r++) {
      const cols = 3 + (r % 2);
      const colW = w / cols;
      for (let c = 0; c < cols; c++) {
        const shade = 0.72 + Math.random() * 0.42;
        ctx.fillStyle = `rgb(${Math.floor(126 * shade)},${Math.floor(128 * shade)},${Math.floor(132 * shade)})`;
        ctx.fillRect(c * colW + 1.5, r * rowH + 1.5, colW - 3, rowH - 3);
      }
    }
    noiseOverlay(ctx, w, h, 26);
  }, { repeat: [1, 1] });
}

/// Dark damp cave rock.
export function caveRockTexture() {
  return make('caverock', 128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#3b3a38';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 140; i++) {
      const shade = 30 + Math.random() * 55;
      ctx.fillStyle = `rgba(${shade},${shade - 2},${shade - 6},0.8)`;
      const r = 4 + Math.random() * 18;
      ctx.beginPath();
      ctx.arc(Math.random() * w, Math.random() * h, r, 0, Math.PI * 2);
      ctx.fill();
    }
    noiseOverlay(ctx, w, h, 30);
  });
}

/// Straw thatch for the roofs.
export function thatchTexture() {
  return make('thatch', 128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#6b5a34';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      const shade = 0.6 + Math.random() * 0.7;
      ctx.strokeStyle = `rgba(${Math.floor(140 * shade)},${Math.floor(118 * shade)},${Math.floor(70 * shade)},0.85)`;
      ctx.lineWidth = 1;
      const x = Math.random() * w;
      const y = Math.random() * h;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (Math.random() - 0.5) * 6, y + 6 + Math.random() * 8);
      ctx.stroke();
    }
  });
}

/// Wolf and bear hide — mottled brown.
export function furTexture() {
  return make('fur', 64, 64, (ctx, w, h) => {
    ctx.fillStyle = '#6a5a4a';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 500; i++) {
      const shade = 0.55 + Math.random() * 0.8;
      ctx.fillStyle = `rgba(${Math.floor(96 * shade)},${Math.floor(84 * shade)},${Math.floor(68 * shade)},0.9)`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 1, 2 + Math.random() * 3);
    }
  });
}

/// Woven cloth for banners, tunics and saddle blankets.
export function clothTexture(base = '#2f4a6b') {
  return make(`cloth-${base}`, 64, 64, (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(0,0,0,0.16)';
    for (let i = 0; i < w; i += 3) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, h);
      ctx.stroke();
    }
    noiseOverlay(ctx, w, h, 12);
  });
}

/// Soft radial glow, drawn to a sprite for particles and pickups.
export function glowTexture() {
  return make('glow', 64, 64, (ctx, w, h) => {
    const gradient = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
  }, { wrap: false });
}

/// A single snowflake: a soft round dot, not a hard square.
export function flakeTexture() {
  return make('flake', 32, 32, (ctx, w, h) => {
    const gradient = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.5, 'rgba(255,255,255,0.7)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
  }, { wrap: false });
}

/// Running water: long horizontal ripples, scrolled by the water material.
export function waterTexture() {
  const texture = make('water', 128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#25566e';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 80; i++) {
      const y = Math.random() * h;
      ctx.strokeStyle = `rgba(${150 + Math.random() * 80},${200 + Math.random() * 55},${235},${0.06 + Math.random() * 0.16})`;
      ctx.lineWidth = 1 + Math.random() * 2;
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= w; x += 8) ctx.lineTo(x, y + Math.sin(x * 0.1 + i) * 2.2);
      ctx.stroke();
    }
  }, { repeat: [8, 8] });
  return texture;
}

/// Parchment sheet used behind the journal and dialogue panels.
export function parchmentTexture() {
  return make('parchment', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#d9c9a3';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) {
      ctx.fillStyle = `rgba(${150 + Math.random() * 60},${130 + Math.random() * 50},${90 + Math.random() * 40},0.14)`;
      const r = 6 + Math.random() * 40;
      ctx.beginPath();
      ctx.arc(Math.random() * w, Math.random() * h, r, 0, Math.PI * 2);
      ctx.fill();
    }
    noiseOverlay(ctx, w, h, 14, 0.25);
  });
}

/// Frees every cached texture. Called when a scene tears down.
export function disposeTextures() {
  for (const texture of cache.values()) texture.dispose();
  cache.clear();
}
