import * as THREE from 'three';
import type { PlayerSummaryView } from '@/shared/types';

interface OperativeStation {
  root: THREE.Group;
  figure: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  visorMat: THREE.MeshStandardMaterial;
  accentMat: THREE.MeshStandardMaterial;
  ringMat: THREE.MeshStandardMaterial;
  hostBeacon: THREE.Mesh;
  labelSprite: THREE.Sprite;
  labelText: string;
  labelCanvas: HTMLCanvasElement;
  labelTex: THREE.CanvasTexture;
  phaseOffset: number;
  arrival: number;
}

export interface LobbyCharactersRig {
  group: THREE.Group;
  sync: (
    players: PlayerSummaryView[],
    dt: number,
    elapsed: number,
    distortion: number,
    motionScale: number,
    instant?: boolean,
    speakingUserIds?: string[]
  ) => void;
  dispose: () => void;
}

function drawNameplate(canvas: HTMLCanvasElement, name: string, isHost: boolean, ready: boolean, accent: string): void {
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = 'rgba(5, 9, 16, 0.86)';
  ctx.fillRect(18, 16, canvas.width - 36, canvas.height - 32);
  ctx.fillStyle = ready ? '#10b981' : accent;
  ctx.fillRect(18, 16, 4, canvas.height - 32);
  ctx.strokeStyle = 'rgba(148,163,184,0.28)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(18, 16, canvas.width - 36, canvas.height - 32);

  ctx.fillStyle = '#f1f5f9';
  ctx.font = 'bold 24px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const shortName = name.length > 14 ? `${name.slice(0, 13)}…` : name;
  ctx.fillText(shortName, canvas.width / 2 + 2, canvas.height / 2 - 7);

  ctx.fillStyle = ready ? '#34d399' : isHost ? '#fbbf24' : '#94a3b8';
  ctx.font = 'bold 14px monospace';
  ctx.fillText(
    isHost ? (ready ? 'HOST · READY' : 'HOST') : ready ? 'READY' : 'STANDBY',
    canvas.width / 2 + 2,
    canvas.height / 2 + 17
  );
}

/**
 * Builds 10 heroically proportioned articulated Archive Operative stations arranged in
 * two staggered crescent rows in front of the Memory Core so every operative reads clearly
 * in the wide Lobby establishing shot.
 */
export function buildLobbyCharacters(): LobbyCharactersRig {
  const group = new THREE.Group();
  const stations: OperativeStation[] = [];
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

  const suitDarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x161f2c,
      metalness: 0.42,
      roughness: 0.64,
    })
  );
  const armorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x5c6e85,
      metalness: 0.82,
      roughness: 0.32,
    })
  );
  const padMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x111827,
      metalness: 0.82,
      roughness: 0.38,
    })
  );
  const helmetGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x0a1324,
      metalness: 0.92,
      roughness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
    })
  );

  // Shared heroically-proportioned operative anatomy (~2.15m tall including boots)
  const padBaseGeo = trackGeo(new THREE.CylinderGeometry(0.68, 0.78, 0.1, 6));
  const padRingGeo = trackGeo(new THREE.TorusGeometry(0.66, 0.016, 8, 24));
  const bootGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.14, 0.32));
  const shinGeo = trackGeo(new THREE.CylinderGeometry(0.072, 0.082, 0.52, 10));
  const kneeGeo = trackGeo(new THREE.BoxGeometry(0.125, 0.12, 0.13));
  const thighGeo = trackGeo(new THREE.CylinderGeometry(0.1, 0.082, 0.48, 10));
  const pelvisGeo = trackGeo(new THREE.BoxGeometry(0.36, 0.18, 0.22));
  const waistGeo = trackGeo(new THREE.CylinderGeometry(0.15, 0.16, 0.18, 10));
  const chestGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.18, 0.48, 8));
  const plateGeo = trackGeo(new THREE.BoxGeometry(0.4, 0.3, 0.1));
  const pauldronGeo = trackGeo(new THREE.SphereGeometry(0.135, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.65));
  const upperArmGeo = trackGeo(new THREE.CylinderGeometry(0.062, 0.056, 0.36, 10));
  const forearmGeo = trackGeo(new THREE.CylinderGeometry(0.054, 0.048, 0.34, 10));
  const gloveGeo = trackGeo(new THREE.BoxGeometry(0.07, 0.1, 0.09));
  const helmetGeo = trackGeo(new THREE.SphereGeometry(0.165, 18, 16));
  const collarGeo = trackGeo(new THREE.TorusGeometry(0.165, 0.04, 8, 18));
  const packGeo = trackGeo(new THREE.BoxGeometry(0.3, 0.44, 0.18));
  const canisterGeo = trackGeo(new THREE.CylinderGeometry(0.048, 0.048, 0.38, 10));
  const beaconGeo = trackGeo(new THREE.OctahedronGeometry(0.085, 0));

  // Clean wide staggered crescent clearing floor cables & eliminating nameplate overlap
  const slotPositions: Array<[number, number]> = [
    [-5.1, 6.2],
    [-3.1, 7.1],
    [-1.05, 6.0],
    [1.05, 6.0],
    [3.1, 7.1],
    [5.1, 6.2],
    [-6.6, 4.9],
    [6.6, 4.9],
    [-4.3, 4.5],
    [4.3, 4.5],
  ];

  for (let i = 0; i < 10; i++) {
    const [sx, sz] = slotPositions[i];
    const root = new THREE.Group();
    root.position.set(sx, 0, sz);
    root.lookAt(0, 0, 15.5);

    const pad = new THREE.Mesh(padBaseGeo, padMat);
    pad.position.y = 0.05;
    pad.receiveShadow = true;
    pad.castShadow = true;
    root.add(pad);

    const ringMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x0ea5e9,
        emissive: 0x06b6d4,
        emissiveIntensity: 0.72,
        roughness: 0.25,
      })
    );
    const padRing = new THREE.Mesh(padRingGeo, ringMat);
    padRing.rotation.x = Math.PI / 2;
    padRing.position.y = 0.105;
    root.add(padRing);

    const figure = new THREE.Group();
    figure.position.y = 0.1;
    figure.visible = false;

    const accentMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x22d3ee,
        emissive: 0x06b6d4,
        emissiveIntensity: 1.25,
        roughness: 0.22,
        metalness: 0.25,
      })
    );
    const visorMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x67e8f9,
        emissive: 0x22d3ee,
        emissiveIntensity: 1.65,
        roughness: 0.12,
      })
    );

    // Tall proportioned legs & armored boots
    [-0.125, 0.125].forEach((lx) => {
      const boot = new THREE.Mesh(bootGeo, armorMat);
      boot.position.set(lx, 0.07, 0.05);
      boot.castShadow = true;
      const shin = new THREE.Mesh(shinGeo, suitDarkMat);
      shin.position.set(lx, 0.38, 0);
      shin.castShadow = true;
      const knee = new THREE.Mesh(kneeGeo, armorMat);
      knee.position.set(lx, 0.62, 0.065);
      const thigh = new THREE.Mesh(thighGeo, armorMat);
      thigh.position.set(lx, 0.87, 0);
      thigh.castShadow = true;
      figure.add(boot, shin, knee, thigh);
    });

    const pelvis = new THREE.Mesh(pelvisGeo, suitDarkMat);
    pelvis.position.y = 1.1;
    const waist = new THREE.Mesh(waistGeo, suitDarkMat);
    waist.position.y = 1.22;
    figure.add(pelvis, waist);

    // Tapered heroic torso
    const torso = new THREE.Group();
    torso.position.y = 1.3;
    const chest = new THREE.Mesh(chestGeo, suitDarkMat);
    chest.scale.set(1.1, 1.0, 0.72);
    chest.position.y = 0.26;
    chest.castShadow = true;
    const chestPlate = new THREE.Mesh(plateGeo, armorMat);
    chestPlate.position.set(0, 0.32, 0.125);
    const chestStrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 0.032, 0.035)), accentMat);
    chestStrip.position.set(0, 0.39, 0.175);
    const collar = new THREE.Mesh(collarGeo, armorMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 0.52;

    // Dorsal life-support rig
    const pack = new THREE.Mesh(packGeo, armorMat);
    pack.position.set(0, 0.29, -0.18);
    const canL = new THREE.Mesh(canisterGeo, suitDarkMat);
    canL.position.set(-0.075, 0.31, -0.26);
    const canR = new THREE.Mesh(canisterGeo, suitDarkMat);
    canR.position.set(0.075, 0.31, -0.26);
    const packLed = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.028, 0.035)), accentMat);
    packLed.position.set(0, 0.44, -0.26);

    torso.add(chest, chestPlate, chestStrip, collar, pack, canL, canR, packLed);

    // Sleek contoured sci-fi helmet
    const head = new THREE.Group();
    head.position.set(0, 0.67, 0);
    const helmet = new THREE.Mesh(helmetGeo, armorMat);
    helmet.scale.set(0.92, 1.08, 1.05);
    helmet.castShadow = true;
    const faceplate = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.145, 16, 14, -Math.PI * 0.42, Math.PI * 0.84, Math.PI * 0.22, Math.PI * 0.44)),
      helmetGlassMat
    );
    faceplate.position.set(0, 0.015, 0.055);
    faceplate.rotation.y = Math.PI * 0.5;
    const visorBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.175, 0.026, 0.035)), visorMat);
    visorBar.position.set(0, 0.025, 0.16);
    head.add(helmet, faceplate, visorBar);
    torso.add(head);

    // Articulated arms
    const buildArm = (side: -1 | 1): THREE.Group => {
      const armPivot = new THREE.Group();
      armPivot.position.set(side * 0.29, 0.46, 0);
      const pauldron = new THREE.Mesh(pauldronGeo, armorMat);
      pauldron.rotation.z = side * -0.38;
      pauldron.position.set(side * 0.025, 0.02, 0);
      const upper = new THREE.Mesh(upperArmGeo, suitDarkMat);
      upper.position.set(side * 0.035, -0.18, 0);
      const cuff = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.072, 0.022, 0.072)), accentMat);
      cuff.position.set(side * 0.035, -0.02, 0);
      const lower = new THREE.Mesh(forearmGeo, armorMat);
      lower.position.set(side * 0.045, -0.46, 0.07);
      lower.rotation.x = -0.25;
      const glove = new THREE.Mesh(gloveGeo, suitDarkMat);
      glove.position.set(side * 0.045, -0.65, 0.12);
      armPivot.add(pauldron, upper, cuff, lower, glove);
      return armPivot;
    };
    const leftArm = buildArm(-1);
    const rightArm = buildArm(1);
    torso.add(leftArm, rightArm);

    figure.add(torso);

    // Host diamond indicator
    const hostBeacon = new THREE.Mesh(beaconGeo, trackMat(new THREE.MeshBasicMaterial({ color: 0xfbbf24 })));
    hostBeacon.position.y = 2.38;
    hostBeacon.visible = false;
    figure.add(hostBeacon);

    // Sleek editorial nameplate sprite
    const labelCanvas = document.createElement('canvas');
    labelCanvas.width = 320;
    labelCanvas.height = 88;
    const labelTex = new THREE.CanvasTexture(labelCanvas);
    labelTex.colorSpace = THREE.SRGBColorSpace;
    const labelSprite = new THREE.Sprite(
      trackMat(new THREE.SpriteMaterial({ map: labelTex, transparent: true, depthWrite: false }))
    );
    labelSprite.scale.set(1.22, 0.34, 1);
    labelSprite.position.set(0, i % 2 === 0 ? 2.66 : 2.96, 0);
    figure.add(labelSprite);

    root.add(figure);
    group.add(root);

    stations.push({
      root,
      figure,
      torso,
      head,
      leftArm,
      rightArm,
      visorMat,
      accentMat,
      ringMat,
      hostBeacon,
      labelSprite,
      labelText: '',
      labelCanvas,
      labelTex,
      phaseOffset: i * 1.15,
      arrival: 0,
    });
  }

  const col = new THREE.Color();

  const sync = (
    players: PlayerSummaryView[],
    dt: number,
    elapsed: number,
    distortion: number,
    motionScale: number,
    instant = false,
    speakingUserIds?: string[]
  ) => {
    stations.forEach((st, i) => {
      const p = players[i];
      if (!p) {
        st.figure.visible = false;
        st.arrival = 0;
        st.ringMat.color.setHex(0x1e293b);
        st.ringMat.emissive.setHex(0x0f172a);
        st.ringMat.emissiveIntensity = 0.25;
        return;
      }

      st.figure.visible = true;
      st.arrival = instant ? 1 : Math.min(1, st.arrival + dt * 2.2);
      const ease = 1 - Math.pow(1 - st.arrival, 3);
      st.figure.scale.set(1, 0.1 + 0.9 * ease, 1);

      col.set(p.avatarColor);
      st.accentMat.color.copy(col);
      st.accentMat.emissive.copy(col);
      st.accentMat.emissiveIntensity = p.ready ? 1.65 : 0.75;
      st.visorMat.color.set(p.ready ? 0x6ee7b7 : p.avatarColor);
      st.visorMat.emissive.set(p.ready ? 0x10b981 : p.avatarColor);
      st.ringMat.color.setHex(p.ready ? 0x10b981 : 0x0ea5e9);
      st.ringMat.emissive.setHex(p.ready ? 0x10b981 : 0x06b6d4);
      st.ringMat.emissiveIntensity = p.ready ? 1.45 : 0.52;

      st.hostBeacon.visible = p.isHost;
      st.hostBeacon.rotation.y += dt * 1.4;
      st.hostBeacon.position.y = 2.38 + Math.sin(elapsed * 2 + st.phaseOffset) * 0.045 * motionScale;

      const labelKey = `${p.displayName}|${p.isHost}|${p.ready}|${p.avatarColor}`;
      if (st.labelText !== labelKey) {
        st.labelText = labelKey;
        drawNameplate(st.labelCanvas, p.displayName, p.isHost, p.ready, p.avatarColor);
        st.labelTex.needsUpdate = true;
      }

      const isSpeaking = Boolean(speakingUserIds?.includes(p.userId));
      const speakWave = isSpeaking ? Math.abs(Math.sin(elapsed * 9.5 + st.phaseOffset)) : 0;

      const breath = Math.sin(elapsed * 1.6 + st.phaseOffset) * motionScale;
      st.visorMat.emissiveIntensity = isSpeaking ? 2.1 + speakWave * 1.6 : p.ready ? 1.65 : 1.1;
      st.accentMat.emissiveIntensity = isSpeaking ? 1.9 + speakWave * 1.2 : p.ready ? 1.65 : 0.75;
      st.ringMat.emissiveIntensity = isSpeaking ? 1.85 + speakWave * 1.3 : p.ready ? 1.45 : 0.52;

      st.torso.position.y = 1.3 + breath * 0.015;
      st.torso.rotation.x = distortion > 0.2 ? -0.14 * distortion : breath * 0.012 + speakWave * 0.025;
      st.head.rotation.y = Math.sin(elapsed * 0.65 + st.phaseOffset) * 0.22 * motionScale;
      st.head.rotation.x = isSpeaking ? Math.sin(elapsed * 11 + st.phaseOffset) * 0.045 * motionScale : 0;
      st.leftArm.rotation.z = 0.05 + breath * 0.02 + speakWave * 0.04;
      st.rightArm.rotation.z = -0.05 - breath * 0.02 - speakWave * 0.06;
    });
  };

  return {
    group,
    sync,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      stations.forEach((s) => s.labelTex.dispose());
    },
  };
}
