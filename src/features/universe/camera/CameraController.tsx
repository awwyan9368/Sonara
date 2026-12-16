'use client';

import React, { useEffect, useRef } from 'react';
import { useThree, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { CameraPose } from '@/types';
import type { CameraShot } from './cameraTargets';

interface CameraControllerProps {
  /** Where the camera should travel. A new object starts a new flight. */
  shot: CameraShot | null;
  home: CameraShot;
  resetTrigger?: number;
  /** Incremented to stop an in-flight camera move where it is. */
  cancelTrigger?: number;
  sensitivity?: number;
  reducedMotion?: boolean;
  maxDistance: number;
  /** Orbit target restored from the last visit (the position is set on the Canvas camera). */
  initialTarget?: [number, number, number];
  /** Called once the camera has come to rest after a move, debounced. */
  onPoseSettled?: (pose: CameraPose) => void;
}

/**
 * Orbit controls plus eased camera flights. A flight is an exponential approach on
 * both the camera position and the orbit target (fast start, gentle arrival), which
 * stays smooth if a new destination arrives mid-flight. Any user drag cancels it.
 */
export function CameraController({
  shot,
  home,
  resetTrigger,
  cancelTrigger,
  sensitivity = 1.0,
  reducedMotion = false,
  maxDistance,
  initialTarget,
  onPoseSettled,
}: CameraControllerProps) {
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  const controlsRef = useRef<OrbitControlsImpl>(null);

  const desiredPos = useRef(new THREE.Vector3(...home.position));
  const desiredTarget = useRef(new THREE.Vector3(...home.target));
  const flying = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onPoseSettledRef = useRef(onPoseSettled);
  onPoseSettledRef.current = onPoseSettled;

  useEffect(() => {
    if (initialTarget && controlsRef.current) {
      controlsRef.current.target.set(...initialTarget);
      controlsRef.current.update();
    }
    // Only on mount: later changes come from user interaction.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const flyTo = (s: CameraShot) => {
    desiredPos.current.set(...s.position);
    desiredTarget.current.set(...s.target);
    flying.current = true;
    invalidate();
  };

  useEffect(() => {
    if (shot) flyTo(shot);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shot]);

  useEffect(() => {
    if (resetTrigger) flyTo(home);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetTrigger]);

  useEffect(() => {
    if (cancelTrigger) flying.current = false;
  }, [cancelTrigger]);

  const scheduleSave = () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      const controls = controlsRef.current;
      if (!controls || !onPoseSettledRef.current) return;
      onPoseSettledRef.current({
        position: camera.position.toArray() as [number, number, number],
        target: controls.target.toArray() as [number, number, number],
      });
    }, 800);
  };

  useEffect(
    () => () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    },
    []
  );

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;
    if (flying.current) {
      // Frame-rate independent exponential approach; reduced motion jumps directly.
      const k = reducedMotion ? 1 : 1 - Math.exp(-delta * 3.2);
      camera.position.lerp(desiredPos.current, k);
      controls.target.lerp(desiredTarget.current, k);
      const done =
        camera.position.distanceTo(desiredPos.current) < 0.02 && controls.target.distanceTo(desiredTarget.current) < 0.02;
      if (done) {
        camera.position.copy(desiredPos.current);
        controls.target.copy(desiredTarget.current);
        flying.current = false;
        scheduleSave();
      }
    }
    controls.update();
  });

  return (
    <OrbitControls
      ref={controlsRef}
      enableDamping
      dampingFactor={0.08}
      rotateSpeed={0.55 * sensitivity}
      zoomSpeed={0.8 * sensitivity}
      panSpeed={0.7 * sensitivity}
      minDistance={1.4}
      maxDistance={maxDistance}
      makeDefault
      onStart={() => {
        flying.current = false;
      }}
      onEnd={scheduleSave}
    />
  );
}
