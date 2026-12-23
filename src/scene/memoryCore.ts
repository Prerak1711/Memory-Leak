import * as THREE from 'three';
import type { ArchiveTextureLibrary } from './textures';

export interface MemoryCoreRig {
  group: THREE.Group;
  coreAssembly: THREE.Group;
  outerRing: THREE.Group;
  midRing: THREE.Group;
  innerRing: THREE.Group;
  crystal: THREE.Mesh;
  energyMaterial: THREE.ShaderMaterial;
  accentMats: THREE.MeshStandardMaterial[];
  shards: Array<{ mesh: THREE.Group; radius: number; angle: number; speed: number; yOffset: number }>;
  setDistortion: (amount: number, time: number) => void;
  update: (dt: number, elapsed: number, distortion: number, motionScale: number) => void;
  dispose: () => void;
}

/**
 * Builds the Hero Object: the suspended MEMORY CORE containment assembly.
 * Designed as a heavy, credible, multi-layered sci-fi machine:
 * - 4 angled hydraulic support pylons rising from the recessed pit floor
 * - Recessed turbine drain grate & machined dark-titanium pit collar
 * - Descending cryonic umbilical tower with segmented machined docking crown
 * - 3 precision beveled gimbaled containment rings (gunmetal flanges, copper coils, radiator fins, hairline LED slits)
 * - Radial emitter probes aimed inward at a razor-faceted luminous crystal matrix core
 * - Outer translucent glass containment shell & delicate inner wire-lattice gyro
 * - Orbiting machined titanium memory data-blades
 */
export function buildMemoryCore(tex: ArchiveTextureLibrary): MemoryCoreRig {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const accentMats: THREE.MeshStandardMaterial[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const gunmetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: tex.brushedMetal.map,
      roughnessMap: tex.brushedMetal.roughnessMap,
      bumpMap: tex.brushedMetal.bumpMap,
      bumpScale: 0.025,
      color: 0x52657c,
      metalness: 0.9,
      roughness: 0.28,
    })
  );
  const darkHousingMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x161f2c,
      metalness: 0.78,
      roughness: 0.44,
    })
  );
  const copperAccentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb07642,
      metalness: 0.92,
      roughness: 0.28,
    })
  );
  const glowSlitMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x67e8f9,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.9,
      roughness: 0.15,
      metalness: 0.15,
    })
  );
  accentMats.push(glowSlitMat);

  const subtleSlitMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x0284c7,
      emissiveIntensity: 1.15,
      roughness: 0.2,
      metalness: 0.2,
    })
  );
  accentMats.push(subtleSlitMat);

  // Heavy lower reactor foundation pedestal inside pit (flush at y = -1.6)
  const lowerBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.75, 3.4, 0.85, 8)), darkHousingMat);
  lowerBase.position.y = -1.18;
  lowerBase.receiveShadow = true;
  lowerBase.castShadow = true;
  group.add(lowerBase);

  const lowerCollar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.15, 2.55, 0.48, 12)), gunmetalMat);
  lowerCollar.position.y = -0.52;
  group.add(lowerCollar);

  // Machined containment drain well with recessed segmented LED slits (replaces flat white floating ring!)
  const wellHousing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.92, 0.14, 12, 32)), darkHousingMat);
  wellHousing.rotation.x = Math.PI / 2;
  wellHousing.position.y = -0.26;
  group.add(wellHousing);

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const fin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.08, 3.4)), gunmetalMat);
    fin.position.set(0, -0.34, 0);
    fin.rotation.y = a;
    group.add(fin);

    const led = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.75, 0.04, 0.08)), subtleSlitMat);
    led.position.set(Math.cos(a) * 1.92, -0.14, Math.sin(a) * 1.92);
    led.rotation.y = -a + Math.PI / 2;
    group.add(led);
  }

  // 4 Heavy Angled Hydraulic Containment Pylons clamping the outer core axis
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const pylon = new THREE.Group();
    pylon.rotation.y = a;

    const strutShape = new THREE.Shape();
    strutShape.moveTo(2.45, -1.6);
    strutShape.lineTo(3.88, -1.6);
    strutShape.lineTo(3.62, 0.65);
    strutShape.lineTo(2.94, 3.3);
    strutShape.lineTo(2.58, 3.3);
    strutShape.lineTo(2.98, 0.42);
    strutShape.closePath();

    const strutGeo = trackGeo(
      new THREE.ExtrudeGeometry(strutShape, {
        depth: 0.48,
        bevelEnabled: true,
        bevelSize: 0.045,
        bevelThickness: 0.045,
        bevelSegments: 2,
      })
    );
    strutGeo.translate(0, 0, -0.24);
    const strut = new THREE.Mesh(strutGeo, darkHousingMat);
    strut.castShadow = true;
    strut.receiveShadow = true;
    pylon.add(strut);

    // Side metallic reinforcement gusset plate
    const plate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 1.85, 0.6)), gunmetalMat);
    plate.position.set(3.25, 0.55, 0);
    plate.rotation.z = 0.14;
    pylon.add(plate);

    // Hydraulic brushed chrome piston rod + copper collar
    const piston = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 3.15, 12)), gunmetalMat);
    piston.position.set(2.62, 0.18, 0);
    piston.rotation.z = -0.18;
    pylon.add(piston);

    const pCollar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.16, 0.16, 0.24, 12)), copperAccentMat);
    pCollar.position.set(2.44, 1.12, 0);
    pCollar.rotation.z = -0.18;
    pylon.add(pCollar);

    // Clamp head gripping core axis
    const clamp = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.64, 0.56, 0.74)), gunmetalMat);
    clamp.position.set(2.72, 3.3, 0);
    pylon.add(clamp);

    const clampLamp = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 0.28, 0.42)), glowSlitMat);
    clampLamp.position.set(2.4, 3.3, 0);
    pylon.add(clampLamp);

    group.add(pylon);
  }

  // Descending Ceiling Umbilical Conduit Spine (connects overhead turbine to upper crown)
  const topSpine = new THREE.Group();
  const spineCore = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.95, 0.68, 11.4, 16)), darkHousingMat);
  spineCore.position.y = 12.6;
  topSpine.add(spineCore);

  for (let i = 0; i < 6; i++) {
    const collar = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(1.18 - i * 0.04, 1.2 - i * 0.04, 0.36, 12)),
      i % 2 === 0 ? gunmetalMat : darkHousingMat
    );
    collar.position.y = 7.7 + i * 1.65;
    topSpine.add(collar);
  }
  const crownCap = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.85, 1.1, 0.75, 12)), gunmetalMat);
  crownCap.position.y = 6.72;
  topSpine.add(crownCap);

  // Heavy dark machined docking crown collar with segmented recessed LED emitters (no floating bright ring!)
  const crownHousing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.52, 0.14, 12, 24)), darkHousingMat);
  crownHousing.rotation.x = Math.PI / 2;
  crownHousing.position.y = 6.32;
  topSpine.add(crownHousing);

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const emitter = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.55, 0.055, 0.08)), glowSlitMat);
    emitter.position.set(Math.cos(a) * 1.52, 6.18, Math.sin(a) * 1.52);
    emitter.rotation.y = -a + Math.PI / 2;
    topSpine.add(emitter);
  }
  group.add(topSpine);

  // Floating Hero Core Assembly
  const coreAssembly = new THREE.Group();
  coreAssembly.position.y = 3.55;
  group.add(coreAssembly);

  const createMachinedRing = (radius: number, thickness: number, depth: number, finCount: number): THREE.Group => {
    const rGroup = new THREE.Group();
    const shape = new THREE.Shape();
    shape.absarc(0, 0, radius + thickness, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    hole.absarc(0, 0, radius, 0, Math.PI * 2, true);
    shape.holes.push(hole);

    const ringGeo = trackGeo(
      new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: true,
        bevelSize: 0.025,
        bevelThickness: 0.025,
        bevelSegments: 2,
        curveSegments: 56,
      })
    );
    ringGeo.translate(0, 0, -depth / 2);
    const main = new THREE.Mesh(ringGeo, gunmetalMat);
    main.castShadow = true;
    rGroup.add(main);

    // Hairline recessed inner emissive data slit
    const slit = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(radius - 0.015, 0.018, 8, 64)),
      subtleSlitMat
    );
    rGroup.add(slit);

    // Machined cooling fins / copper coupling bolts around circumference
    const finGeo = trackGeo(new THREE.BoxGeometry(0.16, thickness + 0.14, depth + 0.12));
    for (let i = 0; i < finCount; i++) {
      const a = (i / finCount) * Math.PI * 2;
      const fin = new THREE.Mesh(finGeo, i % 4 === 0 ? copperAccentMat : darkHousingMat);
      fin.position.set(Math.cos(a) * (radius + thickness * 0.52), Math.sin(a) * (radius + thickness * 0.52), 0);
      fin.rotation.z = a - Math.PI / 2;
      rGroup.add(fin);

      // Inward focal emitter pins on major cardinal points
      if (finCount <= 12 && i % 3 === 0) {
        const pin = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.055, 0.34, 6)), gunmetalMat);
        pin.position.set(Math.cos(a) * (radius - 0.16), Math.sin(a) * (radius - 0.16), 0);
        pin.rotation.z = a + Math.PI / 2;
        rGroup.add(pin);
      }
    }
    return rGroup;
  };

  const outerRing = createMachinedRing(2.42, 0.24, 0.28, 12);
  outerRing.rotation.x = 0.32;
  const midRing = createMachinedRing(1.98, 0.18, 0.22, 16);
  midRing.rotation.y = Math.PI / 4;
  const innerRing = createMachinedRing(1.56, 0.13, 0.18, 8);
  innerRing.rotation.x = Math.PI / 2.2;
  coreAssembly.add(outerRing, midRing, innerRing);

  // Crisp subtle outer optical containment glass shell
  const glassShellMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x0b1628,
      roughness: 0.06,
      metalness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    })
  );
  const glassShell = new THREE.Mesh(trackGeo(new THREE.IcosahedronGeometry(1.32, 1)), glassShellMat);
  glassShell.renderOrder = 2;
  coreAssembly.add(glassShell);

  // Razor-sharp faceted internal energy crystal shader (zero blurry polka dots!)
  const energyMaterial = trackMat(
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uColorA: { value: new THREE.Color(0x03253d) },
        uColorB: { value: new THREE.Color(0x67e8f9) },
        uDistortion: { value: 0 },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        varying vec3 vLocalPos;
        varying vec3 vViewPos;
        void main() {
          vLocalPos = position;
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldPos = worldPos.xyz;
          vec4 mv = viewMatrix * worldPos;
          vViewPos = -mv.xyz;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying vec3 vWorldPos;
        varying vec3 vLocalPos;
        varying vec3 vViewPos;
        uniform float uTime;
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        uniform float uDistortion;
        void main() {
          // Flat-shaded geometric face normal gives razor-sharp crystalline facets!
          vec3 fdx = dFdx(vViewPos);
          vec3 fdy = dFdy(vViewPos);
          vec3 n = normalize(cross(fdx, fdy));
          vec3 v = normalize(vViewPos);
          float fresnel = pow(1.0 - abs(dot(n, v)), 1.9);
          // Crisp internal refractive facet gleam + vertical scanning energy pulse
          float scan = pow(max(0.0, sin(vLocalPos.y * 14.0 - uTime * 3.2)), 6.0);
          float facetLight = abs(dot(n, normalize(vec3(0.4, 0.85, 0.5))));
          float coreHot = smoothstep(0.95, 0.1, length(vLocalPos));
          vec3 col = mix(uColorA, uColorB, clamp(fresnel * 1.15 + facetLight * 0.42 + scan * 0.55, 0.0, 1.0));
          col += uColorB * coreHot * 0.55;
          if (uDistortion > 0.05) {
            float band = step(0.84, fract(sin(floor(vLocalPos.y * 24.0) * 91.7 + uTime * 16.0) * 43758.5));
            col = mix(col, vec3(1.0, 0.16, 0.16) * 2.1, band * uDistortion);
          }
          gl_FragColor = vec4(col, 0.96);
        }
      `,
    })
  );

  // Sharp multi-axis octahedral prism crystal + slender inner glowing filament axis
  const crystal = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.92, 0)), energyMaterial);
  crystal.scale.set(0.88, 1.24, 0.88);
  coreAssembly.add(crystal);

  // Crisp glowing inner wire lattice hugging the crystal edges
  const edgeGeo = trackGeo(new THREE.EdgesGeometry(crystal.geometry));
  const edgeMat = trackMat(new THREE.LineBasicMaterial({ color: 0xa5f3fc, transparent: true, opacity: 0.72 }));
  const crystalEdges = new THREE.LineSegments(edgeGeo, edgeMat);
  crystalEdges.scale.copy(crystal.scale).multiplyScalar(1.02);
  coreAssembly.add(crystalEdges);

  // Delicate secondary counter-rotating shard frame around crystal
  const cageMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x64748b,
      metalness: 0.95,
      roughness: 0.2,
    })
  );
  const cageRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.16, 0.022, 6, 4)), cageMat);
  cageRing.rotation.x = Math.PI / 3;
  coreAssembly.add(cageRing);

  // Orbiting physical machined titanium memory data-blades (with recessed LED spine)
  const shards: MemoryCoreRig['shards'] = [];
  const bladeBodyGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.42, 0.04));
  const bladeCapGeo = trackGeo(new THREE.BoxGeometry(0.13, 0.05, 0.06));
  const bladeLedGeo = trackGeo(new THREE.BoxGeometry(0.025, 0.28, 0.048));
  for (let i = 0; i < 12; i++) {
    const blade = new THREE.Group();
    blade.add(new THREE.Mesh(bladeBodyGeo, i % 4 === 0 ? copperAccentMat : gunmetalMat));
    const capT = new THREE.Mesh(bladeCapGeo, darkHousingMat);
    capT.position.y = 0.21;
    const capB = new THREE.Mesh(bladeCapGeo, darkHousingMat);
    capB.position.y = -0.21;
    const led = new THREE.Mesh(bladeLedGeo, glowSlitMat);
    blade.add(capT, capB, led);

    const radius = 2.95 + (i % 3) * 0.36;
    const angle = (i / 12) * Math.PI * 2;
    const yOffset = ((i % 5) - 2) * 0.38;
    coreAssembly.add(blade);
    shards.push({ mesh: blade, radius, angle, speed: 0.22 + (i % 4) * 0.06, yOffset });
  }

  const colNormalA = new THREE.Color(0x04243d);
  const colNormalB = new THREE.Color(0x67e8f9);
  const colAlertA = new THREE.Color(0x3a0808);
  const colAlertB = new THREE.Color(0xff4242);

  const setDistortion = (amount: number, time: number) => {
    energyMaterial.uniforms.uTime.value = time;
    energyMaterial.uniforms.uDistortion.value = amount;
    energyMaterial.uniforms.uColorA.value.copy(colNormalA).lerp(colAlertA, amount);
    energyMaterial.uniforms.uColorB.value.copy(colNormalB).lerp(colAlertB, amount);
    edgeMat.color.setHex(amount > 0.4 ? 0xfca5a5 : 0xa5f3fc);
  };

  const update = (dt: number, elapsed: number, distortion: number, motionScale: number) => {
    const speedBoost = 1 + distortion * 2.4;
    coreAssembly.position.y = 3.55 + Math.sin(elapsed * 0.85) * 0.09 * motionScale;
    outerRing.rotation.z += dt * 0.16 * speedBoost * motionScale;
    outerRing.rotation.y += dt * 0.08 * motionScale;
    midRing.rotation.x -= dt * 0.24 * speedBoost * motionScale;
    midRing.rotation.y += dt * 0.22 * speedBoost * motionScale;
    innerRing.rotation.z -= dt * 0.38 * speedBoost * motionScale;
    innerRing.rotation.x += dt * 0.19 * speedBoost * motionScale;
    crystal.rotation.y += dt * 0.34 * speedBoost * motionScale;
    crystalEdges.rotation.y = crystal.rotation.y;
    cageRing.rotation.z -= dt * 0.45 * speedBoost * motionScale;

    if (distortion > 0.1 && motionScale > 0.2) {
      outerRing.rotation.x = 0.32 + Math.sin(elapsed * 18) * 0.05 * distortion;
    }

    shards.forEach((s) => {
      const a = s.angle + elapsed * s.speed * speedBoost;
      s.mesh.position.set(
        Math.cos(a) * s.radius,
        s.yOffset + Math.sin(elapsed * 1.4 + s.angle) * 0.14 * motionScale,
        Math.sin(a) * s.radius
      );
      s.mesh.rotation.set(0.22, -a, Math.sin(elapsed + s.angle) * 0.26);
    });

    setDistortion(distortion, elapsed);
  };

  return {
    group,
    coreAssembly,
    outerRing,
    midRing,
    innerRing,
    crystal,
    energyMaterial,
    accentMats,
    shards,
    setDistortion,
    update,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
