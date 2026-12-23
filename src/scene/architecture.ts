import * as THREE from 'three';
import type { ArchiveTextureLibrary } from './textures';

export interface InteractiveDoorRig {
  id: string;
  label: string;
  locationId: 'vault-b' | 'security-bay';
  leftLeaf: THREE.Mesh;
  rightLeaf: THREE.Mesh;
  open: boolean;
  progress: number;
}

export interface ArchiveArchitectureRig {
  group: THREE.Group;
  turbine: THREE.Group;
  conduitMats: THREE.MeshStandardMaterial[];
  warningLightMats: THREE.MeshStandardMaterial[];
  shaftMat: THREE.ShaderMaterial;
  doors: InteractiveDoorRig[];
  interactables: THREE.Object3D[];
  updateDoors: (dt: number) => void;
  dispose: () => void;
}

/**
 * Builds the monumental underground Archive research vault:
 * - Brutalist angled concrete buttress ribs meeting a vaulted coffered ceiling
 * - Recessed server bays with multi-part blade racks, ventilation hoods & cable trays
 * - Suspended upper mezzanine catwalk ring with handrails & structural trusses
 * - Recessed central reactor pit with diagonal grating curbing & hazard trim
 * - Deep airlock corridors along the far flanks for real architectural depth
 * - Foreground operator consoles & heavy braided umbilical cable bundles
 * - Ceiling cooling turbine aperture directly over the Memory Core
 */
export function buildArchiveArchitecture(tex: ArchiveTextureLibrary): ArchiveArchitectureRig {
  const group = new THREE.Group();
  const conduitMats: THREE.MeshStandardMaterial[] = [];
  const warningLightMats: THREE.MeshStandardMaterial[] = [];
  const doors: InteractiveDoorRig[] = [];
  const interactables: THREE.Object3D[] = [];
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

  // Core shared PBR materials (controlled charcoal/graphite palette, non-emissive dominant)
  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: tex.floor.map,
      roughnessMap: tex.floor.roughnessMap,
      bumpMap: tex.floor.bumpMap,
      bumpScale: 0.035,
      metalness: 0.68,
      roughness: 0.44,
    })
  );
  const concreteMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: tex.concrete.map,
      roughnessMap: tex.concrete.roughnessMap,
      bumpMap: tex.concrete.bumpMap,
      bumpScale: 0.08,
      metalness: 0.14,
      roughness: 0.88,
    })
  );
  const darkSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: tex.brushedMetal.map,
      roughnessMap: tex.brushedMetal.roughnessMap,
      bumpMap: tex.brushedMetal.bumpMap,
      bumpScale: 0.02,
      color: 0x1a222d,
      metalness: 0.86,
      roughness: 0.36,
    })
  );
  const midSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: tex.brushedMetal.map,
      roughnessMap: tex.brushedMetal.roughnessMap,
      color: 0x334155,
      metalness: 0.88,
      roughness: 0.28,
    })
  );
  const serverFaceMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: tex.serverRack.map,
      roughnessMap: tex.serverRack.roughnessMap,
      bumpMap: tex.serverRack.bumpMap,
      bumpScale: 0.04,
      emissive: 0xffffff,
      emissiveMap: tex.serverRack.emissiveMap,
      emissiveIntensity: 1.45,
      metalness: 0.65,
      roughness: 0.38,
    })
  );
  const hazardMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: tex.hazardTrim,
      metalness: 0.25,
      roughness: 0.72,
    })
  );
  const cyanConduitMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: 0x06b6d4,
      emissiveIntensity: 0.95,
      roughness: 0.25,
      metalness: 0.2,
    })
  );
  conduitMats.push(cyanConduitMat);

  const subtleTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      emissive: 0x0284c7,
      emissiveIntensity: 0.65,
      roughness: 0.3,
      metalness: 0.2,
    })
  );
  conduitMats.push(subtleTrimMat);

  const amberWarnMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 1.5,
      roughness: 0.2,
      metalness: 0.1,
    })
  );
  warningLightMats.push(amberWarnMat);

  // 1. Main annular chamber floor (cut-out pit around reactor core)
  const floorShape = new THREE.Shape();
  floorShape.absarc(0, 0, 24, 0, Math.PI * 2, false);
  const pitHole = new THREE.Path();
  pitHole.absarc(0, 0, 4.1, 0, Math.PI * 2, true);
  floorShape.holes.push(pitHole);
  const floorGeo = trackGeo(new THREE.ExtrudeGeometry(floorShape, { depth: 0.25, bevelEnabled: false, curveSegments: 48 }));
  floorGeo.rotateX(Math.PI / 2);
  const mainFloor = new THREE.Mesh(floorGeo, floorMat);
  mainFloor.position.y = 0;
  mainFloor.receiveShadow = true;
  group.add(mainFloor);

  // Lower recessed reactor pit floor & curved walls
  const pitFloor = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(4.4, 32)), darkSteelMat);
  pitFloor.rotation.x = -Math.PI / 2;
  pitFloor.position.y = -1.6;
  pitFloor.receiveShadow = true;
  group.add(pitFloor);

  const pitWall = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(4.1, 4.1, 1.62, 32, 1, true)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x0b1018, side: THREE.BackSide, metalness: 0.72, roughness: 0.48 }))
  );
  pitWall.position.y = -0.8;
  group.add(pitWall);

  // Hazard warning curb ring framing the pit
  const pitCurb = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(4.18, 0.14, 12, 64)), darkSteelMat);
  pitCurb.rotation.x = Math.PI / 2;
  pitCurb.position.y = 0.06;
  group.add(pitCurb);

  const hazardRing = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(4.52, 4.52, 0.02, 48, 1, true)), hazardMat);
  hazardRing.position.y = 0.02;
  group.add(hazardRing);

  // Glowing inner containment lip inside pit
  const pitGlowRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(4.02, 0.045, 10, 64)), subtleTrimMat);
  pitGlowRing.rotation.x = Math.PI / 2;
  pitGlowRing.position.y = -0.18;
  group.add(pitGlowRing);

  // Radial floor steel runner strips guiding attention straight to the core
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const strip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.1, 0.02, 14.5)), i % 2 === 0 ? cyanConduitMat : midSteelMat);
    strip.position.set(Math.cos(a) * 11.8, 0.015, Math.sin(a) * 11.8);
    strip.rotation.y = -a + Math.PI / 2;
    group.add(strip);

    // Low bollard lamps framing the cardinal approaches
    if (i % 2 === 0) {
      const bollard = new THREE.Group();
      const bx = Math.cos(a + 0.12) * 5.05;
      const bz = Math.sin(a + 0.12) * 5.05;
      bollard.position.set(bx, 0, bz);
      const bBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.62, 0.18)), midSteelMat);
      bBody.position.y = 0.31;
      bBody.castShadow = true;
      const bCap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.2, 0.06, 0.2)), amberWarnMat);
      bCap.position.y = 0.63;
      bollard.add(bBody, bCap);
      group.add(bollard);
    }
  }

  // 2. Monumental Octagonal/12-Bay Brutalist Concrete Perimeter Walls + Ribbed Buttresses
  const bays = 12;
  const wallRadius = 18.5;
  const wallHeight = 18.5;

  // Slanted concrete buttress profile (ExtrudeGeometry with chamfer/bevel)
  const ribShape = new THREE.Shape();
  ribShape.moveTo(0, 0);
  ribShape.lineTo(2.4, 0);
  ribShape.lineTo(2.0, 4.5);
  ribShape.lineTo(1.35, 11.5);
  ribShape.lineTo(2.9, 17.5);
  ribShape.lineTo(0, 18.5);
  ribShape.closePath();
  const ribGeo = trackGeo(
    new THREE.ExtrudeGeometry(ribShape, {
      depth: 1.3,
      bevelEnabled: true,
      bevelSize: 0.08,
      bevelThickness: 0.08,
      bevelSegments: 2,
    })
  );
  ribGeo.translate(0, 0, -0.65);

  // Wall panel backing shell so zero void ever shows between buttresses
  const outerShell = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(wallRadius + 2.1, wallRadius + 2.1, wallHeight + 2, 24, 1, true)),
    trackMat(
      new THREE.MeshStandardMaterial({
        map: tex.concrete.map,
        roughnessMap: tex.concrete.roughnessMap,
        bumpMap: tex.concrete.bumpMap,
        bumpScale: 0.09,
        color: 0x2a3545,
        roughness: 0.88,
        metalness: 0.14,
        side: THREE.BackSide,
      })
    )
  );
  outerShell.position.y = wallHeight / 2;
  group.add(outerShell);

  // Server rack bays & buttresses around full 360° perimeter
  const rackGeo = trackGeo(new THREE.BoxGeometry(1.15, 4.8, 0.95));
  const rackHoodGeo = trackGeo(new THREE.BoxGeometry(1.26, 0.45, 1.15));
  const rackMaterials = [
    darkSteelMat,
    darkSteelMat,
    darkSteelMat,
    darkSteelMat,
    serverFaceMat, // front face (+Z)
    darkSteelMat,
  ];

  for (let i = 0; i < bays; i++) {
    const angle = (i / bays) * Math.PI * 2;
    const ribPivot = new THREE.Group();
    ribPivot.position.set(Math.cos(angle) * (wallRadius + 0.6), 0, Math.sin(angle) * (wallRadius + 0.6));
    ribPivot.rotation.y = -angle + Math.PI;
    const ribMesh = new THREE.Mesh(ribGeo, concreteMat);
    ribMesh.castShadow = true;
    ribMesh.receiveShadow = true;
    ribPivot.add(ribMesh);

    // Recessed vertical cyan indicator slit inside every second concrete rib
    if (i % 2 === 0) {
      const slit = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 10.5, 0.14)), cyanConduitMat);
      slit.position.set(1.85, 6.2, 0);
      slit.rotation.z = 0.085;
      ribPivot.add(slit);
    } else {
      const beacon = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.42, 0.24)), amberWarnMat);
      beacon.position.set(2.15, 4.8, 0);
      ribPivot.add(beacon);
    }

    // Steel structural collar ring mount on rib
    const bracket = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.65, 0.9, 1.65)), darkSteelMat);
    bracket.position.set(1.9, 6.9, 0);
    ribPivot.add(bracket);
    group.add(ribPivot);

    // Mid-bay content (between ribs): either server bank OR deep recessed blast corridor
    const bayAngle = ((i + 0.5) / bays) * Math.PI * 2;
    const isCorridor = i === 2 || i === 9;
    const bayPivot = new THREE.Group();
    bayPivot.position.set(Math.cos(bayAngle) * (wallRadius + 0.5), 0, Math.sin(bayAngle) * (wallRadius + 0.5));
    bayPivot.rotation.y = -bayAngle - Math.PI / 2;

    if (isCorridor) {
      // Heavy industrial dual-leaf interactive blast door + recessed lit corridor backing
      const isVaultDoor = i === 9;
      const doorId = isVaultDoor ? 'door-vault-b' : 'door-security';
      const doorLabel = isVaultDoor ? 'Toggle Vault B Blast Door' : 'Toggle Security Bay Blast Door';
      const locId: 'vault-b' | 'security-bay' = isVaultDoor ? 'vault-b' : 'security-bay';

      const frameLeft = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.75, 5.4, 1.8)), midSteelMat);
      frameLeft.position.set(-2.3, 2.7, 0);
      const frameRight = frameLeft.clone();
      frameRight.position.x = 2.3;
      const lintel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.35, 1.1, 1.9)), midSteelMat);
      lintel.position.set(0, 5.4, 0);

      // Recessed inner corridor alcove so opening the door reveals real lit depth
      const innerBack = new THREE.Mesh(
        trackGeo(new THREE.PlaneGeometry(4.2, 4.9)),
        trackMat(new THREE.MeshBasicMaterial({ color: isVaultDoor ? 0x0c2233 : 0x261a0e }))
      );
      innerBack.position.set(0, 2.45, -1.85);
      const innerStrip = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(3.8, 0.08, 0.1)),
        isVaultDoor ? cyanConduitMat : amberWarnMat
      );
      innerStrip.position.set(0, 4.55, -1.55);

      const leftLeaf = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.94, 4.8, 0.32)), darkSteelMat);
      leftLeaf.position.set(-0.98, 2.4, -0.62);
      const rightLeaf = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.94, 4.8, 0.32)), darkSteelMat);
      rightLeaf.position.set(0.98, 2.4, -0.62);

      const doorSeam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 4.8, 0.36)), isVaultDoor ? cyanConduitMat : amberWarnMat);
      doorSeam.position.set(1.92 / 2, 0, 0.02);
      leftLeaf.add(doorSeam);

      const doorHazard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.2, 0.32, 0.45)), hazardMat);
      doorHazard.position.set(0, 4.72, 0.32);

      const doorMeta = { kind: 'door', id: doorId, label: doorLabel, locationId: locId };
      leftLeaf.userData.interactable = doorMeta;
      rightLeaf.userData.interactable = doorMeta;
      interactables.push(leftLeaf, rightLeaf);
      doors.push({ id: doorId, label: doorLabel, locationId: locId, leftLeaf, rightLeaf, open: false, progress: 0 });

      bayPivot.add(frameLeft, frameRight, lintel, innerBack, innerStrip, leftLeaf, rightLeaf, doorHazard);
    } else {
      // Twin-level server rack alcove bank
      for (const offset of [-1.45, 0, 1.45]) {
        const lowerRack = new THREE.Mesh(rackGeo, rackMaterials);
        lowerRack.position.set(offset, 2.4, 0.4);
        lowerRack.castShadow = true;
        lowerRack.receiveShadow = true;
        const hood = new THREE.Mesh(rackHoodGeo, darkSteelMat);
        hood.position.set(offset, 5.02, 0.45);
        bayPivot.add(lowerRack, hood);

        // Upper tier server bank above mezzanine catwalk
        const upperRack = new THREE.Mesh(rackGeo, rackMaterials);
        upperRack.position.set(offset, 9.65, 0.3);
        bayPivot.add(upperRack);
      }
      // Horizontal overhead cable tray running across bay
      const tray = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.4, 0.25, 0.9)), darkSteelMat);
      tray.position.set(0, 5.4, 0.9);
      bayPivot.add(tray);
    }
    group.add(bayPivot);
  }

  // 3. Suspended Upper Mezzanine Catwalk Ring (massive sense of scale!)
  const catwalkY = 6.9;
  const catwalkInner = 14.3;
  const catwalkOuter = 17.8;
  const catShape = new THREE.Shape();
  catShape.absarc(0, 0, catwalkOuter, 0, Math.PI * 2, false);
  const catHole = new THREE.Path();
  catHole.absarc(0, 0, catwalkInner, 0, Math.PI * 2, true);
  catShape.holes.push(catHole);
  const catGeo = trackGeo(new THREE.ExtrudeGeometry(catShape, { depth: 0.32, bevelEnabled: false, curveSegments: 48 }));
  catGeo.rotateX(Math.PI / 2);
  const catwalkDeck = new THREE.Mesh(catGeo, darkSteelMat);
  catwalkDeck.position.y = catwalkY;
  catwalkDeck.castShadow = true;
  catwalkDeck.receiveShadow = true;
  group.add(catwalkDeck);

  // Handrail posts + top rail circling mezzanine
  const railRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(catwalkInner + 0.08, 0.045, 8, 64)), midSteelMat);
  railRing.rotation.x = Math.PI / 2;
  railRing.position.y = catwalkY + 1.05;
  group.add(railRing);

  const midRailRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(catwalkInner + 0.08, 0.03, 8, 64)), midSteelMat);
  midRailRing.rotation.x = Math.PI / 2;
  midRailRing.position.y = catwalkY + 0.55;
  group.add(midRailRing);

  const underGlowRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(catwalkInner + 0.12, 0.038, 8, 64)), subtleTrimMat);
  underGlowRing.rotation.x = Math.PI / 2;
  underGlowRing.position.y = catwalkY - 0.34;
  group.add(underGlowRing);

  const postGeo = trackGeo(new THREE.BoxGeometry(0.06, 1.05, 0.06));
  const posts = new THREE.InstancedMesh(postGeo, midSteelMat, 48);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    dummy.position.set(Math.cos(a) * (catwalkInner + 0.08), catwalkY + 0.52, Math.sin(a) * (catwalkInner + 0.08));
    dummy.rotation.set(0, -a, 0);
    dummy.updateMatrix();
    posts.setMatrixAt(i, dummy.matrix);
  }
  posts.computeBoundingSphere();
  group.add(posts);

  // 4. Vaulted Industrial Ceiling + Overhead Cooling Turbine Aperture
  const ceilingShape = new THREE.Shape();
  ceilingShape.absarc(0, 0, 22, 0, Math.PI * 2, false);
  const ventHole = new THREE.Path();
  ventHole.absarc(0, 0, 5.4, 0, Math.PI * 2, true);
  ceilingShape.holes.push(ventHole);
  const ceilGeo = trackGeo(new THREE.ExtrudeGeometry(ceilingShape, { depth: 1.2, bevelEnabled: false, curveSegments: 48 }));
  ceilGeo.rotateX(Math.PI / 2);
  const ceiling = new THREE.Mesh(ceilGeo, concreteMat);
  ceiling.position.y = 18.2;
  group.add(ceiling);

  const apertureRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(5.45, 0.38, 12, 48)), midSteelMat);
  apertureRing.rotation.x = Math.PI / 2;
  apertureRing.position.y = 17.6;
  group.add(apertureRing);

  // Ceiling radial steel beams
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const beam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.65, 1.0, 13.5)), darkSteelMat);
    beam.position.set(Math.cos(a) * 12.1, 17.0, Math.sin(a) * 12.1);
    beam.rotation.y = -a + Math.PI / 2;
    group.add(beam);
  }

  // Slowly rotating massive overhead ventilation turbine
  const turbine = new THREE.Group();
  turbine.position.y = 18.6;
  const hub = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.1, 1.3, 0.8, 16)), darkSteelMat);
  turbine.add(hub);
  const bladeGeo = trackGeo(new THREE.BoxGeometry(4.4, 0.14, 0.92));
  for (let i = 0; i < 8; i++) {
    const bPivot = new THREE.Group();
    bPivot.rotation.y = (i / 8) * Math.PI * 2;
    const blade = new THREE.Mesh(bladeGeo, midSteelMat);
    blade.position.set(2.9, 0, 0);
    blade.rotation.x = 0.28;
    bPivot.add(blade);
    turbine.add(bPivot);
  }
  group.add(turbine);

  // Soft Fresnel-faded overhead volumetric light shaft (zero hard silhouette edges!)
  const shaftMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0x22d3ee) },
        uOpacity: { value: 0.16 },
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
        uniform float uOpacity;
        void main() {
          vec3 n = normalize(vNormalV);
          vec3 v = normalize(vViewPos);
          // Smooth edge falloff toward silhouette edges eliminates hard cone lines completely
          float edge = pow(abs(dot(n, v)), 2.6);
          // Smooth vertical falloff top and bottom
          float vert = smoothstep(0.0, 0.34, vUv.y) * smoothstep(1.0, 0.62, vUv.y);
          // Subtle radial shaft streaks
          float ray = 0.78 + 0.22 * sin(vUv.x * 37.699);
          float alpha = edge * vert * ray * uOpacity;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
      blending: THREE.AdditiveBlending,
    })
  );
  const shaft = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.8, 6.4, 17.6, 48, 1, true)), shaftMat);
  shaft.position.y = 9.0;
  group.add(shaft);

  // 5. Heavy Hanging Umbilical Cables (TubeGeometry catenary sag from ribs to core ceiling ring)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.18;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(a) * 16.5, 13.8, Math.sin(a) * 16.5),
      new THREE.Vector3(Math.cos(a) * 11.2, 10.2 + (i % 2) * 1.1, Math.sin(a) * 11.2),
      new THREE.Vector3(Math.cos(a) * 5.2, 15.8, Math.sin(a) * 5.2),
    ]);
    const cable = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(curve, 20, 0.085, 8, false)), darkSteelMat);
    group.add(cable);
  }

  // 6. Braided Floor Power Cable Bundles snaking from server banks into the reactor pit
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.35;
    const c = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(a) * 16.2, 0.12, Math.sin(a) * 16.2),
      new THREE.Vector3(Math.cos(a + 0.08) * 10.5, 0.12, Math.sin(a + 0.08) * 10.5),
      new THREE.Vector3(Math.cos(a - 0.04) * 5.2, 0.1, Math.sin(a - 0.04) * 5.2),
      new THREE.Vector3(Math.cos(a - 0.04) * 4.0, -0.5, Math.sin(a - 0.04) * 4.0),
    ]);
    const cable = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(c, 22, 0.13, 8, false)), darkSteelMat);
    cable.castShadow = true;
    cable.receiveShadow = true;
    group.add(cable);
  }

  // 7. Foreground Operator Consoles (environmental storytelling!)
  const screenMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: tex.consoleScreen,
      emissive: 0x0e7490,
      emissiveMap: tex.consoleScreen,
      emissiveIntensity: 0.9,
      roughness: 0.16,
      metalness: 0.1,
    })
  );
  const consolePlacements: Array<[number, number, number, string, string, 'core-atrium' | 'vault-b' | 'security-bay' | 'ops-bridge']> = [
    [-7.4, 7.6, 0.72, 'con-security', 'Access Security Bay Console', 'security-bay'],
    [7.2, 6.8, -0.78, 'con-vault', 'Inspect Vault B Terminal 04', 'vault-b'],
    [-8.5, -5.2, 2.3, 'con-ops', 'Operations Bridge Monitor', 'ops-bridge'],
    [8.6, -4.8, -2.2, 'con-core', 'Core Atrium Diagnostic', 'core-atrium'],
  ];
  for (const [cx, cz, ry, cid, label, locId] of consolePlacements) {
    const cg = new THREE.Group();
    cg.position.set(cx, 0, cz);
    cg.rotation.y = ry;
    const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.8, 0.95, 0.75)), darkSteelMat);
    base.position.y = 0.475;
    base.castShadow = true;
    base.receiveShadow = true;
    const desk = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.05, 0.12, 0.95)), midSteelMat);
    desk.position.set(0, 0.98, 0.08);
    desk.rotation.x = 0.18;
    const screen = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.65, 0.72)), screenMat);
    screen.position.set(0, 1.38, -0.22);
    screen.rotation.x = -0.2;
    const frame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.76, 0.82, 0.08)), darkSteelMat);
    frame.position.set(0, 1.38, -0.27);
    frame.rotation.x = -0.2;

    const meta = { kind: 'console', id: cid, label, locationId: locId };
    screen.userData.interactable = meta;
    base.userData.interactable = meta;
    interactables.push(screen, base);

    cg.add(base, desk, frame, screen);
    group.add(cg);
  }

  const updateDoors = (dt: number) => {
    for (const d of doors) {
      const target = d.open ? 1 : 0;
      d.progress = THREE.MathUtils.damp(d.progress, target, 4.5, dt);
      const slide = d.progress * 1.55;
      d.leftLeaf.position.x = -0.98 - slide;
      d.rightLeaf.position.x = 0.98 + slide;
    }
  };

  return {
    group,
    turbine,
    conduitMats,
    warningLightMats,
    shaftMat,
    doors,
    interactables,
    updateDoors,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
