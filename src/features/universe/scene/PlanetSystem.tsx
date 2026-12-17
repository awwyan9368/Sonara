'use client';

import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Artist, Track } from '@/types';
import { hashString, randomFor } from '@/lib/utilities/random';
import { computePlanetOrbits, applyTilt } from '../layout/universeLayout';
import { SIMPLEX_3D } from '../shaders/glsl';

/** Palettes sampled from the reference plates in Sonara sources/ (dark → light). */
export const PLANET_PALETTES: { name: string; colors: [string, string, string, string]; atmosphere: string }[] = [
  { name: 'Neptune', colors: ['#0a1a44', '#2554ad', '#78aee9', '#e6f1ff'], atmosphere: '#7fb2ff' },
  { name: 'Violet storm', colors: ['#150c45', '#46339f', '#8f6cd9', '#dccbff'], atmosphere: '#8f7bff' },
  { name: 'Aurora teal', colors: ['#082733', '#1b8a96', '#5eeec6', '#d39fd6'], atmosphere: '#6ff0d6' },
  { name: 'Venus gold', colors: ['#4d3010', '#a06f28', '#dcb877', '#fbecd0'], atmosphere: '#ffd9a0' },
  { name: 'Uranus pastel', colors: ['#183634', '#58958a', '#b7d6bf', '#d6c3e7'], atmosphere: '#bfe7dc' },
  { name: 'Oceanic nebula', colors: ['#0b3352', '#2a8bbf', '#93d6ea', '#e0697c'], atmosphere: '#8fd4ff' },
  { name: 'Multispectral', colors: ['#18266f', '#4766cf', '#c69c5c', '#ead9a2'], atmosphere: '#9fb4ff' },
];

const PLANET_VERTEX = /* glsl */ `
varying vec3 vObj;
varying vec3 vNormalW;
varying vec3 vPosW;
void main() {
  vObj = position;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vPosW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const PLANET_FRAGMENT = /* glsl */ `
${SIMPLEX_3D}
uniform vec3 c0; uniform vec3 c1; uniform vec3 c2; uniform vec3 c3;
uniform vec3 uAtmos;
uniform vec3 uStar;
uniform float uSeed;
uniform float uBands;
uniform float uTime;
uniform float uHighlight;
varying vec3 vObj;
varying vec3 vNormalW;
varying vec3 vPosW;

vec3 palette(float t) {
  t = clamp(t, 0.0, 1.0);
  if (t < 0.33) return mix(c0, c1, t / 0.33);
  if (t < 0.66) return mix(c1, c2, (t - 0.33) / 0.33);
  return mix(c2, c3, (t - 0.66) / 0.34);
}

void main() {
  vec3 p = normalize(vObj);
  // Latitude bands bent by two layers of domain-warped noise, then fine streaks drawn
  // along the bands, after the marbled gas giants in the reference plates.
  vec3 q = p * vec3(1.2, 3.0, 1.2) + vec3(uSeed);
  float w1 = fbm(q + vec3(uTime * 0.004, 0.0, 0.0));
  float w2 = fbm(q * 1.6 + vec3(w1 * 1.7, w1 * 0.6, w1 * 1.7) + vec3(3.1, 1.7, 5.3));
  float lat = p.y + w2 * 0.24 + w1 * 0.1;
  float t = 0.5 + 0.5 * sin(lat * uBands * 4.2 + w2 * 2.6);
  float streak = 0.5 + 0.5 * fbm(vec3(p.x * 1.1, lat * 26.0, p.z * 1.1) + vec3(w2 * 1.8) + vec3(uSeed));
  vec3 albedo = palette(mix(t, streak, 0.5));
  // Occasional pale storm eddies.
  float eddy = smoothstep(0.62, 0.95, 0.5 + 0.5 * fbm(p * 3.2 + vec3(w2 * 1.5) + vec3(uSeed * 1.3)));
  albedo = mix(albedo, c3, eddy * 0.3);

  vec3 N = normalize(vNormalW);
  vec3 L = normalize(uStar - vPosW);
  vec3 V = normalize(cameraPosition - vPosW);
  float ndl = dot(N, L);
  float diffuse = smoothstep(-0.12, 0.75, ndl);
  float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  vec3 rim = uAtmos * fres * (0.15 + 0.85 * smoothstep(-0.3, 0.6, ndl));
  vec3 col = albedo * (0.035 + diffuse * 1.05) + rim * 0.75;
  col += uAtmos * uHighlight * fres * 0.6;
  gl_FragColor = vec4(col, 1.0);
}
`;

const RING_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uInner;
uniform float uOuter;
uniform float uSeed;
varying vec2 vUv2;
void main() {
  float r = length(vUv2);
  float t = (r - uInner) / (uOuter - uInner);
  if (t < 0.0 || t > 1.0) discard;
  float bands = 0.5 + 0.5 * sin(t * 70.0 + uSeed * 10.0) * sin(t * 17.0 + uSeed);
  float gap = smoothstep(0.42, 0.46, t) * (1.0 - smoothstep(0.5, 0.54, t));
  float edge = smoothstep(0.0, 0.12, t) * (1.0 - smoothstep(0.8, 1.0, t));
  gl_FragColor = vec4(uColor, (0.04 + bands * 0.12) * edge * (1.0 - gap * 0.85));
}
`;
const RING_VERTEX = /* glsl */ `
varying vec2 vUv2;
void main() {
  vUv2 = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export function paletteFor(trackId: string) {
  return PLANET_PALETTES[hashString(`palette:${trackId}`) % PLANET_PALETTES.length];
}

interface PlanetProps {
  track: Track;
  position: [number, number, number];
  size: number;
  starPosition: [number, number, number];
  selected: boolean;
  animate: boolean;
  onSelect: (track: Track) => void;
}

function Planet({ track, position, size, starPosition, selected, animate, onSelect }: PlanetProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const matRef = useRef<THREE.ShaderMaterial>(null);
  const palette = paletteFor(track.id);
  const rnd = useMemo(() => randomFor(`planet:${track.id}`), [track.id]);
  const shape = useMemo(
    () => ({ seed: rnd() * 40, bands: 2 + rnd() * 2.5, axial: (rnd() - 0.5) * 0.9, spin: 0.04 + rnd() * 0.08 }),
    [rnd]
  );

  const uniforms = useMemo(
    () => ({
      c0: { value: new THREE.Color(palette.colors[0]) },
      c1: { value: new THREE.Color(palette.colors[1]) },
      c2: { value: new THREE.Color(palette.colors[2]) },
      c3: { value: new THREE.Color(palette.colors[3]) },
      uAtmos: { value: new THREE.Color(palette.atmosphere) },
      uStar: { value: new THREE.Vector3(...starPosition) },
      uSeed: { value: shape.seed },
      uBands: { value: shape.bands },
      uTime: { value: 0 },
      uHighlight: { value: 0 },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [track.id]
  );

  useEffect(() => {
    uniforms.uStar.value.set(...starPosition);
  }, [uniforms, starPosition]);

  useFrame((_, delta) => {
    if (meshRef.current && animate) meshRef.current.rotation.y += delta * shape.spin;
    const m = matRef.current;
    if (!m) return;
    if (animate) m.uniforms.uTime.value += delta;
    m.uniforms.uHighlight.value += ((selected ? 1 : 0) - m.uniforms.uHighlight.value) * Math.min(1, delta * 5);
  });

  const ringUniforms = useMemo(
    () => ({
      uColor: { value: new THREE.Color(palette.colors[2]).lerp(new THREE.Color('#ffffff'), 0.3) },
      uInner: { value: size * 1.55 },
      uOuter: { value: size * 1.95 },
      uSeed: { value: shape.seed },
    }),
    [palette, size, shape.seed]
  );

  return (
    <group position={position} rotation={[0, 0, shape.axial]}>
      <mesh
        ref={meshRef}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(track);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = '';
        }}
      >
        <sphereGeometry args={[size, 64, 48]} />
        <shaderMaterial ref={matRef} vertexShader={PLANET_VERTEX} fragmentShader={PLANET_FRAGMENT} uniforms={uniforms} />
      </mesh>
      {track.hasRings && (
        <mesh rotation={[Math.PI / 2.3, 0, 0]}>
          <ringGeometry args={[size * 1.55, size * 1.95, 128, 1]} />
          <shaderMaterial
            vertexShader={RING_VERTEX}
            fragmentShader={RING_FRAGMENT}
            uniforms={ringUniforms}
            transparent
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}
    </group>
  );
}

function OrbitRing({ center, radius, tilt }: { center: [number, number, number]; radius: number; tilt: [number, number] }) {
  const line = useMemo(() => {
    const pts: number[] = [];
    const segments = 160;
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      pts.push(...applyTilt(Math.cos(a) * radius, 0, Math.sin(a) * radius, tilt));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const m = new THREE.LineBasicMaterial({ color: '#c9d2ff', transparent: true, opacity: 0.09, depthWrite: false });
    return new THREE.Line(g, m);
  }, [radius, tilt]);
  useEffect(
    () => () => {
      line.geometry.dispose();
      (line.material as THREE.Material).dispose();
    },
    [line]
  );
  return <primitive object={line} position={center} />;
}

interface PlanetSystemProps {
  artist: Artist;
  tracks: Track[];
  tilt: [number, number];
  selectedTrackId: string | null;
  animate: boolean;
  onSelectTrack: (track: Track) => void;
}

/** The selected artist's tracks as planets on their own orbits. Rendered only up close. */
export function PlanetSystem({ artist, tracks, tilt, selectedTrackId, animate, onSelectTrack }: PlanetSystemProps) {
  const orbits = useMemo(
    () => (artist.position ? computePlanetOrbits(artist.position, tracks, tilt) : []),
    [artist.position, tracks, tilt]
  );
  if (!artist.position) return null;
  const byId = new Map(tracks.map((t) => [t.id, t]));
  return (
    <group>
      {orbits.map((o) => (
        <OrbitRing key={`ring-${o.trackId}`} center={artist.position!} radius={o.radius} tilt={tilt} />
      ))}
      {orbits.map((o) => (
        <Planet
          key={o.trackId}
          track={byId.get(o.trackId)!}
          position={o.position}
          size={o.size}
          starPosition={artist.position!}
          selected={o.trackId === selectedTrackId}
          animate={animate}
          onSelect={onSelectTrack}
        />
      ))}
    </group>
  );
}
