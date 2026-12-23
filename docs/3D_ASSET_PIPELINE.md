# MEMORY LEAK — 3D Asset & Visual Pipeline

## Art Direction
The Archive facility is styled as a monumental underground memory research chamber inspired by brutalist sci-fi industrial architecture (*Control*, *Dead Space*, *Alien: Isolation*, *The Callisto Protocol*):
- **Palette**: Dark charcoal/graphite concrete and gunmetal steel (`#050911`–`#26303d`) dominate non-emissive surfaces. Controlled electric cyan (`#06b6d4` / `#22d3ee`) guides focal attention toward the central Memory Core, with warm tungsten amber (`#d97706`) flank fill for depth separation. During Distortion events, conduits, lighting, core plasma, and scanlines shift dynamically to emergency crimson (`#ef4444`).
- **Lighting & Reflections**: ACES filmic tone mapping (`exposure: 1.08`), custom dark PMREM reflection studio (`createArchiveEnvironmentMap`), overhead soft-shadow spotlight, recessed pit uplight, architectural wall-wash fills, and a custom Fresnel-faded GLSL volumetric light shaft (zero hard silhouette cone edges).

## Modular Scene Architecture (`src/scene/`)
To guarantee zero broken URLs, zero external CDN dependencies, and instant offline/container loading, all PBR materials, architectural assemblies, characters, evidence slates, and shaders are procedurally synthesized locally in TypeScript using Three.js:

| Module | Contents |
| --- | --- |
| `src/scene/textures.ts` | Procedural PBR Canvas textures (`floor`, `concrete`, `serverRack`, `brushedMetal`, `hazardTrim`, `particleSprite`, `shaftAlpha`, `consoleScreen`, `tableSchematic`) with `SRGBColorSpace` on albedo maps, linear roughness/bump maps, max anisotropy, plus `createArchiveEnvironmentMap`. |
| `src/scene/architecture.ts` | Full 360° 12-bay brutalist chamber: annular floor with cut-out central reactor pit, hazard curb ring, radial guide strips, bollards, slanted extruded concrete buttresses, outer concrete backing shell, twin-tier server rack bays, 2 recessed industrial blast corridors, suspended mezzanine catwalk ring with instanced handrails, vaulted ceiling turbine aperture with animated 8-blade turbine, Fresnel-faded volumetric light shaft, hanging catenary umbilical cables, floor power bundles, and 4 foreground operator consoles. |
| `src/scene/memoryCore.ts` | Hero Memory Core assembly: lower reactor foundation, recessed pit drain grate with segmented LEDs, 4 angled hydraulic containment pylons with chrome pistons & copper collars, descending ceiling umbilical spine & machined docking crown, 3 beveled gimbaled containment rings (`ExtrudeGeometry` with radiator fins & inward emitter pins), translucent glass containment shell, custom flat-faceted GLSL crystal core shader with wire-lattice cage, and 12 orbiting machined titanium data-blades. |
| `src/scene/characters.ts` | 10 articulated Archive Operative stations arranged in a non-overlapping staggered crescent: chamfered hex pads, hairline status rings, armored boots/greaves/thighs, tapered chest armor plate, dorsal dual-canister life-support rig, contoured helmet with glossy faceplate & emissive visor slit, articulated arms, host beacon diamond, and Canvas-drawn editorial nameplates with procedural breathing/head-scan/arrival/distortion animations. |
| `src/scene/evidence.ts` | Translucent editorial forensic Evidence Data-Slates (thin titanium frame, hairline type accents, miniature corner pins, high-res 512×680 Canvas graphics for `visual`, `audio`, `written`, `corrupted`, and `REDACTED` states) + octagonal Forensic Reconstruction Command Table positioned cleanly on the main deck (`z = 7.9`, `scale = 0.84`) with 5 machined slot projector nodes and soft vertical-fade holographic GLSL beams. |
| `src/scene/postprocessing.ts` | Selective `EffectComposer` (`RenderPass`, high-threshold `UnrealBloomPass`, custom `CinematicGradeShader` with subtle film grain, cool vignette, and distortion-only chromatic aberration/scanline tear, `OutputPass`). Automatically enabled on real GPUs when quality ≠ `low`. |
| `src/components/ArchiveScene.tsx` | Orchestrates all scene rigs, phase-specific cinematic camera choreography (`menu`, `core-closeup`, `lobby`, `exploration`, `inspect`, `distortion`, `reconstruction`, `results`), raycasting (mouse & touch), dynamic lighting transitions, quality/reduced-motion tiers, software-WebGL pacing (`afterDraw`), full GPU resource disposal, and `window.__ML_DEBUG_VIEW__(preset)` inspection hook. |

## Swapping in External GLB/GLTF Assets (Optional)
If custom Blender/CC0 `.glb` assets are added later, place them under:
```
public/assets/models/{environment,machinery,characters,props,memory-core}/
public/assets/textures/{metal,concrete,glass,emissive}/
public/assets/hdr/
public/assets/audio/
```
and load them lazily with `GLTFLoader` inside the corresponding `src/scene/*.ts` factory while keeping the procedural rigs as automatic fallbacks and disposing loaded geometries/materials/textures on unmount.

## Performance & Quality Tiers
- **High**: Full shadows (`PCFSoftShadowMap`), DPR up to `2`, selective `EffectComposer` bloom + cinematic color grading + distortion glitch pass.
- **Balanced**: Optimized DPR, reduced shadow overhead, selective post-processing preserved.
- **Low / Software WebGL**: `pixelRatio = 1`, direct `renderer.render()` (no post-processing stall), full geometry and lighting preserved, `afterDraw()` fence pacing on software rasterizers.
- **Reduced Motion**: Cuts camera drift, particle velocity, and distortion shake/strobes to gentle levels.
