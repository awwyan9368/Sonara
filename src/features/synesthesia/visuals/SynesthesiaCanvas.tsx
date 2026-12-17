'use client';

import React, { useRef } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame } from '@react-three/fiber';
import { EffectComposer, Bloom, ChromaticAberration, Vignette } from '@react-three/postprocessing';
import { BlendFunction, type ChromaticAberrationEffect } from 'postprocessing';
import { AudioEngine } from '../audio/audioEngine';
import { PrismWarp, type PrismSettings } from './PrismWarp';

type Quality = 'performance' | 'balanced' | 'high' | 'ultra';

const DENSITY: Record<Quality, number> = { performance: 0.35, balanced: 0.65, high: 1, ultra: 1.5 };
const DPR: Record<Quality, [number, number]> = { performance: [1, 1], balanced: [1, 1.5], high: [1, 2], ultra: [1, 2] };

interface SynesthesiaCanvasProps extends Omit<PrismSettings, 'density'> {
  quality: Quality;
  particleDensity: number;
  onCanvasReady?: (canvas: HTMLCanvasElement) => void;
}

/** Splits colour channels a little more on snares and drops, like light through a prism. */
function PrismAberration({ reducedMotion }: { reducedMotion: boolean }) {
  const ref = useRef<ChromaticAberrationEffect>(null);
  const level = useRef(0);
  useFrame((state, delta) => {
    const f = AudioEngine.getInstance().frame(state.clock.elapsedTime);
    const target = reducedMotion ? 0.3 : 0.25 + f.snare * 0.9 + f.drop * 1.5;
    level.current += (target - level.current) * (1 - Math.exp(-delta * (target > level.current ? 30 : 6)));
    const o = 0.0011 * level.current;
    ref.current?.offset.set(o, o * 0.6);
  });
  return <ChromaticAberration ref={ref} blendFunction={BlendFunction.NORMAL} offset={new THREE.Vector2(0.0004, 0.0003)} radialModulation modulationOffset={0.2} />;
}

export function SynesthesiaCanvas({ quality, particleDensity, onCanvasReady, ...settings }: SynesthesiaCanvasProps) {
  const effects = quality !== 'performance';
  return (
    <Canvas
      dpr={DPR[quality]}
      camera={{ position: [0, 0, 21], fov: 52, near: 0.1, far: 200 }}
      gl={{ antialias: false, alpha: false, powerPreference: 'high-performance' }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.1;
        gl.outputColorSpace = THREE.SRGBColorSpace;
        onCanvasReady?.(gl.domElement);
      }}
    >
      <color attach="background" args={['#030305']} />
      <PrismWarp {...settings} density={DENSITY[quality] * particleDensity} />
      {effects ? (
        <EffectComposer multisampling={0}>
          <Bloom mipmapBlur intensity={1.6} luminanceThreshold={0.26} luminanceSmoothing={0.3} radius={0.75} />
          <PrismAberration reducedMotion={settings.reducedMotion} />
          <Vignette eskil={false} offset={0.28} darkness={0.75} />
        </EffectComposer>
      ) : null}
    </Canvas>
  );
}
