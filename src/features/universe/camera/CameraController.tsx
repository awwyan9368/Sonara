'use client';

import React, { useEffect, useRef } from 'react';
import { useThree, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { CameraPose } from '@/types';

const HOME_POSITION = new THREE.Vector3(0, 85, 145);
const HOME_TARGET = new THREE.Vector3(0, 0, 0);

interface CameraControllerProps {
  targetPosition: [number, number, number] | null;
  targetLookAt: [number, number, number] | null;
  resetTrigger?: number;
  sensitivity?: number;
  reducedMotion?: boolean;
  /** Orbit target restored from the last visit (the position is set on the Canvas camera). */
  initialTarget?: [number, number, number];
  /** Called once the camera has come to rest after a move, debounced. */
  onPoseSettled?: (pose: CameraPose) => void;
}

export function CameraController({
  targetPosition,
  targetLookAt,
  resetTrigger,
  sensitivity = 1.0,
  reducedMotion = false,
  initialTarget,
  onPoseSettled,
}: CameraControllerProps) {
  const { camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);

  const desiredPos = useRef(HOME_POSITION.clone());
  const desiredLookAt = useRef(HOME_TARGET.clone());
  const isTransitioning = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onPoseSettledRef = useRef(onPoseSettled);
  onPoseSettledRef.current = onPoseSettled;

  // Restore the saved orbit target once controls exist.
  useEffect(() => {
    if (initialTarget && controlsRef.current) {
      controlsRef.current.target.set(...initialTarget);
      controlsRef.current.update();
    }
    // Only on mount: later changes come from user interaction.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (targetPosition) {
      desiredPos.current.set(...targetPosition);
      if (targetLookAt) desiredLookAt.current.set(...targetLookAt);
      isTransitioning.current = true;
    }
  }, [targetPosition, targetLookAt]);

  useEffect(() => {
    if (resetTrigger !== undefined && resetTrigger > 0) {
      desiredPos.current.copy(HOME_POSITION);
      desiredLookAt.current.copy(HOME_TARGET);
      isTransitioning.current = true;
    }
  }, [resetTrigger]);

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

    if (isTransitioning.current) {
      const t = reducedMotion ? 1.0 : Math.min(1.0, delta * 4.5);
      camera.position.lerp(desiredPos.current, t);
      controls.target.lerp(desiredLookAt.current, t);
      camera.lookAt(controls.target);

      if (
        camera.position.distanceTo(desiredPos.current) < 0.05 &&
        controls.target.distanceTo(desiredLookAt.current) < 0.05
      ) {
        camera.position.copy(desiredPos.current);
        controls.target.copy(desiredLookAt.current);
        controls.update();
        isTransitioning.current = false;
        scheduleSave();
      }
    } else {
      controls.update();
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      enableDamping
      dampingFactor={0.08}
      rotateSpeed={0.6 * sensitivity}
      zoomSpeed={0.8 * sensitivity}
      panSpeed={0.7 * sensitivity}
      minDistance={1.2}
      maxDistance={350}
      makeDefault
      onStart={() => {
        // A user drag cancels any in-flight camera travel.
        isTransitioning.current = false;
      }}
      onEnd={scheduleSave}
    />
  );
}
