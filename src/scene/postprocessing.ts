import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const CinematicGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uDistortion: { value: 0 },
    uGrain: { value: 0.025 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uDistortion;
    uniform float uGrain;
    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec2 uv = vUv;
      vec2 center = uv - 0.5;
      float dist = length(center);

      // Subtle chromatic aberration only during distortion surge
      float ca = uDistortion * 0.0085 * dist;
      float r = texture2D(tDiffuse, uv + center * ca).r;
      float g = texture2D(tDiffuse, uv).g;
      float b = texture2D(tDiffuse, uv - center * ca).b;
      vec3 col = vec3(r, g, b);

      // Subtle horizontal scan glitch slice during distortion
      if (uDistortion > 0.15) {
        float row = floor(uv.y * 42.0);
        float shift = (rand(vec2(row, floor(uTime * 18.0))) - 0.5) * 0.018 * uDistortion;
        float trigger = step(0.92, rand(vec2(floor(uTime * 12.0), row)));
        col = mix(col, texture2D(tDiffuse, vec2(uv.x + shift, uv.y)).rgb, trigger);
      }

      // Film grain & restrained cool vignette
      float grain = (rand(uv * 320.0 + uTime) - 0.5) * uGrain;
      col += grain;

      float vig = smoothstep(0.96, 0.34, dist);
      col *= mix(0.68, 1.0, vig);

      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }
  `,
};

export interface PostPipeline {
  composer: EffectComposer;
  bloomPass: UnrealBloomPass;
  gradePass: ShaderPass;
  setSize: (w: number, h: number) => void;
  update: (time: number, distortion: number, reducedMotion: boolean) => void;
  dispose: () => void;
}

export function createPostPipeline(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number
): PostPipeline {
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(Math.max(1, width / 2), Math.max(1, height / 2)),
    0.34, // restrained cinematic bloom strength
    0.38, // tight radius
    0.9 // high threshold so dark walls never wash out
  );
  composer.addPass(bloomPass);

  const gradePass = new ShaderPass(CinematicGradeShader);
  composer.addPass(gradePass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  return {
    composer,
    bloomPass,
    gradePass,
    setSize: (w, h) => {
      composer.setSize(w, h);
      bloomPass.resolution.set(Math.max(1, w / 2), Math.max(1, h / 2));
    },
    update: (time, distortion, reducedMotion) => {
      gradePass.uniforms.uTime.value = reducedMotion ? 0 : time;
      gradePass.uniforms.uDistortion.value = reducedMotion ? distortion * 0.2 : distortion;
      bloomPass.strength = 0.34 + distortion * 0.16;
    },
    dispose: () => {
      composer.dispose();
    },
  };
}
