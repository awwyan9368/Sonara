'use client';

import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { seededRandom } from '@/lib/utilities/random';
import { AudioEngine } from '../audio/audioEngine';
import { BAND_NAMES, type MusicFrame } from '../audio/musicAnalyzer';

/**
 * Prism Warp. Thousands of light streaks flow outward along an hourglass sheet
 * (a twisted hyperboloid), white-hot at the core with prismatic fringes, after the
 * reference plate. Every streak belongs to one of 7 frequency bands, so each part
 * of the mix drives its own layer:
 *
 *   sub-bass/bass → inner, thick, warm streaks; kick widens the waist and pushes the camera
 *   mids          → the body of the sheet; snare flashes the heads and splits colour
 *   highs         → outer, fine, cool streaks; hats make the dust sparkle
 *   loudness      → brightness and streak length          brightness (timbre) → warm ↔ cold light
 *   pitch class   → prism tint                            tempo → flow speed
 *   build-up      → the warp narrows and speeds up        drop → the sheet bursts open
 */

export type PrismPalette = 'prism' | 'ember' | 'glacier';

export const PALETTES: Record<PrismPalette, { label: string; warm: string; cool: string; prism: number }> = {
  prism: { label: 'Prism', warm: '#ffd9a8', cool: '#eaf4ff', prism: 1 },
  ember: { label: 'Ember', warm: '#ff9a52', cool: '#ffe2b8', prism: 0.45 },
  glacier: { label: 'Glacier', warm: '#cfe3ff', cool: '#9fe8ff', prism: 0.7 },
};

const STREAK_VERTEX = /* glsl */ `
attribute float aTheta;
attribute float aPhase;
attribute float aSpeed;
attribute float aLane;
attribute float aHue;
attribute float aLen;
attribute float aWidth;
attribute float aBand;
attribute float aDir;

uniform float uFlow;
uniform float uTime;
uniform float uWaist;
uniform float uFlare;
uniform float uTwist;
uniform float uHeight;
uniform float uBands[7];
uniform float uLoud;
uniform float uDrop;
uniform float uSnare;
uniform float uIntensity;

varying vec2 vUv;
varying float vHue;
varying float vEnergy;
varying float vAlpha;
varying float vBand;

float radiusAt(float y) {
  return uWaist * sqrt(1.0 + (y / uFlare) * (y / uFlare));
}

void main() {
  int bi = int(aBand + 0.5);
  float energy = uBands[bi];
  // Flow outward from the waist; each streak loops along its own lane.
  float s = fract(aPhase + uFlow * aSpeed);
  float y = aDir * s * uHeight;
  float lane = mix(0.82, 1.35, aLane);
  float r = radiusAt(y) * lane;
  float theta = aTheta + uTwist * y + uTime * 0.04;
  vec3 pos = vec3(r * cos(theta), y, r * sin(theta));

  // Tangent along the sheet (derivative with respect to y).
  float drdy = uWaist * lane * (y / (uFlare * uFlare)) / sqrt(1.0 + (y / uFlare) * (y / uFlare));
  vec3 tangent = normalize(vec3(drdy * cos(theta) - r * sin(theta) * uTwist, 1.0, drdy * sin(theta) + r * cos(theta) * uTwist)) * aDir;
  vec3 viewDir = normalize(cameraPosition - pos);
  vec3 side = normalize(cross(tangent, viewDir));

  // Length and width react to the streak's own band, loudness and drops.
  float len = aLen * (0.5 + 2.4 * energy + 1.2 * uLoud + 2.0 * uDrop) * (0.6 + s * 1.2) * uIntensity;
  float width = aWidth * (0.03 + 0.07 * energy + 0.03 * uSnare);

  vec3 p = pos + tangent * (position.x * len) + side * (position.y * width);
  vUv = vec2(position.x + 0.5, position.y * 2.0);
  vHue = aHue;
  vEnergy = energy;
  vBand = aBand;
  // Fade in at the waist, out at the ends; streaks behind the sheet are a little dimmer.
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float depthDim = mix(0.55, 1.0, smoothstep(-6.0, 6.0, dot(pos, normalize(cameraPosition))));
  vAlpha = smoothstep(0.0, 0.08, s) * (1.0 - smoothstep(0.7, 1.0, s)) * depthDim;
  gl_Position = projectionMatrix * mv;
}
`;

const STREAK_FRAGMENT = /* glsl */ `
uniform vec3 uWarm;
uniform vec3 uCool;
uniform float uBright;
uniform float uHueShift;
uniform float uPitch;
uniform float uPrism;
uniform float uSnare;
uniform float uIdle;

varying vec2 vUv;
varying float vHue;
varying float vEnergy;
varying float vAlpha;
varying float vBand;

vec3 spectrum(float h) {
  // The reference's prism: amber, warm white, teal, violet, cycling (no greens).
  vec3 c0 = vec3(1.0, 0.44, 0.1);
  vec3 c1 = vec3(1.0, 0.9, 0.78);
  vec3 c2 = vec3(0.3, 0.82, 0.95);
  vec3 c3 = vec3(0.62, 0.42, 1.0);
  float x = fract(h) * 4.0;
  if (x < 1.0) return mix(c0, c1, x);
  if (x < 2.0) return mix(c1, c2, x - 1.0);
  if (x < 3.0) return mix(c2, c3, x - 2.0);
  return mix(c3, c0, x - 3.0);
}

void main() {
  float across = abs(vUv.y);
  if (across > 1.0) discard;
  // Bright thin core, softer halo; tail fades, head is brightest.
  float core = exp(-across * across * 18.0);
  float halo = exp(-across * across * 2.2) * 0.45;
  float along = pow(vUv.x, 1.6) * (1.0 - smoothstep(0.92, 1.0, vUv.x));
  float a = (core + halo) * along * vAlpha;
  if (a < 0.002) discard;

  // Temperature: dark timbre warm, bright timbre cold; bass bands lean warm, highs cold.
  float temp = clamp(uBright * 0.8 + vBand / 6.0 * 0.5 - 0.15, 0.0, 1.0);
  vec3 base = mix(uWarm, uCool, temp);
  // Prism: hue spreads across the streak width; the dominant pitch tints it when the music is tonal.
  // Each of the 12 notes nudges the prism by up to ±1/8 of a turn, so pitch is felt
  // without losing the reference's amber character.
  float pitchShift = (fract(uHueShift + 0.5) - 0.5) * 0.25 * uPitch;
  float hue = fract(vHue + vUv.y * (0.09 + uSnare * 0.08) + pitchShift);
  vec3 fringe = spectrum(hue);
  // Each streak carries its own prism colour, tinted by the palette's temperature,
  // with a white-hot centre line, like light through glass.
  vec3 tint = mix(base, fringe * 1.25, 0.55 + 0.4 * uPrism);
  vec3 col = mix(tint, fringe * 1.35, (1.0 - core) * 0.5 * uPrism);
  col = mix(col, vec3(1.0, 0.95, 0.88), core * 0.42);
  float gain = (0.32 + vEnergy * 1.25) * mix(1.0, 0.7, uIdle);
  gl_FragColor = vec4(col * gain, a);
}
`;

const DUST_VERTEX = /* glsl */ `
attribute float aSeed;
uniform float uTime;
uniform float uHat;
uniform float uPixelRatio;
varying float vTw;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float tw = 0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * (2.0 + aSeed * 5.0) + aSeed * 40.0));
  vTw = tw * (0.4 + uHat * 1.6 * step(0.55, aSeed));
  gl_PointSize = (1.0 + aSeed * 1.8) * uPixelRatio * (24.0 / -mv.z);
  gl_Position = projectionMatrix * mv;
}
`;
const DUST_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
varying float vTw;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = (1.0 - smoothstep(0.3, 1.0, d)) * vTw;
  if (a < 0.01) discard;
  gl_FragColor = vec4(uColor, a);
}
`;

const GLOW_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uStrength;
varying vec2 vUv;
void main() {
  vec2 c = vUv - 0.5;
  // Tall soft column, brightest at the waist.
  float g = exp(-(c.x * c.x) * 40.0) * exp(-(c.y * c.y) * 5.0);
  gl_FragColor = vec4(uColor * g * uStrength, g * uStrength);
}
`;
const GLOW_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

export interface PrismSettings {
  palette: PrismPalette;
  /** Streak count multiplier from quality × particle density. */
  density: number;
  /** Motion intensity, 0.4 to 1.6. */
  intensity: number;
  reducedMotion: boolean;
}

/** Smoothed copies of the analyser output, with per-feature attack and release. */
interface Smooth {
  bands: number[];
  loud: number;
  bright: number;
  kick: number;
  snare: number;
  hat: number;
  build: number;
  drop: number;
  pitch: number;
  hue: number;
  tempo: number;
}

const follow = (cur: number, target: number, dt: number, attack: number, release: number) =>
  cur + (target - cur) * (1 - Math.exp(-dt * (target > cur ? attack : release)));

export function PrismWarp({ palette, density, intensity, reducedMotion }: PrismSettings) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const gl = useThree((s) => s.gl);
  const streakMat = useRef<THREE.ShaderMaterial>(null);
  const dustMat = useRef<THREE.ShaderMaterial>(null);
  const glowMat = useRef<THREE.ShaderMaterial>(null);
  const flow = useRef(0);
  const smooth = useRef<Smooth>({
    bands: new Array(7).fill(0),
    loud: 0,
    bright: 0.5,
    kick: 0,
    snare: 0,
    hat: 0,
    build: 0,
    drop: 0,
    pitch: 0,
    hue: 0,
    tempo: 110,
  });

  const count = Math.round(3200 * density);
  const geometry = useMemo(() => {
    const rnd = seededRandom(0xa11ce);
    const g = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    g.index = quad.index;
    g.setAttribute('position', quad.getAttribute('position'));
    const attr = (size: number) => new Float32Array(count * size);
    const theta = attr(1);
    const phase = attr(1);
    const speed = attr(1);
    const lane = attr(1);
    const hue = attr(1);
    const len = attr(1);
    const width = attr(1);
    const band = attr(1);
    const dir = attr(1);
    for (let i = 0; i < count; i++) {
      // Band weighting: more mid streaks, fewer sub-bass ones.
      const b = Math.min(6, Math.floor(Math.pow(rnd(), 0.9) * 7));
      band[i] = b;
      // Low bands ride the inner lanes, high bands the outer ones.
      lane[i] = Math.min(1, Math.max(0, b / 6 + (rnd() - 0.5) * 0.45));
      theta[i] = rnd() * Math.PI * 2;
      phase[i] = rnd();
      speed[i] = 0.7 + rnd() * 0.6 + (b / 6) * 0.25;
      // Most streaks sit in the amber-to-white part of the prism, like the reference.
      hue[i] = rnd() < 0.6 ? rnd() * 0.28 : rnd();
      len[i] = 0.6 + Math.pow(rnd(), 2) * 1.8;
      const hero = rnd() < 0.05;
      width[i] = (b <= 1 ? 1.4 : b >= 5 ? 0.6 : 1) * (0.6 + rnd() * 0.8) * (hero ? 3.2 : 1);
      if (hero) len[i] *= 1.5;
      dir[i] = rnd() < 0.5 ? -1 : 1;
    }
    const set = (name: string, a: Float32Array) => g.setAttribute(name, new THREE.InstancedBufferAttribute(a, 1));
    set('aTheta', theta);
    set('aPhase', phase);
    set('aSpeed', speed);
    set('aLane', lane);
    set('aHue', hue);
    set('aLen', len);
    set('aWidth', width);
    set('aBand', band);
    set('aDir', dir);
    g.instanceCount = count;
    quad.dispose();
    return g;
  }, [count]);

  const dust = useMemo(() => {
    const rnd = seededRandom(0xd057);
    const n = Math.round(2600 * density);
    const pos = new Float32Array(n * 3);
    const seed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const y = (rnd() * 2 - 1) * 15;
      const r = 3 * Math.sqrt(1 + (y / 4.5) ** 2) * (0.7 + rnd() * 0.9);
      const a = rnd() * Math.PI * 2;
      pos.set([r * Math.cos(a), y, r * Math.sin(a)], i * 3);
      seed[i] = rnd();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    return g;
  }, [density]);

  useEffect(
    () => () => {
      geometry.dispose();
      dust.dispose();
    },
    [geometry, dust]
  );

  const pal = PALETTES[palette];
  const streakUniforms = useMemo(
    () => ({
      uFlow: { value: 0 },
      uTime: { value: 0 },
      uWaist: { value: 2.6 },
      uFlare: { value: 4.5 },
      uTwist: { value: 0.05 },
      uHeight: { value: 15 },
      uBands: { value: new Array(7).fill(0) },
      uLoud: { value: 0 },
      uDrop: { value: 0 },
      uSnare: { value: 0 },
      uIntensity: { value: 1 },
      uWarm: { value: new THREE.Color(pal.warm) },
      uCool: { value: new THREE.Color(pal.cool) },
      uBright: { value: 0.5 },
      uHueShift: { value: 0 },
      uPitch: { value: 0 },
      uPrism: { value: pal.prism },
      uIdle: { value: 1 },
    }),
    // Palette changes are applied in the frame loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  const dustUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uHat: { value: 0 },
      uPixelRatio: { value: Math.min(gl.getPixelRatio(), 2) },
      uColor: { value: new THREE.Color('#fff3e6') },
    }),
    [gl]
  );
  const glowUniforms = useMemo(() => ({ uColor: { value: new THREE.Color(pal.warm) }, uStrength: { value: 0.2 } }), [pal.warm]);

  useFrame((state, delta) => {
    const dt = Math.min(0.05, delta);
    const f: MusicFrame = AudioEngine.getInstance().frame(state.clock.elapsedTime);
    const m = smooth.current;
    const calm = reducedMotion ? 0.35 : 1;

    // Per-feature envelopes: bass slower, highs quick; hits snap in and ease out.
    BAND_NAMES.forEach((name, i) => {
      m.bands[i] = follow(m.bands[i], f.bands[name], dt, i <= 1 ? 18 : 26, i <= 1 ? 5 : 8);
    });
    m.loud = follow(m.loud, f.loudness, dt, 10, 2.5);
    m.bright = follow(m.bright, f.silent ? 0.45 : f.brightness, dt, 3, 1.5);
    m.kick = follow(m.kick, f.kick, dt, 40, 7);
    m.snare = follow(m.snare, f.snare, dt, 40, 9);
    m.hat = follow(m.hat, f.hat, dt, 50, 12);
    m.build = follow(m.build, f.build, dt, 1.5, 0.8);
    m.drop = follow(m.drop, f.drop, dt, 30, 0.9);
    m.pitch = follow(m.pitch, f.pitchStrength, dt, 3, 1.5);
    if (f.pitchClass !== null) {
      // Ease hue around the circle the short way.
      const target = f.pitchClass / 12;
      let d = target - m.hue;
      d -= Math.round(d);
      m.hue = (m.hue + d * (1 - Math.exp(-dt * 2)) + 1) % 1;
    }
    if (f.tempoBpm) m.tempo = follow(m.tempo, f.tempoBpm, dt, 0.8, 0.8);

    const idle = f.silent ? 1 : 0;
    // Flow speed: idle drift, else tempo-locked, faster in a build, surging on a drop.
    const speed = idle ? 0.025 : (m.tempo / 120) * (0.07 + m.loud * 0.06) * (1 + m.build * 0.9 + m.drop * 1.2);
    flow.current += dt * speed * calm;

    const s = streakMat.current;
    if (s) {
      const u = s.uniforms;
      u.uFlow.value = flow.current;
      u.uTime.value += dt * calm;
      // Kick widens the waist; a build pinches it; a drop throws it open.
      u.uWaist.value = 2.4 + m.kick * 0.9 * calm + m.bands[0] * 0.5 - m.build * 0.8 + m.drop * 1.6;
      u.uFlare.value = 4.6 - m.build * 1.2 + m.drop * 1.4;
      u.uTwist.value = 0.04 + m.bands[3] * 0.05 + m.build * 0.05;
      for (let i = 0; i < 7; i++) u.uBands.value[i] = idle ? 0.18 : m.bands[i];
      u.uLoud.value = m.loud;
      u.uDrop.value = m.drop * calm;
      u.uSnare.value = m.snare * calm;
      u.uIntensity.value = intensity;
      u.uBright.value = m.bright;
      u.uHueShift.value = m.hue;
      u.uPitch.value = m.pitch;
      u.uIdle.value = follow(u.uIdle.value, idle, dt, 2, 2);
      u.uWarm.value.set(pal.warm);
      u.uCool.value.set(pal.cool);
      u.uPrism.value = pal.prism;
    }
    const d = dustMat.current;
    if (d) {
      d.uniforms.uTime.value += dt * calm;
      d.uniforms.uHat.value = m.hat * calm;
    }
    const g = glowMat.current;
    if (g) g.uniforms.uStrength.value = 0.05 + m.loud * 0.28 + m.kick * 0.2 * calm + m.drop * 0.45 * calm;

    // Camera: slow sway; kick nudges it in, a drop widens the lens.
    const t = state.clock.elapsedTime * calm;
    camera.position.set(Math.sin(t * 0.07) * 2.2, Math.sin(t * 0.05) * 0.8, 21 - m.kick * 0.9 * calm - m.build * 1.5);
    camera.fov = 52 + m.drop * 10 * calm;
    camera.updateProjectionMatrix();
    camera.lookAt(0, 0, 0);
  });

  return (
    <group rotation={[0, 0, -0.12]}>
      <mesh position={[0, 0, -2]} renderOrder={0}>
        <planeGeometry args={[12, 30]} />
        <shaderMaterial
          ref={glowMat}
          vertexShader={GLOW_VERTEX}
          fragmentShader={GLOW_FRAGMENT}
          uniforms={glowUniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
      <points geometry={dust} renderOrder={1}>
        <shaderMaterial
          ref={dustMat}
          vertexShader={DUST_VERTEX}
          fragmentShader={DUST_FRAGMENT}
          uniforms={dustUniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
      <mesh geometry={geometry} frustumCulled={false} renderOrder={2}>
        <shaderMaterial
          ref={streakMat}
          vertexShader={STREAK_VERTEX}
          fragmentShader={STREAK_FRAGMENT}
          uniforms={streakUniforms}
          transparent
          depthWrite={false}
          side={THREE.DoubleSide}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
    </group>
  );
}
