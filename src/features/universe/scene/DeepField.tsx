'use client';

import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { seededRandom } from '@/lib/utilities/random';
import { POINT_VERTEX, STIPPLE_FRAGMENT } from '../shaders/glsl';

/** Blackbody-ish stellar colours, desaturated toward white so the field reads as starlight. */
const SPECTRAL = ['#c9d6ff', '#dbe4ff', '#f1f4ff', '#fff8ef', '#ffeedd', '#ffe2c4'].map((c) => new THREE.Color(c));

interface DeepFieldProps {
  /** Number of background stars before quality scaling. */
  count: number;
  /** Universe radius; the field sits well beyond it. */
  innerRadius: number;
  animate: boolean;
}

/**
 * The deep background: one draw call of fixed-seed stars on a far shell, mostly faint,
 * with a sparse population of brighter stars. Restrained twinkle, none in reduced motion.
 */
export function DeepField({ count, innerRadius, animate }: DeepFieldProps) {
  const gl = useThree((s) => s.gl);
  const matRef = useRef<THREE.ShaderMaterial>(null);

  const geometry = useMemo(() => {
    const rnd = seededRandom(0x5eed);
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const size = new Float32Array(count);
    const seed = new Float32Array(count);
    const inner = innerRadius * 2.4;
    for (let i = 0; i < count; i++) {
      // Uniform on a sphere, then pushed into a thick far shell.
      const u = rnd() * 2 - 1;
      const theta = rnd() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      const r = inner + rnd() * inner * 1.6;
      pos[i * 3] = s * Math.cos(theta) * r;
      pos[i * 3 + 1] = u * r;
      pos[i * 3 + 2] = s * Math.sin(theta) * r;
      const c = SPECTRAL[Math.floor(rnd() * SPECTRAL.length)];
      // Steep brightness distribution: most stars are faint.
      const b = 0.25 + Math.pow(rnd(), 3) * 0.75;
      col[i * 3] = c.r * b;
      col[i * 3 + 1] = c.g * b;
      col[i * 3 + 2] = c.b * b;
      size[i] = rnd() < 0.015 ? 2.4 + rnd() * 1.6 : 0.6 + Math.pow(rnd(), 2) * 1.4;
      seed[i] = rnd();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('size', new THREE.BufferAttribute(size, 1));
    g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    return g;
  }, [count, innerRadius]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  const uniforms = useMemo(
    () => ({
      uPixelRatio: { value: Math.min(gl.getPixelRatio(), 2) },
      uTime: { value: 0 },
      uTwinkle: { value: animate ? 0.35 : 0 },
      uMaxSize: { value: 4.0 },
      uNearFade: { value: 0 },
      uOpacity: { value: 1 },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  useFrame((_, delta) => {
    if (!matRef.current) return;
    matRef.current.uniforms.uTwinkle.value = animate ? 0.35 : 0;
    if (animate) matRef.current.uniforms.uTime.value += delta;
  });

  return (
    <points geometry={geometry} frustumCulled={false} renderOrder={-10}>
      <shaderMaterial
        ref={matRef}
        vertexShader={POINT_VERTEX}
        fragmentShader={STIPPLE_FRAGMENT}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}
