'use client';

import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { randomFor } from '@/lib/utilities/random';
import type { GalaxyFrame } from '../layout/universeLayout';
import { applyTilt } from '../layout/universeLayout';
import { POINT_VERTEX, STIPPLE_FRAGMENT, DUST_FRAGMENT } from '../shaders/glsl';

interface GalaxyProps {
  frame: GalaxyFrame;
  color: string;
  /** Multiplier on stipple count, from the quality setting and particle density. */
  density: number;
  /** 1 normally, lower when another galaxy is in focus. */
  emphasis: number;
  animate: boolean;
}

const WHITE = new THREE.Color('#f4f6ff');
const WARM = new THREE.Color('#ffe6c7');

function gaussian(rnd: () => number): number {
  // Box-Muller, one sample.
  const u = Math.max(1e-6, rnd());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd());
}

/**
 * One taste cluster rendered as a stippled spiral galaxy, after the dotted-spiral
 * reference: crisp white dots that crowd the core and thin along a few arms, a
 * faint cluster tint, and a little soft dust. Two draw calls per galaxy.
 */
export function Galaxy({ frame, color, density, emphasis, animate }: GalaxyProps) {
  const gl = useThree((s) => s.gl);
  const stippleMat = useRef<THREE.ShaderMaterial>(null);
  const dustMat = useRef<THREE.ShaderMaterial>(null);
  const tint = useMemo(() => new THREE.Color(color), [color]);

  const { stipple, dust } = useMemo(() => {
    const rnd = randomFor(`galaxy-points:${frame.clusterId}`);
    const R = frame.radius;
    const count = Math.round(Math.min(7000, 1100 + frame.memberCount * 320) * density);
    const dustCount = Math.round(Math.min(380, 70 + frame.memberCount * 18) * density);

    const build = (n: number, kind: 'stipple' | 'dust') => {
      const pos = new Float32Array(n * 3);
      const col = new Float32Array(n * 3);
      const size = new Float32Array(n);
      const seed = new Float32Array(n);
      const c = new THREE.Color();
      for (let i = 0; i < n; i++) {
        const inBulge = kind === 'stipple' && rnd() < 0.22;
        let x: number;
        let y: number;
        let z: number;
        if (inBulge) {
          const r = Math.abs(gaussian(rnd)) * R * 0.14;
          const a = rnd() * Math.PI * 2;
          x = Math.cos(a) * r;
          z = Math.sin(a) * r;
          y = gaussian(rnd) * R * 0.05;
        } else {
          // Logarithmic arms: radius biased outward, angle follows the arm with scatter
          // that widens with radius, so arms stay defined near the core and fray outside.
          const t = Math.pow(rnd(), kind === 'dust' ? 0.8 : 0.65);
          const r = R * (0.08 + t * 0.95);
          const arm = Math.floor(rnd() * frame.arms);
          const base = (arm / frame.arms) * Math.PI * 2 + t * frame.twist * Math.PI * 0.62;
          const spread = (0.12 + t * 0.5) * (kind === 'dust' ? 0.7 : 1);
          const a = base + gaussian(rnd) * spread;
          x = Math.cos(a) * r;
          z = Math.sin(a) * r;
          y = gaussian(rnd) * R * (0.015 + 0.025 * (1 - t));
        }
        const [ox, oy, oz] = applyTilt(x, y, z, frame.tilt);
        pos[i * 3] = frame.center[0] + ox;
        pos[i * 3 + 1] = frame.center[1] + oy;
        pos[i * 3 + 2] = frame.center[2] + oz;

        const rr = Math.hypot(x, z) / R;
        if (kind === 'stipple') {
          // White stipple, warm toward the core, a light cluster tint on the outer arms.
          c.copy(WHITE).lerp(WARM, Math.max(0, 1 - rr * 3.2) * 0.8).lerp(tint, Math.min(0.32, rr * 0.4) * rnd());
          const b = 0.35 + rnd() * 0.65;
          col[i * 3] = c.r * b;
          col[i * 3 + 1] = c.g * b;
          col[i * 3 + 2] = c.b * b;
          size[i] = 0.45 + Math.pow(rnd(), 3) * 1.4;
        } else {
          c.copy(tint).lerp(WHITE, 0.15);
          col[i * 3] = c.r;
          col[i * 3 + 1] = c.g;
          col[i * 3 + 2] = c.b;
          size[i] = 16 + rnd() * 22;
        }
        seed[i] = rnd();
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setAttribute('size', new THREE.BufferAttribute(size, 1));
      g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
      g.computeBoundingSphere();
      return g;
    };

    return { stipple: build(count, 'stipple'), dust: build(dustCount, 'dust') };
  }, [frame, density, tint]);

  useEffect(
    () => () => {
      stipple.dispose();
      dust.dispose();
    },
    [stipple, dust]
  );

  const pixelRatio = Math.min(gl.getPixelRatio(), 2);
  const stippleUniforms = useMemo(
    () => ({
      uPixelRatio: { value: pixelRatio },
      uTime: { value: 0 },
      uTwinkle: { value: 0.12 },
      uMaxSize: { value: 3.2 },
      uNearFade: { value: 0 },
      uOpacity: { value: 0.9 },
    }),
    [pixelRatio]
  );
  const dustUniforms = useMemo(
    () => ({
      uPixelRatio: { value: pixelRatio },
      uTime: { value: 0 },
      uTwinkle: { value: 0 },
      uMaxSize: { value: 220 },
      uNearFade: { value: frame.radius * 2.2 },
      uOpacity: { value: 0.024 },
    }),
    [pixelRatio, frame.radius]
  );

  useFrame((_, delta) => {
    const s = stippleMat.current;
    const d = dustMat.current;
    if (!s || !d) return;
    // Ease emphasis changes instead of popping.
    const k = Math.min(1, delta * 4);
    s.uniforms.uOpacity.value += (0.9 * emphasis - s.uniforms.uOpacity.value) * k;
    d.uniforms.uOpacity.value += (0.024 * emphasis - d.uniforms.uOpacity.value) * k;
    s.uniforms.uTwinkle.value = animate ? 0.12 : 0;
    if (animate) s.uniforms.uTime.value += delta;
  });

  return (
    <group>
      <points geometry={dust} renderOrder={-5}>
        <shaderMaterial
          ref={dustMat}
          vertexShader={POINT_VERTEX}
          fragmentShader={DUST_FRAGMENT}
          uniforms={dustUniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
      <points geometry={stipple} renderOrder={-4}>
        <shaderMaterial
          ref={stippleMat}
          vertexShader={POINT_VERTEX}
          fragmentShader={STIPPLE_FRAGMENT}
          uniforms={stippleUniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </group>
  );
}
