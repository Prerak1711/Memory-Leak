import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { EvidenceType, GamePhase, InvestigationLocationId, MediaType, PlayerSummaryView } from '@/shared/types';
import type { QualityLevel } from '@/lib/store';
import { audioManager } from '@/lib/audio';
import { createArchiveEnvironmentMap, createArchiveTextures } from '@/scene/textures';
import { buildArchiveArchitecture } from '@/scene/architecture';
import { buildMemoryCore } from '@/scene/memoryCore';
import { buildLobbyCharacters } from '@/scene/characters';
import { buildEvidenceAndTable, type SceneEvidenceItem } from '@/scene/evidence';
import { createPostPipeline, type PostPipeline } from '@/scene/postprocessing';

export interface SceneFragmentInput {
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

interface ArchiveSceneProps {
  mode: 'menu' | GamePhase;
  players: PlayerSummaryView[];
  fragments: SceneFragmentInput[];
  selectedFragmentId: string | null;
  activeLocation?: InvestigationLocationId;
  speakingUserIds?: string[];
  distortionActive: boolean;
  quality: QualityLevel;
  reducedMotion: boolean;
  slotStates?: number[];
  onSelectFragment?: (instanceId: string) => void;
  onSelectLocation?: (locationId: InvestigationLocationId) => void;
  onHoverPrompt?: (prompt: string | null) => void;
}

type CameraPresetOverride =
  | null
  | 'menu'
  | 'core-closeup'
  | 'lobby'
  | 'exploration'
  | 'vault-b'
  | 'security-bay'
  | 'ops-bridge'
  | 'inspect'
  | 'distortion'
  | 'reconstruction'
  | 'results';

declare global {
  interface Window {
    __ML_DEBUG_VIEW__?: (preset: CameraPresetOverride) => void;
  }
}

const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _colCyan = new THREE.Color(0x22d3ee);
const _colDeepCyan = new THREE.Color(0x06b6d4);
const _colRed = new THREE.Color(0xef4444);
const _colAmber = new THREE.Color(0xf59e0b);
const _colWork = new THREE.Color();

const DEMO_PLAYERS: PlayerSummaryView[] = [
  { userId: 'd1', displayName: 'Dr. Sato', avatarColor: '#22d3ee', seatIndex: 0, ready: true, connected: true, isHost: true },
  { userId: 'd2', displayName: 'J. Kessler', avatarColor: '#f59e0b', seatIndex: 1, ready: true, connected: true, isHost: false },
  { userId: 'd3', displayName: 'E. Vance', avatarColor: '#34d399', seatIndex: 2, ready: false, connected: true, isHost: false },
  { userId: 'd4', displayName: 'W. Chen', avatarColor: '#a78bfa', seatIndex: 3, ready: true, connected: true, isHost: false },
  { userId: 'd5', displayName: 'S. Alvarez', avatarColor: '#fb7185', seatIndex: 4, ready: false, connected: true, isHost: false },
  { userId: 'd6', displayName: 'O. Mercer', avatarColor: '#38bdf8', seatIndex: 5, ready: true, connected: true, isHost: false },
];

const DEMO_FRAGMENTS: SceneEvidenceItem[] = [
  { instanceId: 'df1', title: 'Vault B thermal camera frame', type: 'visual', shared: true, obscured: false },
  { instanceId: 'df2', title: 'Intercom bleed recording', type: 'audio', shared: false, obscured: false },
  { instanceId: 'df3', title: 'Override console command log', type: 'written', shared: true, obscured: false },
  { instanceId: 'df4', title: 'Coolant pump audio capture', type: 'corrupted', shared: false, obscured: false },
  { instanceId: 'df5', title: 'Physical keycard door log', type: 'written', shared: false, obscured: false },
  { instanceId: 'df6', title: 'Fire strobe sensor graph', type: 'visual', shared: true, obscured: false },
];

export const ArchiveScene: React.FC<ArchiveSceneProps> = ({
  mode,
  players,
  fragments,
  selectedFragmentId,
  activeLocation = 'core-atrium',
  speakingUserIds = [],
  distortionActive,
  quality,
  reducedMotion,
  slotStates = [0, 0, 0, 0, 0],
  onSelectFragment,
  onSelectLocation,
  onHoverPrompt,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState(false);

  const propsRef = useRef({
    mode,
    players,
    fragments,
    selectedFragmentId,
    activeLocation,
    speakingUserIds,
    distortionActive,
    quality,
    reducedMotion,
    slotStates,
    onSelectFragment,
    onSelectLocation,
    onHoverPrompt,
  });

  useEffect(() => {
    propsRef.current = {
      mode,
      players,
      fragments,
      selectedFragmentId,
      activeLocation,
      speakingUserIds,
      distortionActive,
      quality,
      reducedMotion,
      slotStates,
      onSelectFragment,
      onSelectLocation,
      onHoverPrompt,
    };
  }, [
    mode,
    players,
    fragments,
    selectedFragmentId,
    activeLocation,
    speakingUserIds,
    distortionActive,
    quality,
    reducedMotion,
    slotStates,
    onSelectFragment,
    onSelectLocation,
    onHoverPrompt,
  ]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas');
        const gl = probe.getContext('webgl2') || probe.getContext('webgl');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl && propsRef.current.quality !== 'low',
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(true);
      return;
    }

    const w0 = container.clientWidth || window.innerWidth;
    const h0 = Math.max(1, container.clientHeight || window.innerHeight);

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : propsRef.current.quality === 'low' ? 1 : Math.min(window.devicePixelRatio, 2)
    );
    renderer.shadowMap.enabled = !isSoftwareGl && propsRef.current.quality !== 'low';
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(w0, h0);
    container.appendChild(renderer.domElement);

    const onLost = (e: Event) => {
      e.preventDefault();
      setWebglError(true);
    };
    const onRestored = () => setWebglError(false);
    renderer.domElement.addEventListener('webglcontextlost', onLost);
    renderer.domElement.addEventListener('webglcontextrestored', onRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050911);
    scene.fog = new THREE.FogExp2(0x050911, 0.019);

    // Custom dark cinematic reflection environment (keeps shadows moody & metals crisp!)
    const envTex = createArchiveEnvironmentMap(renderer);
    scene.environment = envTex;

    const camera = new THREE.PerspectiveCamera(44, w0 / h0, 0.1, 90);
    camera.position.set(-5.6, 3.65, 15.6);

    // Cinematic lighting rig: architectural relief on brutalist concrete ribs + cyan core + amber flank
    const hemi = new THREE.HemisphereLight(0x2d4f78, 0x0c1420, 0.85);
    scene.add(hemi);

    const keySpot = new THREE.SpotLight(0xd2ecff, 125, 42, Math.PI * 0.38, 0.7, 1.3);
    keySpot.position.set(0, 17.5, 4.0);
    keySpot.target.position.set(0, 0.5, 0);
    keySpot.castShadow = !isSoftwareGl && propsRef.current.quality !== 'low';
    keySpot.shadow.mapSize.set(1024, 1024);
    keySpot.shadow.bias = -0.0005;
    keySpot.shadow.normalBias = 0.03;
    scene.add(keySpot, keySpot.target);

    // Hero core internal pool light
    const coreLight = new THREE.PointLight(0x06b6d4, 28, 26, 1.3);
    coreLight.position.set(0, 3.6, 0);
    scene.add(coreLight);

    // Pit uplight giving dramatic industrial rim lighting on pylons & lower chassis
    const pitLight = new THREE.PointLight(0x0891b2, 16, 16, 1.45);
    pitLight.position.set(0, -0.7, 0);
    scene.add(pitLight);

    // Architectural wall-wash fill so brutalist concrete buttresses, blast doors & mezzanine catwalk read clearly
    const leftAmberWash = new THREE.PointLight(0xd97706, 22, 26, 1.4);
    leftAmberWash.position.set(-13.5, 5.2, 6.5);
    scene.add(leftAmberWash);

    const rightCoolWash = new THREE.PointLight(0x38bdf8, 18, 26, 1.4);
    rightCoolWash.position.set(13.5, 6.0, 2.5);
    scene.add(rightCoolWash);

    // Subtle front operative fill active during Lobby so armored suits catch specular edge highlights
    const lobbyFill = new THREE.PointLight(0xcbe8ff, 0, 18, 1.35);
    lobbyFill.position.set(0, 3.6, 12.2);
    scene.add(lobbyFill);

    // Subtle warm tungsten industrial rim from left flank (Dead Space / Control contrast!)
    const warmFlank = new THREE.DirectionalLight(0xf59e0b, 0.72);
    warmFlank.position.set(-14, 7.5, 9);
    scene.add(warmFlank);

    // Cool rim backlight separating hero core & operative silhouettes from walls
    const backRim = new THREE.DirectionalLight(0x38bdf8, 1.15);
    backRim.position.set(8, 10, -14);
    scene.add(backRim);

    // Build all modular scene assemblies
    const tex = createArchiveTextures(renderer);
    const arch = buildArchiveArchitecture(tex);
    const core = buildMemoryCore(tex);
    const chars = buildLobbyCharacters();
    const ev = buildEvidenceAndTable(tex);

    scene.add(arch.group);
    scene.add(core.group);
    scene.add(chars.group);
    scene.add(ev.shardsGroup);
    scene.add(ev.tableGroup);

    // Soft circular atmospheric dust motes (NOT square pixels!)
    const dustCount = 240;
    const dustGeo = new THREE.BufferGeometry();
    const dustPos = new Float32Array(dustCount * 3);
    const dustSpeeds = new Float32Array(dustCount);
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3] = (Math.random() - 0.5) * 30;
      dustPos[i * 3 + 1] = Math.random() * 14;
      dustPos[i * 3 + 2] = (Math.random() - 0.5) * 30;
      dustSpeeds[i] = 0.08 + Math.random() * 0.2;
    }
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    const dustMat = new THREE.PointsMaterial({
      color: 0xbae6fd,
      map: tex.particleSprite,
      size: 0.22,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const dust = new THREE.Points(dustGeo, dustMat);
    scene.add(dust);

    // Post-processing pipeline (active on real GPUs when quality !== 'low')
    let post: PostPipeline | null = null;
    if (!isSoftwareGl && propsRef.current.quality !== 'low') {
      post = createPostPipeline(renderer, scene, camera, w0, h0);
    }

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Visual inspection preset override hook (snaps camera & scene state cleanly)
    let overridePreset: CameraPresetOverride = null;
    let snapNextFrame = false;
    window.__ML_DEBUG_VIEW__ = (preset) => {
      overridePreset = preset;
      snapNextFrame = true;
    };

    // Raycasting & pointer parallax
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerX = 0;
    let pointerY = 0;
    let hoveredId: string | null = null;
    let lastRaycast = 0;

    let lastPrompt: string | null = null;
    const setPrompt = (next: string | null) => {
      if (next !== lastPrompt) {
        lastPrompt = next;
        propsRef.current.onHoverPrompt?.(next);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      pointerX = nx;
      pointerY = ny;
      pointer.set(nx, ny);

      const now = performance.now();
      if (now - lastRaycast < 65) return;
      lastRaycast = now;
      raycaster.setFromCamera(pointer, camera);

      if (ev.shardsGroup.visible && ev.hitboxes.length > 0) {
        const shardHits = raycaster.intersectObjects(ev.hitboxes, false);
        if (shardHits.length > 0) {
          hoveredId = (shardHits[0].object.userData.instanceId as string) ?? null;
          const match = propsRef.current.fragments.find((f) => f.instanceId === hoveredId);
          setPrompt(match ? `Inspect Evidence · ${match.title}` : 'Inspect Evidence');
          renderer.domElement.style.cursor = 'pointer';
          return;
        }
      }
      hoveredId = null;

      if (propsRef.current.mode !== 'lobby') {
        const propHits = raycaster.intersectObjects(arch.interactables, false);
        if (propHits.length > 0) {
          const meta = propHits[0].object.userData.interactable as
            | { kind: 'door' | 'console'; id: string; label: string; locationId: InvestigationLocationId }
            | undefined;
          if (meta) {
            setPrompt(meta.label);
            renderer.domElement.style.cursor = 'pointer';
            return;
          }
        }
      }

      setPrompt(null);
      renderer.domElement.style.cursor = 'default';
    };

    const handlePointerDown = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(pointer, camera);

      if (ev.shardsGroup.visible && ev.hitboxes.length > 0) {
        const shardHits = raycaster.intersectObjects(ev.hitboxes, false);
        if (shardHits.length > 0) {
          const id = shardHits[0].object.userData.instanceId as string;
          if (id) {
            audioManager.playInspect();
            propsRef.current.onSelectFragment?.(id);
            return;
          }
        }
      }

      if (propsRef.current.mode !== 'lobby') {
        const propHits = raycaster.intersectObjects(arch.interactables, false);
        if (propHits.length > 0) {
          const meta = propHits[0].object.userData.interactable as
            | { kind: 'door' | 'console'; id: string; label: string; locationId: InvestigationLocationId }
            | undefined;
          if (meta?.kind === 'door') {
            const door = arch.doors.find((d) => d.id === meta.id);
            if (door) {
              door.open = !door.open;
              audioManager.playDoorSlide();
              if (door.open) propsRef.current.onSelectLocation?.(meta.locationId);
            }
          } else if (meta?.kind === 'console') {
            audioManager.playConsoleBeep();
            propsRef.current.onSelectLocation?.(meta.locationId);
          }
        }
      }
    };

    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerdown', handlePointerDown);

    const handleResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = Math.max(1, container.clientHeight || window.innerHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      post?.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let elapsed = 0;
    let distBlend = 0;
    const currentLook = new THREE.Vector3(-2.75, 3.25, 0);

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const instant = snapNextFrame;
      snapNextFrame = false;

      const s = propsRef.current;
      const motionScale = s.reducedMotion ? 0.12 : 1.0;
      elapsed += dt * motionScale;

      const activeView = overridePreset ?? s.mode;
      const isMenu = activeView === 'menu';
      const isLobby = activeView === 'lobby';
      const isCloseCore = activeView === 'core-closeup';
      const isRecon = activeView === 'reconstruction';
      const isResults = activeView === 'results';
      const isInspect = activeView === 'inspect';
      const isDistortion = activeView === 'distortion' || s.distortionActive;
      const isInvestigation =
        activeView === 'exploration' ||
        activeView === 'discussion' ||
        activeView === 'final_investigation' ||
        activeView === 'distortion' ||
        activeView === 'vault-b' ||
        activeView === 'security-bay' ||
        activeView === 'ops-bridge' ||
        isInspect;

      distBlend = instant ? (isDistortion ? 1 : 0) : THREE.MathUtils.damp(distBlend, isDistortion ? 1 : 0, 3.8, dt);

      // Update cooling turbine & interactive sliding blast doors
      arch.turbine.rotation.y += dt * (isDistortion ? 0.85 : 0.22) * motionScale;
      arch.updateDoors(dt);

      // Update Memory Core rig
      core.update(dt, elapsed, distBlend, motionScale);

      // Sync Lobby Characters (real players, or showcase crew when inspecting via debug preset)
      chars.group.visible = isLobby;
      if (isLobby) {
        const displayPlayers = overridePreset === 'lobby' && s.players.length === 0 ? DEMO_PLAYERS : s.players;
        chars.sync(displayPlayers, dt, elapsed, distBlend, motionScale, instant, s.speakingUserIds);
      }

      // Sync Evidence Shards
      ev.shardsGroup.visible = isInvestigation;
      let focusedPos: THREE.Vector3 | null = null;
      if (isInvestigation) {
        const displayFrags =
          overridePreset && s.fragments.length === 0 ? DEMO_FRAGMENTS : s.fragments.slice(0, 12);
        ev.syncShards(displayFrags);
        const selId = isInspect ? (s.selectedFragmentId ?? displayFrags[2]?.instanceId ?? null) : s.selectedFragmentId;
        focusedPos = ev.updateShards(dt, elapsed, selId, hoveredId, distBlend, motionScale);
      }

      // Update Forensic Reconstruction Table
      const activeSlots = overridePreset === 'reconstruction' ? [1, 1, 0, 1, 0] : s.slotStates;
      ev.updateTable(dt, elapsed, isRecon || isResults, activeSlots, motionScale, instant);

      // Dramatic Lighting Shift during Distortion
      _colWork.copy(_colDeepCyan).lerp(_colRed, distBlend);
      coreLight.color.copy(_colWork);
      pitLight.color.copy(_colWork);
      rightCoolWash.color.copy(_colWork);
      arch.shaftMat.uniforms.uColor.value.copy(_colWork);
      arch.conduitMats.forEach((m) => {
        m.emissive.copy(_colWork);
        m.color.copy(_colCyan).lerp(_colRed, distBlend);
      });
      core.accentMats.forEach((m) => {
        m.emissive.copy(_colWork);
        m.color.copy(_colCyan).lerp(_colRed, distBlend);
      });
      arch.warningLightMats.forEach((m) => {
        m.emissive.copy(_colAmber).lerp(_colRed, distBlend);
        m.emissiveIntensity = isDistortion ? 1.9 + Math.sin(now * 0.02) * 0.9 : 1.35;
      });
      const flicker =
        isDistortion && !s.reducedMotion ? 0.85 + Math.abs(Math.sin(now * 0.017)) * 0.75 : 1.0;
      coreLight.intensity = 28 * flicker;
      pitLight.intensity = 16 * flicker;
      keySpot.intensity = isDistortion ? 56 * flicker : isRecon ? 140 : 125;
      leftAmberWash.intensity = isDistortion ? 34 * flicker : 22;
      lobbyFill.intensity = isLobby ? 22 : isRecon ? 12 : 0;
      arch.shaftMat.uniforms.uOpacity.value = isDistortion ? 0.14 * flicker : 0.17;

      // Dust particles
      const pAttr = dustGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < dustCount; i++) {
        let y = pAttr.getY(i) + dustSpeeds[i] * dt * (isDistortion ? 2.4 : 1.0) * motionScale;
        if (y > 14) y = 0.2;
        pAttr.setY(i, y);
      }
      pAttr.needsUpdate = true;
      dustMat.color.copy(_colCyan).lerp(_colRed, distBlend * 0.65);

      // Intentional Phase-Specific Camera Choreography
      if (isMenu) {
        // Rule-of-thirds establishing shot: Memory Core sits cleanly in right half away from left title!
        _targetPos.set(
          -5.6 + Math.sin(elapsed * 0.11) * 0.65 + pointerX * 0.4 * motionScale,
          3.65 + pointerY * 0.2 * motionScale,
          15.6
        );
        _targetLook.set(-2.75, 3.25, 0);
      } else if (isCloseCore) {
        _targetPos.set(3.2 + Math.sin(elapsed * 0.15) * 0.45, 3.9, 6.4);
        _targetLook.set(0, 3.5, 0);
      } else if (isLobby) {
        _targetPos.set(pointerX * 0.35 * motionScale, 2.85, 14.8);
        _targetLook.set(0, 1.8, 5.2);
      } else if (isRecon) {
        _targetPos.set(3.4 + pointerX * 0.35 * motionScale, 5.05, 13.8);
        _targetLook.set(0, 1.05, 7.6);
      } else if (isResults) {
        _targetPos.set(-3.8 + Math.sin(elapsed * 0.14) * 0.5, 3.25, 15.8);
        _targetLook.set(0, 2.55, 2.2);
      } else if (focusedPos) {
        _camDir.subVectors(new THREE.Vector3(0, focusedPos.y, 13.5), focusedPos).normalize();
        _targetPos.copy(focusedPos).addScaledVector(_camDir, 3.35);
        _targetPos.y += 0.15;
        _targetLook.copy(focusedPos);
      } else {
        const locView =
          overridePreset === 'vault-b' || overridePreset === 'security-bay' || overridePreset === 'ops-bridge'
            ? overridePreset
            : s.activeLocation;
        if (locView === 'vault-b') {
          _targetPos.set(9.2 + pointerX * 0.4 * motionScale, 2.35 + pointerY * 0.16 * motionScale, 9.6);
          _targetLook.set(2.5, 2.1, -6.0);
        } else if (locView === 'security-bay') {
          _targetPos.set(-9.6 + pointerX * 0.35 * motionScale, 2.25 + pointerY * 0.14 * motionScale, 9.2);
          _targetLook.set(-2.0, 2.1, 1.5);
        } else if (locView === 'ops-bridge') {
          _targetPos.set(-5.8 + pointerX * 0.45 * motionScale, 8.6 + pointerY * 0.18 * motionScale, 12.6);
          _targetLook.set(0, 1.8, -1.5);
        } else {
          _targetPos.set(
            Math.sin(elapsed * 0.08) * 1.1 + pointerX * 0.45 * motionScale,
            3.25 + pointerY * 0.2 * motionScale,
            13.2
          );
          _targetLook.set(0, 2.35, 0.5);
        }
      }

      if (isDistortion && !s.reducedMotion) {
        _targetPos.x += (Math.random() - 0.5) * 0.16;
        _targetPos.y += (Math.random() - 0.5) * 0.1;
      }

      if (instant) {
        camera.position.copy(_targetPos);
        currentLook.copy(_targetLook);
      } else {
        const dampRate = 2.8;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetPos.x, dampRate, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetPos.y, dampRate, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetPos.z, dampRate, dt);
        currentLook.x = THREE.MathUtils.damp(currentLook.x, _targetLook.x, dampRate + 0.5, dt);
        currentLook.y = THREE.MathUtils.damp(currentLook.y, _targetLook.y, dampRate + 0.5, dt);
        currentLook.z = THREE.MathUtils.damp(currentLook.z, _targetLook.z, dampRate + 0.5, dt);
      }
      camera.lookAt(currentLook);
      if (isDistortion && !s.reducedMotion) {
        camera.rotation.z += 0.032;
      }

      if (post && s.quality !== 'low') {
        post.update(elapsed, distBlend, s.reducedMotion);
        post.composer.render();
      } else {
        renderer.render(scene, camera);
      }

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    tick();

    return () => {
      disposed = true;
      delete window.__ML_DEBUG_VIEW__;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('webglcontextlost', onLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onRestored);
      post?.dispose();
      arch.dispose();
      core.dispose();
      chars.dispose();
      ev.dispose();
      tex.dispose();
      envTex.dispose();
      dustGeo.dispose();
      dustMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (webglError) {
    return (
      <div
        className="fixed inset-0 z-0"
        style={{
          background: distortionActive
            ? 'radial-gradient(circle at 60% 42%, rgba(239,68,68,0.25), #04070d 65%)'
            : 'radial-gradient(circle at 60% 42%, rgba(6,182,212,0.18), #04070d 65%)',
        }}
      />
    );
  }

  return (
    <>
      <div ref={mountRef} className="fixed inset-0 z-0 h-full w-full" aria-hidden="true" />
      {distortionActive && !reducedMotion && (
        <div
          className="pointer-events-none fixed inset-0 z-[1] overflow-hidden"
          style={{ boxShadow: 'inset 0 0 140px rgba(239, 68, 68, 0.36)' }}
          aria-hidden="true"
        >
          <div className="distortion-scanline absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-transparent via-red-500/20 to-transparent" />
        </div>
      )}
    </>
  );
};
