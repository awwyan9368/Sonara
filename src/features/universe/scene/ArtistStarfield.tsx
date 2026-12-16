'use client';

import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Billboard } from '@react-three/drei';
import * as THREE from 'three';
import type { Artist } from '@/types';
import { randomFor } from '@/lib/utilities/random';

const STAR_VERTEX = /* glsl */ `
attribute float size;
attribute float spike;
attribute float state;
attribute float seed;
attribute vec3 color;
uniform float uPixelRatio;
uniform float uTime;
uniform float uTwinkle;
uniform float uFocus;
varying vec3 vColor;
varying float vSpike;
varying float vAlpha;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  // state: 0 normal, 1 related to the selection, 2 selected, 3 hovered
  float boost = state > 2.5 ? 1.35 : (state > 1.5 ? 1.5 : (state > 0.5 ? 1.15 : 1.0));
  float twinkle = 1.0 - uTwinkle * 0.18 * (0.5 + 0.5 * sin(uTime * (0.8 + seed * 1.4) + seed * 23.0));
  float px = size * boost * uPixelRatio * (260.0 / -mv.z);
  gl_PointSize = clamp(px, 2.5 * uPixelRatio, 64.0 * uPixelRatio);
  // When something is selected, unrelated stars recede.
  float dim = (uFocus > 0.5 && state < 0.5) ? 0.4 : 1.0;
  vAlpha = twinkle * dim;
  vColor = color;
  vSpike = spike * (state > 1.5 ? 1.0 : 0.7);
  gl_Position = projectionMatrix * mv;
}
`;

const STAR_FRAGMENT = /* glsl */ `
uniform float uIntensity;
varying vec3 vColor;
varying float vSpike;
varying float vAlpha;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  float core = exp(-d * d * 60.0);
  float glow = exp(-d * 6.5) * 0.28;
  // Thin diffraction cross, like an engraved star.
  float sx = exp(-abs(c.y) * 140.0) * pow(max(0.0, 1.0 - abs(c.x) * 2.0), 2.0);
  float sy = exp(-abs(c.x) * 140.0) * pow(max(0.0, 1.0 - abs(c.y) * 2.0), 2.0);
  float spikes = (sx + sy) * vSpike * 0.55;
  float a = core + glow + spikes;
  if (a < 0.004) discard;
  vec3 col = mix(vColor, vec3(1.0), core * 0.85);
  gl_FragColor = vec4(col * uIntensity, a * vAlpha);
}
`;

interface ArtistStarfieldProps {
  artists: Artist[];
  clusterColor: Map<string, string>;
  selectedId: string | null;
  hoveredId: string | null;
  relatedIds: Set<string>;
  animate: boolean;
  onHover: (artist: Artist | null) => void;
  onSelect: (artist: Artist) => void;
}

/**
 * Every artist as one star in a single draw call. Size follows library prominence
 * (log-scaled so a few huge stars do not swallow the rest); colour is starlight
 * tinted by the artist's cluster.
 */
export function ArtistStarfield({
  artists,
  clusterColor,
  selectedId,
  hoveredId,
  relatedIds,
  animate,
  onHover,
  onSelect,
}: ArtistStarfieldProps) {
  const gl = useThree((s) => s.gl);
  const raycaster = useThree((s) => s.raycaster);
  const matRef = useRef<THREE.ShaderMaterial>(null);
  const placed = useMemo(() => artists.filter((a) => a.position), [artists]);

  const geometry = useMemo(() => {
    const n = placed.length;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const size = new Float32Array(n);
    const spike = new Float32Array(n);
    const state = new Float32Array(n);
    const seed = new Float32Array(n);
    const white = new THREE.Color('#ffffff');
    const c = new THREE.Color();
    placed.forEach((a, i) => {
      pos.set(a.position!, i * 3);
      c.set(clusterColor.get(a.clusterId ?? '') ?? '#cfd8ff').lerp(white, 0.35);
      col.set([c.r, c.g, c.b], i * 3);
      const p = Math.max(1, Math.min(100, a.prominence || 1));
      size[i] = 1.6 + Math.log10(p) * 1.5;
      spike[i] = p >= 60 ? 1 : p >= 35 ? 0.45 : 0;
      seed[i] = randomFor(a.id)();
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('size', new THREE.BufferAttribute(size, 1));
    g.setAttribute('spike', new THREE.BufferAttribute(spike, 1));
    g.setAttribute('state', new THREE.BufferAttribute(state, 1));
    g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    g.computeBoundingSphere();
    return g;
  }, [placed, clusterColor]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  // Write interaction state into the attribute instead of re-rendering React.
  useEffect(() => {
    const attr = geometry.getAttribute('state') as THREE.BufferAttribute;
    placed.forEach((a, i) => {
      attr.setX(
        i,
        a.id === hoveredId && a.id !== selectedId ? 3 : a.id === selectedId ? 2 : relatedIds.has(a.id) ? 1 : 0
      );
    });
    attr.needsUpdate = true;
  }, [geometry, placed, selectedId, hoveredId, relatedIds]);

  const uniforms = useMemo(
    () => ({
      uPixelRatio: { value: Math.min(gl.getPixelRatio(), 2) },
      uTime: { value: 0 },
      uTwinkle: { value: 1 },
      uFocus: { value: 0 },
      uIntensity: { value: 1.15 },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  useEffect(() => {
    // Picking tolerance in world units; stars are small, so be generous.
    raycaster.params.Points = { threshold: 1.1 };
  }, [raycaster]);

  useFrame((_, delta) => {
    const m = matRef.current;
    if (!m) return;
    m.uniforms.uFocus.value = selectedId ? 1 : 0;
    m.uniforms.uTwinkle.value = animate ? 1 : 0;
    if (animate) m.uniforms.uTime.value += delta;
  });

  const artistAt = (e: ThreeEvent<PointerEvent | MouseEvent>) =>
    e.index !== undefined ? placed[e.index] ?? null : null;

  const selected = placed.find((a) => a.id === selectedId);

  return (
    <group>
      <points
        geometry={geometry}
        renderOrder={2}
        onPointerMove={(e) => {
          e.stopPropagation();
          const a = artistAt(e);
          if (a && a.id !== hoveredId) onHover(a);
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          onHover(null);
          document.body.style.cursor = '';
        }}
        onClick={(e) => {
          e.stopPropagation();
          const a = artistAt(e);
          if (a) onSelect(a);
        }}
      >
        <shaderMaterial
          ref={matRef}
          vertexShader={STAR_VERTEX}
          fragmentShader={STAR_FRAGMENT}
          uniforms={uniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>

      {selected?.position && (
        <Billboard position={selected.position}>
          {/* A thin reticle marks the selection without adding glow. */}
          <mesh renderOrder={3}>
            <ringGeometry args={[0.62, 0.645, 96]} />
            <meshBasicMaterial color="#e8ecff" transparent opacity={0.4} depthWrite={false} />
          </mesh>
        </Billboard>
      )}
    </group>
  );
}
