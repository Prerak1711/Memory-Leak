import * as THREE from 'three';

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  emissiveMap?: THREE.CanvasTexture;
}

export interface ArchiveTextureLibrary {
  floor: PBRTextureSet;
  concrete: PBRTextureSet;
  serverRack: PBRTextureSet;
  brushedMetal: PBRTextureSet;
  hazardTrim: THREE.CanvasTexture;
  particleSprite: THREE.CanvasTexture;
  shaftAlpha: THREE.CanvasTexture;
  consoleScreen: THREE.CanvasTexture;
  tableSchematic: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function configureTex(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1,
  maxAnisotropy = 4
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function buildFloorTextures(aniso: number): PBRTextureSet {
  const size = 512;
  const rng = seededRand(101);

  const albedoC = document.createElement('canvas');
  albedoC.width = albedoC.height = size;
  const aCtx = albedoC.getContext('2d')!;

  const roughC = document.createElement('canvas');
  roughC.width = roughC.height = size;
  const rCtx = roughC.getContext('2d')!;

  const bumpC = document.createElement('canvas');
  bumpC.width = bumpC.height = size;
  const bCtx = bumpC.getContext('2d')!;

  // Deep industrial charcoal steel-concrete base
  aCtx.fillStyle = '#0d1219';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#626262';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Large floor plate variation & subtle wet oil patches
  const tiles = 4;
  const step = size / tiles;
  for (let gx = 0; gx < tiles; gx++) {
    for (let gy = 0; gy < tiles; gy++) {
      const shade = 12 + Math.floor(rng() * 10);
      aCtx.fillStyle = `rgb(${shade}, ${shade + 4}, ${shade + 9})`;
      aCtx.fillRect(gx * step + 2, gy * step + 2, step - 4, step - 4);

      const roughVal = 70 + Math.floor(rng() * 58);
      rCtx.fillStyle = `rgb(${roughVal},${roughVal},${roughVal})`;
      rCtx.fillRect(gx * step + 2, gy * step + 2, step - 4, step - 4);
    }
  }

  // Glossy damp streaks for rich specular reflections
  for (let i = 0; i < 42; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rad = 18 + rng() * 68;
    const grad = rCtx.createRadialGradient(x, y, 2, x, y, rad);
    grad.addColorStop(0, 'rgba(26,26,26,0.55)');
    grad.addColorStop(1, 'rgba(90,90,90,0)');
    rCtx.fillStyle = grad;
    rCtx.beginPath();
    rCtx.arc(x, y, rad, 0, Math.PI * 2);
    rCtx.fill();

    const aGrad = aCtx.createRadialGradient(x, y, 2, x, y, rad);
    aGrad.addColorStop(0, 'rgba(6,9,14,0.35)');
    aGrad.addColorStop(1, 'rgba(13,18,25,0)');
    aCtx.fillStyle = aGrad;
    aCtx.beginPath();
    aCtx.arc(x, y, rad, 0, Math.PI * 2);
    aCtx.fill();
  }

  // Fine brushed scratches
  for (let i = 0; i < 800; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const len = 8 + rng() * 48;
    const ang = rng() < 0.85 ? 0 : Math.PI / 2;
    aCtx.strokeStyle = `rgba(148,163,184,${0.015 + rng() * 0.03})`;
    aCtx.lineWidth = 1;
    aCtx.beginPath();
    aCtx.moveTo(x, y);
    aCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    aCtx.stroke();

    bCtx.strokeStyle = `rgba(210,210,210,${0.08 + rng() * 0.1})`;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    bCtx.stroke();
  }

  // Heavy recessed panel seams & corner rivets
  aCtx.strokeStyle = '#05080c';
  aCtx.lineWidth = 3;
  rCtx.strokeStyle = '#c8c8c8';
  rCtx.lineWidth = 4;
  bCtx.strokeStyle = '#202020';
  bCtx.lineWidth = 4;
  for (let i = 0; i <= tiles; i++) {
    const p = i * step;
    [aCtx, rCtx, bCtx].forEach((c) => {
      c.beginPath();
      c.moveTo(p, 0);
      c.lineTo(p, size);
      c.stroke();
      c.beginPath();
      c.moveTo(0, p);
      c.lineTo(size, p);
      c.stroke();
    });
  }

  // Corner bolts + beveled edge highlights
  for (let gx = 0; gx < tiles; gx++) {
    for (let gy = 0; gy < tiles; gy++) {
      const bx = gx * step;
      const by = gy * step;
      aCtx.strokeStyle = 'rgba(100,116,139,0.22)';
      aCtx.lineWidth = 1;
      aCtx.strokeRect(bx + 4, by + 4, step - 8, step - 8);

      const offsets = [
        [10, 10],
        [step - 10, 10],
        [10, step - 10],
        [step - 10, step - 10],
      ];
      for (const [ox, oy] of offsets) {
        aCtx.fillStyle = '#1e293b';
        aCtx.beginPath();
        aCtx.arc(bx + ox, by + oy, 2.2, 0, Math.PI * 2);
        aCtx.fill();
        bCtx.fillStyle = '#d8d8d8';
        bCtx.beginPath();
        bCtx.arc(bx + ox, by + oy, 2.4, 0, Math.PI * 2);
        bCtx.fill();
      }
    }
  }

  return {
    map: configureTex(albedoC, true, 12, 12, aniso),
    roughnessMap: configureTex(roughC, false, 12, 12, aniso),
    bumpMap: configureTex(bumpC, false, 12, 12, aniso),
  };
}

function buildConcreteTextures(aniso: number): PBRTextureSet {
  const size = 512;
  const rng = seededRand(202);

  const albedoC = document.createElement('canvas');
  albedoC.width = albedoC.height = size;
  const aCtx = albedoC.getContext('2d')!;
  const roughC = document.createElement('canvas');
  roughC.width = roughC.height = size;
  const rCtx = roughC.getContext('2d')!;
  const bumpC = document.createElement('canvas');
  bumpC.width = bumpC.height = size;
  const bCtx = bumpC.getContext('2d')!;

  aCtx.fillStyle = '#26303d';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#b0b0b0';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Board-formed horizontal concrete strata (Control brutalist aesthetic)
  const bands = 8;
  const bh = size / bands;
  for (let i = 0; i < bands; i++) {
    const base = 36 + Math.floor(rng() * 18);
    aCtx.fillStyle = `rgb(${base}, ${base + 6}, ${base + 14})`;
    aCtx.fillRect(0, i * bh, size, bh - 2);
    aCtx.fillStyle = '#11161e';
    aCtx.fillRect(0, (i + 1) * bh - 2, size, 2);

    bCtx.fillStyle = '#383838';
    bCtx.fillRect(0, (i + 1) * bh - 3, size, 3);
  }

  // Fine mineral pitting & moisture streaks
  for (let i = 0; i < 3200; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const s = 1 + rng() * 2.5;
    const bright = rng() > 0.5;
    aCtx.fillStyle = bright ? 'rgba(148,163,184,0.03)' : 'rgba(2,6,12,0.08)';
    aCtx.fillRect(x, y, s, s);
    bCtx.fillStyle = bright ? 'rgba(220,220,220,0.09)' : 'rgba(40,40,40,0.12)';
    bCtx.fillRect(x, y, s, s);
  }

  // Vertical water streaks from seams
  for (let i = 0; i < 24; i++) {
    const x = rng() * size;
    const len = 40 + rng() * 180;
    const grad = aCtx.createLinearGradient(0, 0, 0, len);
    grad.addColorStop(0, 'rgba(4,7,12,0.38)');
    grad.addColorStop(1, 'rgba(4,7,12,0)');
    aCtx.fillStyle = grad;
    aCtx.fillRect(x, (i % 4) * bh, 6 + rng() * 14, len);

    const rGrad = rCtx.createLinearGradient(0, 0, 0, len);
    rGrad.addColorStop(0, 'rgba(65,65,65,0.45)');
    rGrad.addColorStop(1, 'rgba(180,180,180,0)');
    rCtx.fillStyle = rGrad;
    rCtx.fillRect(x, (i % 4) * bh, 8 + rng() * 12, len);
  }

  // Tie-rod holes
  for (let y = bh * 0.5; y < size; y += bh * 2) {
    for (let x = 64; x < size; x += 128) {
      aCtx.fillStyle = '#070a0f';
      aCtx.beginPath();
      aCtx.arc(x, y, 4, 0, Math.PI * 2);
      aCtx.fill();
      bCtx.fillStyle = '#141414';
      bCtx.beginPath();
      bCtx.arc(x, y, 5, 0, Math.PI * 2);
      bCtx.fill();
    }
  }

  return {
    map: configureTex(albedoC, true, 2, 2, aniso),
    roughnessMap: configureTex(roughC, false, 2, 2, aniso),
    bumpMap: configureTex(bumpC, false, 2, 2, aniso),
  };
}

function buildServerRackTextures(aniso: number): PBRTextureSet {
  const w = 256;
  const h = 512;
  const rng = seededRand(303);

  const albedoC = document.createElement('canvas');
  albedoC.width = w;
  albedoC.height = h;
  const aCtx = albedoC.getContext('2d')!;

  const roughC = document.createElement('canvas');
  roughC.width = w;
  roughC.height = h;
  const rCtx = roughC.getContext('2d')!;

  const bumpC = document.createElement('canvas');
  bumpC.width = w;
  bumpC.height = h;
  const bCtx = bumpC.getContext('2d')!;

  const emC = document.createElement('canvas');
  emC.width = w;
  emC.height = h;
  const eCtx = emC.getContext('2d')!;

  aCtx.fillStyle = '#090d13';
  aCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#7c7c7c';
  rCtx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#707070';
  bCtx.fillRect(0, 0, w, h);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);

  // Horizontal server blades (mostly dark anodized metal with sparse status LEDs)
  const units = 22;
  const uh = (h - 24) / units;
  for (let i = 0; i < units; i++) {
    const y = 12 + i * uh;
    const isBlank = rng() < 0.16;
    aCtx.fillStyle = isBlank ? '#0f141c' : '#141b25';
    aCtx.fillRect(14, y + 2, w - 28, uh - 4);
    aCtx.strokeStyle = '#040608';
    aCtx.lineWidth = 2;
    aCtx.strokeRect(14, y + 2, w - 28, uh - 4);

    bCtx.fillStyle = isBlank ? '#505050' : '#a8a8a8';
    bCtx.fillRect(16, y + 3, w - 32, uh - 6);

    if (!isBlank) {
      // Ventilation louvers
      for (let lx = 26; lx < w - 82; lx += 8) {
        aCtx.fillStyle = '#06090e';
        aCtx.fillRect(lx, y + 6, 4, uh - 12);
        bCtx.fillStyle = '#252525';
        bCtx.fillRect(lx, y + 6, 4, uh - 12);
      }
      // Drive latch handle
      aCtx.fillStyle = '#283446';
      aCtx.fillRect(w - 64, y + 5, 22, uh - 10);

      // Sparse, tasteful micro LEDs
      if (rng() < 0.65) {
        const col = rng() < 0.78 ? '#06b6d4' : rng() < 0.9 ? '#f59e0b' : '#ef4444';
        eCtx.fillStyle = col;
        eCtx.fillRect(w - 34, y + Math.floor(uh / 2) - 1, 5, 3);
        aCtx.fillStyle = col;
        aCtx.fillRect(w - 34, y + Math.floor(uh / 2) - 1, 5, 3);
      }
      if (rng() < 0.35) {
        eCtx.fillStyle = '#0891b2';
        eCtx.fillRect(w - 25, y + Math.floor(uh / 2) - 1, 3, 3);
      }
    }
  }

  return {
    map: configureTex(albedoC, true, 1, 1, aniso),
    roughnessMap: configureTex(roughC, false, 1, 1, aniso),
    bumpMap: configureTex(bumpC, false, 1, 1, aniso),
    emissiveMap: configureTex(emC, true, 1, 1, aniso),
  };
}

function buildBrushedMetalTextures(aniso: number): PBRTextureSet {
  const size = 256;
  const rng = seededRand(404);
  const aC = document.createElement('canvas');
  aC.width = aC.height = size;
  const aCtx = aC.getContext('2d')!;
  const rC = document.createElement('canvas');
  rC.width = rC.height = size;
  const rCtx = rC.getContext('2d')!;
  const bC = document.createElement('canvas');
  bC.width = bC.height = size;
  const bCtx = bC.getContext('2d')!;

  aCtx.fillStyle = '#252e3a';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#505050';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 620; i++) {
    const y = rng() * size;
    const alpha = 0.04 + rng() * 0.08;
    aCtx.strokeStyle = rng() > 0.5 ? `rgba(203,213,225,${alpha})` : `rgba(15,23,42,${alpha})`;
    aCtx.beginPath();
    aCtx.moveTo(0, y);
    aCtx.lineTo(size, y);
    aCtx.stroke();

    rCtx.strokeStyle = rng() > 0.5 ? 'rgba(130,130,130,0.22)' : 'rgba(40,40,40,0.22)';
    rCtx.beginPath();
    rCtx.moveTo(0, y);
    rCtx.lineTo(size, y);
    rCtx.stroke();

    bCtx.strokeStyle = rng() > 0.5 ? 'rgba(170,170,170,0.18)' : 'rgba(85,85,85,0.18)';
    bCtx.beginPath();
    bCtx.moveTo(0, y);
    bCtx.lineTo(size, y);
    bCtx.stroke();
  }

  return {
    map: configureTex(aC, true, 2, 2, aniso),
    roughnessMap: configureTex(rC, false, 2, 2, aniso),
    bumpMap: configureTex(bC, false, 2, 2, aniso),
  };
}

function buildHazardTrim(aniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#181c24';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#d97706';
  for (let x = -64; x < 320; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 64);
    ctx.lineTo(x + 22, 64);
    ctx.lineTo(x + 54, 0);
    ctx.lineTo(x + 32, 0);
    ctx.closePath();
    ctx.fill();
  }
  // Scuff darkness over stripes so it looks weathered & industrial
  ctx.fillStyle = 'rgba(10,14,20,0.42)';
  ctx.fillRect(0, 0, 256, 64);
  return configureTex(c, true, 8, 1, aniso);
}

function buildParticleSprite(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.28, 'rgba(200,245,255,0.75)');
  grad.addColorStop(0.65, 'rgba(100,220,255,0.16)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildShaftAlpha(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const vGrad = ctx.createLinearGradient(0, 0, 0, 256);
  vGrad.addColorStop(0, 'rgba(255,255,255,0.0)');
  vGrad.addColorStop(0.18, 'rgba(255,255,255,0.42)');
  vGrad.addColorStop(0.75, 'rgba(255,255,255,0.16)');
  vGrad.addColorStop(1, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, 128, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildConsoleScreen(aniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#040911';
  ctx.fillRect(0, 0, 512, 256);

  ctx.strokeStyle = 'rgba(34,211,238,0.22)';
  ctx.lineWidth = 1;
  for (let x = 24; x < 488; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 24);
    ctx.lineTo(x, 232);
    ctx.stroke();
  }
  for (let y = 24; y < 232; y += 26) {
    ctx.beginPath();
    ctx.moveTo(24, y);
    ctx.lineTo(488, y);
    ctx.stroke();
  }

  // Signal graph
  ctx.strokeStyle = '#22d3ee';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (let x = 28; x <= 320; x += 6) {
    const y = 132 + Math.sin(x * 0.055) * 28 + Math.cos(x * 0.14) * 12;
    if (x === 28) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Header & readout bars
  ctx.fillStyle = '#67e8f9';
  ctx.font = 'bold 18px monospace';
  ctx.fillText('SUB-LEVEL 04 // CORE INDEX', 26, 48);
  ctx.fillStyle = 'rgba(245,158,11,0.85)';
  ctx.fillRect(350, 74, 118, 12);
  ctx.fillStyle = 'rgba(34,211,238,0.75)';
  ctx.fillRect(350, 102, 86, 12);
  ctx.fillRect(350, 130, 104, 12);
  ctx.fillStyle = 'rgba(239,68,68,0.7)';
  ctx.fillRect(350, 158, 62, 12);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '13px monospace';
  ctx.fillText('CONTAINMENT: NOMINAL', 26, 212);

  return configureTex(c, true, 1, 1, aniso);
}

function buildTableSchematic(aniso: number): THREE.CanvasTexture {
  const s = 512;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#040a12';
  ctx.fillRect(0, 0, s, s);

  const cx = s / 2;
  const cy = s / 2;
  ctx.strokeStyle = 'rgba(34,211,238,0.28)';
  ctx.lineWidth = 1.5;
  [55, 110, 165, 220].forEach((r) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  });

  // Crosshair & sector arcs
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 32, cy + Math.sin(a) * 32);
    ctx.lineTo(cx + Math.cos(a) * 235, cy + Math.sin(a) * 235);
    ctx.stroke();
  }

  // Highlighted dashed ring
  ctx.setLineDash([12, 8]);
  ctx.strokeStyle = 'rgba(103,232,249,0.65)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 148, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Node links
  const nodes: Array<[number, number]> = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
    nodes.push([cx + Math.cos(a) * 148, cy + Math.sin(a) * 148]);
  }
  ctx.strokeStyle = 'rgba(56,189,248,0.5)';
  ctx.beginPath();
  nodes.forEach(([x, y], i) => {
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.stroke();

  return configureTex(c, true, 1, 1, aniso);
}

function buildContactShadow(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 124);
  grad.addColorStop(0, 'rgba(0,0,0,0.82)');
  grad.addColorStop(0.5, 'rgba(0,0,0,0.4)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createArchiveTextures(renderer: THREE.WebGLRenderer): ArchiveTextureLibrary {
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const floor = buildFloorTextures(aniso);
  const concrete = buildConcreteTextures(aniso);
  const serverRack = buildServerRackTextures(aniso);
  const brushedMetal = buildBrushedMetalTextures(aniso);
  const hazardTrim = buildHazardTrim(aniso);
  const particleSprite = buildParticleSprite();
  const shaftAlpha = buildShaftAlpha();
  const consoleScreen = buildConsoleScreen(aniso);
  const tableSchematic = buildTableSchematic(aniso);
  const contactShadow = buildContactShadow();

  return {
    floor,
    concrete,
    serverRack,
    brushedMetal,
    hazardTrim,
    particleSprite,
    shaftAlpha,
    consoleScreen,
    tableSchematic,
    contactShadow,
    dispose: () => {
      [floor, concrete, serverRack, brushedMetal].forEach((set) => {
        set.map.dispose();
        set.roughnessMap.dispose();
        set.bumpMap.dispose();
        set.emissiveMap?.dispose();
      });
      hazardTrim.dispose();
      particleSprite.dispose();
      shaftAlpha.dispose();
      consoleScreen.dispose();
      tableSchematic.dispose();
      contactShadow.dispose();
    },
  };
}

/**
 * Custom dark cinematic HDR-style reflection environment.
 * Replaces bright white RoomEnvironment so dark metals & concrete remain moody
 * with crisp overhead cyan & warm amber strip specular highlights.
 */
export function createArchiveEnvironmentMap(renderer: THREE.WebGLRenderer): THREE.Texture {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x04070d);

  // Dark room shell
  const shell = new THREE.Mesh(
    new THREE.BoxGeometry(32, 18, 32),
    new THREE.MeshBasicMaterial({ color: 0x090f18, side: THREE.BackSide })
  );
  envScene.add(shell);

  // Overhead cool industrial light strips
  const coolStripMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const cyanStripMat = new THREE.MeshBasicMaterial({ color: 0x67e8f9 });
  [-6, 0, 6].forEach((z, idx) => {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(14, 0.7), idx === 1 ? cyanStripMat : coolStripMat);
    strip.rotation.x = Math.PI / 2;
    strip.position.set(0, 8.6, z);
    envScene.add(strip);
  });

  // Subtle warm industrial tungsten accent panels on side walls for metallic contrast
  const warmMat = new THREE.MeshBasicMaterial({ color: 0xd97706 });
  const warmLeft = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.4), warmMat);
  warmLeft.rotation.y = Math.PI / 2;
  warmLeft.position.set(-15.5, 4.2, 0);
  envScene.add(warmLeft);

  const coolRight = new THREE.Mesh(new THREE.PlaneGeometry(8, 1.8), new THREE.MeshBasicMaterial({ color: 0x0ea5e9 }));
  coolRight.rotation.y = -Math.PI / 2;
  coolRight.position.set(15.5, 3.8, -2);
  envScene.add(coolRight);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(envScene, 0.035);
  pmrem.dispose();
  shell.geometry.dispose();
  (shell.material as THREE.Material).dispose();
  return target.texture;
}
