import * as THREE from 'three';
import type { EvidenceType, MediaType } from '@/shared/types';
import type { ArchiveTextureLibrary } from './textures';
import { preloadEvidenceImage } from '@/lib/evidenceMedia';

export interface SceneEvidenceItem {
  instanceId: string;
  title: string;
  key?: string;
  type: EvidenceType;
  mediaType?: MediaType;
  imageUrl?: string | null;
  cameraId?: string;
  shared: boolean;
  obscured: boolean;
}

interface ShardEntry {
  group: THREE.Group;
  frameMat: THREE.MeshStandardMaterial;
  accentStripMat: THREE.MeshStandardMaterial;
  screenTex: THREE.CanvasTexture;
  hitbox: THREE.Mesh;
  baseAngle: number;
  yOffset: number;
  radius: number;
  signature: string;
}

export interface EvidenceAndTableRig {
  shardsGroup: THREE.Group;
  tableGroup: THREE.Group;
  hitboxes: THREE.Mesh[];
  syncShards: (items: SceneEvidenceItem[]) => void;
  updateShards: (
    dt: number,
    elapsed: number,
    selectedId: string | null,
    hoveredId: string | null,
    distortion: number,
    motionScale: number
  ) => THREE.Vector3 | null;
  updateTable: (
    dt: number,
    elapsed: number,
    visible: boolean,
    slotStates: number[],
    motionScale: number,
    instant?: boolean
  ) => void;
  dispose: () => void;
}

function accentForType(type: EvidenceType, obscured: boolean): string {
  if (obscured) return '#64748b';
  switch (type) {
    case 'visual':
      return '#22d3ee';
    case 'audio':
      return '#34d399';
    case 'written':
      return '#f59e0b';
    case 'corrupted':
      return '#f43f5e';
  }
}

/**
 * High-resolution editorial forensic glass data-slate texture (no chunky neon borders!)
 */
function drawEvidenceCard(canvas: HTMLCanvasElement, item: SceneEvidenceItem, loadedImg?: HTMLImageElement | null): void {
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;
  const accent = accentForType(item.type, item.obscured);

  // Deep translucent slate gradient body
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#0a1220');
  bg.addColorStop(0.5, '#070d17');
  bg.addColorStop(1, '#04080f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Faint diagonal optical glass reflection sheen
  const sheen = ctx.createLinearGradient(0, 0, w, h * 0.65);
  sheen.addColorStop(0, 'rgba(186,230,253,0.065)');
  sheen.addColorStop(0.35, 'rgba(186,230,253,0.01)');
  sheen.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, w, h);

  // Subtle horizontal micro-scanlines
  ctx.fillStyle = 'rgba(255,255,255,0.018)';
  for (let y = 0; y < h; y += 8) ctx.fillRect(0, y, w, 1);

  // Crisp 2px outer hairline + thin accent top bar
  ctx.strokeStyle = 'rgba(148,163,184,0.22)';
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 18, w - 36, h - 36);

  ctx.fillStyle = accent;
  ctx.fillRect(18, 18, w - 36, 6);

  // Small crisp corner reticle marks
  const cs = 22;
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.beginPath();
  // Top-right, bottom-left, bottom-right
  ctx.moveTo(w - 18 - cs, 18);
  ctx.lineTo(w - 18, 18);
  ctx.lineTo(w - 18, 18 + cs);
  ctx.moveTo(18, h - 18 - cs);
  ctx.lineTo(18, h - 18);
  ctx.lineTo(18 + cs, h - 18);
  ctx.moveTo(w - 18 - cs, h - 18);
  ctx.lineTo(w - 18, h - 18);
  ctx.lineTo(w - 18, h - 18 - cs);
  ctx.stroke();

  // Header metadata row
  ctx.fillStyle = accent;
  ctx.font = 'bold 28px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(item.obscured ? 'REDACTED' : item.type.toUpperCase(), 42, 76);

  ctx.fillStyle = 'rgba(148,163,184,0.55)';
  ctx.font = '20px monospace';
  ctx.textAlign = 'right';
  ctx.fillText(item.shared ? 'SHARED FILE' : 'PRIVATE', w - 42, 74);
  ctx.textAlign = 'left';

  ctx.strokeStyle = 'rgba(148,163,184,0.16)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(42, 100);
  ctx.lineTo(w - 42, 100);
  ctx.stroke();

  // Visual forensic viewport panel
  const vpX = 42;
  const vpY = 132;
  const vpW = w - 84;
  const vpH = 290;
  ctx.fillStyle = 'rgba(2,6,12,0.72)';
  ctx.fillRect(vpX, vpY, vpW, vpH);
  ctx.strokeStyle = 'rgba(148,163,184,0.15)';
  ctx.strokeRect(vpX, vpY, vpW, vpH);

  // Subtle viewport grid
  ctx.strokeStyle = 'rgba(148,163,184,0.06)';
  ctx.lineWidth = 1;
  for (let gx = vpX + 40; gx < vpX + vpW; gx += 40) {
    ctx.beginPath();
    ctx.moveTo(gx, vpY);
    ctx.lineTo(gx, vpY + vpH);
    ctx.stroke();
  }
  for (let gy = vpY + 40; gy < vpY + vpH; gy += 40) {
    ctx.beginPath();
    ctx.moveTo(vpX, gy);
    ctx.lineTo(vpX + vpW, gy);
    ctx.stroke();
  }

  if (item.obscured) {
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(vpX + 70, vpY + 60);
    ctx.lineTo(vpX + vpW - 70, vpY + vpH - 60);
    ctx.moveTo(vpX + vpW - 70, vpY + 60);
    ctx.lineTo(vpX + 70, vpY + vpH - 60);
    ctx.stroke();
  } else if (loadedImg && loadedImg.complete && loadedImg.naturalWidth > 0) {
    // Draw real forensic photograph / CCTV frame / procedural scene with aspect-cover crop
    const imgRatio = loadedImg.naturalWidth / Math.max(1, loadedImg.naturalHeight);
    const vpRatio = vpW / vpH;
    let sx = 0;
    let sy = 0;
    let sw = loadedImg.naturalWidth;
    let sh = loadedImg.naturalHeight;
    if (imgRatio > vpRatio) {
      sw = sh * vpRatio;
      sx = (loadedImg.naturalWidth - sw) / 2;
    } else {
      sh = sw / vpRatio;
      sy = (loadedImg.naturalHeight - sh) / 2;
    }
    ctx.drawImage(loadedImg, sx, sy, sw, sh, vpX, vpY, vpW, vpH);
    ctx.fillStyle = 'rgba(0,0,0,0.52)';
    ctx.fillRect(vpX, vpY, vpW, 34);
    ctx.fillStyle = accent;
    ctx.font = 'bold 17px monospace';
    ctx.fillText(item.cameraId ? `${item.cameraId} // FORENSIC STILL` : 'ARCHIVE MEDIA // VERIFIED FRAME', vpX + 14, vpY + 23);
  } else if (item.mediaType === 'sensor') {
    const pts = [0.62, 0.64, 0.62, 0.63, 0.62, 0.63, 0.62];
    ctx.strokeStyle = 'rgba(245,158,11,0.7)';
    ctx.setLineDash([8, 6]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(vpX + 24, vpY + 78);
    ctx.lineTo(vpX + vpW - 24, vpY + 78);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 4;
    ctx.beginPath();
    pts.forEach((p, idx) => {
      const px = vpX + 28 + (idx / (pts.length - 1)) * (vpW - 56);
      const py = vpY + vpH - p * (vpH - 40);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.font = '18px monospace';
    ctx.fillText('TELEMETRY BUS // STEADY', vpX + 18, vpY + 32);
  } else if (item.type === 'visual') {
    // Sleek minimal schematic fallback while real image finishes loading
    ctx.fillStyle = '#0b1526';
    ctx.fillRect(vpX, vpY, vpW, vpH);
    ctx.strokeStyle = 'rgba(34,211,238,0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(vpX + 28, vpY + 46, vpW - 56, vpH - 76);
    ctx.fillStyle = 'rgba(34,211,238,0.85)';
    ctx.font = '18px monospace';
    ctx.fillText(item.cameraId ? `${item.cameraId} // LOADING FRAME` : 'OPTICAL FEED // ACQUIRING', vpX + 18, vpY + 32);
  } else if (item.type === 'audio') {
    ctx.fillStyle = accent;
    for (let x = vpX + 26; x < vpX + vpW - 26; x += 14) {
      const amp = 18 + Math.abs(Math.sin(x * 0.09) * Math.cos(x * 0.024)) * 185;
      ctx.fillRect(x, vpY + vpH / 2 - amp / 2, 7, amp);
    }
    ctx.fillStyle = 'rgba(52,211,153,0.75)';
    ctx.font = '18px monospace';
    ctx.fillText(item.cameraId ? `${item.cameraId} // 48kHz AUDIO` : 'CH-02 // 48kHz INTERCOM', vpX + 18, vpY + 32);
  } else if (item.type === 'written') {
    ctx.fillStyle = '#e7e2d5';
    ctx.fillRect(vpX + 18, vpY + 18, vpW - 36, vpH - 36);
    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 17px monospace';
    ctx.fillText(`EXHIBIT // ${item.key ?? item.instanceId.toUpperCase()}`, vpX + 34, vpY + 54);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(vpX + 34, vpY + 68);
    ctx.lineTo(vpX + vpW - 34, vpY + 68);
    ctx.stroke();
    ctx.fillStyle = '#334155';
    ctx.font = '16px monospace';
    const lines = [
      '02:09:42  BADGE_AUTH   L4 / L3',
      '02:12:55  LOCAL_TTY_04 OVERRIDE',
      '02:13:39  STROBE_BUS   ACTIVE',
      '02:14:22  PURGE_KEY    CONFIRMED',
      'INGRESS:  OFFLINE (AIR-GAPPED)',
    ];
    lines.forEach((ln, i) => ctx.fillText(ln, vpX + 34, vpY + 106 + i * 32));
  } else {
    ctx.fillStyle = 'rgba(244,63,94,0.68)';
    for (let i = 0; i < 10; i++) {
      const ox = ((i * 53) % 60) - 24;
      const wBar = vpW - 92 - (i % 3) * 65;
      ctx.fillRect(vpX + 36 + ox, vpY + 42 + i * 22, wBar, 9);
    }
    ctx.fillStyle = '#fda4af';
    ctx.font = 'bold 20px monospace';
    ctx.fillText('SIGNAL INTEGRITY LOSS', vpX + 22, vpY + vpH - 22);
  }

  // Editorial title footer
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 34px sans-serif';
  const words = item.title.split(' ');
  let line = '';
  let y = 492;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > w - 84 && line) {
      ctx.fillText(line, 42, y);
      line = word;
      y += 44;
      if (y > h - 68) break;
    } else {
      line = test;
    }
  }
  if (line && y <= h - 64) ctx.fillText(line, 42, y);

  ctx.fillStyle = 'rgba(148,163,184,0.5)';
  ctx.font = '18px monospace';
  ctx.fillText(`REF // ${item.instanceId.toUpperCase().slice(0, 12)}`, 42, h - 42);
}

/**
 * Builds sleek translucent forensic Evidence Data-Slates AND the monumental
 * octagonal Forensic Reconstruction Command Table with glowing holographic slot beacons.
 */
export function buildEvidenceAndTable(tex: ArchiveTextureLibrary): EvidenceAndTableRig {
  const shardsGroup = new THREE.Group();
  const tableGroup = new THREE.Group();
  tableGroup.position.set(0, -3.4, 7.9);
  tableGroup.scale.setScalar(0.84);
  const hitboxes: THREE.Mesh[] = [];
  const shardMap = new Map<string, ShardEntry>();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // Sleek thin titanium bezel hardware for Evidence Data-Slates
  const frameGeo = trackGeo(new THREE.BoxGeometry(1.16, 1.54, 0.042));
  const faceGeo = trackGeo(new THREE.PlaneGeometry(1.09, 1.47));
  const pinGeo = trackGeo(new THREE.BoxGeometry(0.065, 0.065, 0.068));
  const stripGeo = trackGeo(new THREE.BoxGeometry(1.16, 0.025, 0.056));
  const hitboxGeo = trackGeo(new THREE.BoxGeometry(1.36, 1.72, 0.45));
  const titaniumPinMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x475569,
      metalness: 0.92,
      roughness: 0.24,
    })
  );

  // Monumental Forensic Reconstruction Table
  const tableMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: tex.brushedMetal.map,
      roughnessMap: tex.brushedMetal.roughnessMap,
      color: 0x334155,
      metalness: 0.88,
      roughness: 0.28,
    })
  );
  const tableDarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x111827,
      metalness: 0.8,
      roughness: 0.4,
    })
  );
  const tableGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: tex.tableSchematic,
      emissive: 0x06b6d4,
      emissiveMap: tex.tableSchematic,
      emissiveIntensity: 1.25,
      metalness: 0.45,
      roughness: 0.14,
    })
  );
  const tableRimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.35,
      roughness: 0.2,
    })
  );

  // Heavy splayed steel pedestal legs
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const leg = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 1.28, 1.05)), tableDarkMat);
    leg.position.set(Math.cos(a) * 1.92, 0.64, Math.sin(a) * 1.92);
    leg.rotation.y = -a + Math.PI / 2;
    leg.castShadow = true;
    leg.receiveShadow = true;
    tableGroup.add(leg);
  }
  const hubCol = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.18, 1.5, 1.1, 8)), tableMetalMat);
  hubCol.position.y = 0.55;
  tableGroup.add(hubCol);

  const tabletopOuter = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(3.48, 3.22, 0.24, 8)), tableMetalMat);
  tabletopOuter.position.y = 1.2;
  tabletopOuter.castShadow = true;
  tabletopOuter.receiveShadow = true;
  tableGroup.add(tabletopOuter);

  const surfaceDisc = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(3.04, 8)), tableGlassMat);
  surfaceDisc.rotation.x = -Math.PI / 2;
  surfaceDisc.rotation.z = Math.PI / 8;
  surfaceDisc.position.y = 1.33;
  tableGroup.add(surfaceDisc);

  const tableRim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(3.45, 0.032, 10, 8)), tableRimMat);
  tableRim.rotation.x = Math.PI / 2;
  tableRim.rotation.z = Math.PI / 8;
  tableRim.position.y = 1.32;
  tableGroup.add(tableRim);

  // 5 Machined Forensic Projector Nodes + Soft Faded Holographic Projection Beams
  const nodeRings: THREE.Mesh[] = [];
  const nodeBeams: THREE.Mesh[] = [];
  const nodeMats: THREE.MeshStandardMaterial[] = [];
  const beamGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.33, 1.35, 24, 1, true));
  const beamMatBase = trackMat(
    new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0x22d3ee) },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormalV;
        varying vec3 vViewPos;
        void main() {
          vUv = uv;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vViewPos = -mv.xyz;
          vNormalV = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying vec2 vUv;
        varying vec3 vNormalV;
        varying vec3 vViewPos;
        uniform vec3 uColor;
        void main() {
          float edge = pow(abs(dot(normalize(vNormalV), normalize(vViewPos))), 1.6);
          float vert = smoothstep(1.0, 0.05, vUv.y) * smoothstep(0.0, 0.14, vUv.y);
          gl_FragColor = vec4(uColor, edge * vert * 0.28);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
      blending: THREE.AdditiveBlending,
    })
  );

  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
    const nx = Math.cos(a) * 1.98;
    const nz = Math.sin(a) * 1.98;
    const base = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.38, 0.46, 0.14, 6)), tableDarkMat);
    base.position.set(nx, 1.38, nz);
    tableGroup.add(base);

    const nMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 1.5,
        roughness: 0.2,
      })
    );
    nodeMats.push(nMat);
    const halo = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.34, 0.024, 8, 24)), nMat);
    halo.rotation.x = Math.PI / 2;
    halo.position.set(nx, 1.66, nz);
    tableGroup.add(halo);
    nodeRings.push(halo);

    const beam = new THREE.Mesh(beamGeo, beamMatBase);
    beam.position.set(nx, 2.1, nz);
    tableGroup.add(beam);
    nodeBeams.push(beam);
  }

  // Central holographic tabletop projector ring
  const centerHolo = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.86, 0.02, 8, 32)),
    tableRimMat
  );
  centerHolo.rotation.x = Math.PI / 2;
  centerHolo.position.y = 1.95;
  tableGroup.add(centerHolo);

  const syncShards = (items: SceneEvidenceItem[]) => {
    const activeIds = new Set(items.map((i) => i.instanceId));
    for (const [id, entry] of shardMap.entries()) {
      if (!activeIds.has(id)) {
        shardsGroup.remove(entry.group);
        const hIdx = hitboxes.indexOf(entry.hitbox);
        if (hIdx >= 0) hitboxes.splice(hIdx, 1);
        entry.frameMat.dispose();
        entry.accentStripMat.dispose();
        entry.screenTex.dispose();
        shardMap.delete(id);
      }
    }

    items.forEach((item, idx) => {
      const sig = `${item.title}|${item.type}|${item.shared}|${item.obscured}|${item.imageUrl ?? ''}`;
      const existing = shardMap.get(item.instanceId);
      const count = Math.max(1, items.length);
      const spreadAngle = count === 1 ? Math.PI / 2 : (idx / (count - 1) - 0.5) * Math.PI * 1.18 + Math.PI / 2;

      if (existing) {
        existing.baseAngle = spreadAngle;
        if (existing.signature !== sig) {
          existing.signature = sig;
          const canvas = existing.screenTex.image as HTMLCanvasElement;
          const img = item.imageUrl && !item.obscured
            ? preloadEvidenceImage(item.imageUrl, (loaded) => {
                drawEvidenceCard(canvas, item, loaded);
                existing.screenTex.needsUpdate = true;
              })
            : null;
          drawEvidenceCard(canvas, item, img);
          existing.screenTex.needsUpdate = true;
        }
        return;
      }

      const g = new THREE.Group();
      const accentHex = accentForType(item.type, item.obscured);
      const frameMat = new THREE.MeshStandardMaterial({
        color: 0x161f2c,
        metalness: 0.88,
        roughness: 0.28,
      });
      const accentStripMat = new THREE.MeshStandardMaterial({
        color: accentHex,
        emissive: accentHex,
        emissiveIntensity: 0.85,
        roughness: 0.2,
      });
      const chassis = new THREE.Mesh(frameGeo, frameMat);
      g.add(chassis);

      // Subtle hairline top & bottom luminous status bars
      const topBar = new THREE.Mesh(stripGeo, accentStripMat);
      topBar.position.y = 0.775;
      const botBar = new THREE.Mesh(stripGeo, accentStripMat);
      botBar.position.y = -0.775;
      g.add(topBar, botBar);

      // Refined miniature chamfered corner sensor pins
      [
        [-0.57, 0.76],
        [0.57, 0.76],
        [-0.57, -0.76],
        [0.57, -0.76],
      ].forEach(([bx, by]) => {
        const pin = new THREE.Mesh(pinGeo, titaniumPinMat);
        pin.position.set(bx, by, 0);
        g.add(pin);
      });

      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 680;
      const screenTex = new THREE.CanvasTexture(canvas);
      screenTex.colorSpace = THREE.SRGBColorSpace;
      const img = item.imageUrl && !item.obscured
        ? preloadEvidenceImage(item.imageUrl, (loaded) => {
            drawEvidenceCard(canvas, item, loaded);
            screenTex.needsUpdate = true;
          })
        : null;
      drawEvidenceCard(canvas, item, img);
      const faceMat = new THREE.MeshBasicMaterial({ map: screenTex });
      const front = new THREE.Mesh(faceGeo, faceMat);
      front.position.z = 0.024;
      const back = new THREE.Mesh(faceGeo, faceMat);
      back.rotation.y = Math.PI;
      back.position.z = -0.024;
      g.add(front, back);

      const hitbox = new THREE.Mesh(hitboxGeo, new THREE.MeshBasicMaterial({ visible: false }));
      hitbox.userData.instanceId = item.instanceId;
      g.add(hitbox);
      hitboxes.push(hitbox);

      shardsGroup.add(g);
      shardMap.set(item.instanceId, {
        group: g,
        frameMat,
        accentStripMat,
        screenTex,
        hitbox,
        baseAngle: spreadAngle,
        yOffset: (idx % 2) * 0.55,
        radius: 6.05 + (idx % 2) * 0.55,
        signature: sig,
      });
    });
  };

  const focusedPos = new THREE.Vector3();

  const updateShards = (
    dt: number,
    elapsed: number,
    selectedId: string | null,
    hoveredId: string | null,
    distortion: number,
    motionScale: number
  ): THREE.Vector3 | null => {
    let foundSelected: THREE.Vector3 | null = null;
    shardMap.forEach((entry, id) => {
      const jitter =
        distortion > 0.1 && motionScale > 0.2 ? Math.sin(elapsed * 12 + entry.baseAngle * 4) * 0.26 * distortion : 0;
      const x = Math.cos(entry.baseAngle) * (entry.radius + jitter);
      const z = Math.sin(entry.baseAngle) * (entry.radius + jitter) - 0.5;
      const y = 2.15 + entry.yOffset + Math.sin(elapsed * 1.15 + entry.baseAngle * 2) * 0.09 * motionScale;
      entry.group.position.set(x, y, z);
      entry.group.lookAt(0, y, 13.5);

      const isSelected = id === selectedId;
      const isHovered = id === hoveredId;
      const sTarget = isSelected ? 1.24 : isHovered ? 1.1 : 1.0;
      entry.group.scale.setScalar(THREE.MathUtils.damp(entry.group.scale.x, sTarget, 8, dt));
      entry.accentStripMat.emissiveIntensity = THREE.MathUtils.damp(
        entry.accentStripMat.emissiveIntensity,
        isSelected ? 1.9 : isHovered ? 1.45 : 0.75,
        8,
        dt
      );
      if (isSelected) {
        focusedPos.set(x, y, z);
        foundSelected = focusedPos;
      }
    });
    return foundSelected;
  };

  const updateTable = (
    dt: number,
    elapsed: number,
    visible: boolean,
    slotStates: number[],
    motionScale: number,
    instant = false
  ) => {
    const targetY = visible ? 0 : -3.4;
    tableGroup.position.y = instant ? targetY : THREE.MathUtils.damp(tableGroup.position.y, targetY, 3.2, dt);
    tableGroup.visible = tableGroup.position.y > -3.1;
    centerHolo.rotation.z = elapsed * 0.28 * motionScale;
    centerHolo.position.y = 1.95 + Math.sin(elapsed * 1.6) * 0.05 * motionScale;

    nodeRings.forEach((ring, i) => {
      const active = (slotStates[i] ?? 0) > 0;
      ring.position.y = (active ? 1.98 : 1.6) + Math.sin(elapsed * 2 + i) * 0.04 * motionScale;
      ring.rotation.z += dt * (active ? 0.9 : 0.3) * motionScale;
      nodeMats[i].color.setHex(active ? 0x67e8f9 : 0x334155);
      nodeMats[i].emissive.setHex(active ? 0x22d3ee : 0x0f172a);
      nodeMats[i].emissiveIntensity = active ? 2.1 : 0.4;
      nodeBeams[i].visible = active;
    });
  };

  return {
    shardsGroup,
    tableGroup,
    hitboxes,
    syncShards,
    updateShards,
    updateTable,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      shardMap.forEach((e) => {
        e.frameMat.dispose();
        e.accentStripMat.dispose();
        e.screenTex.dispose();
      });
    },
  };
}
