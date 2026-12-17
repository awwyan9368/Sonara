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
  /** Each new request zooms toward (factor < 1) or away from (factor > 1) the orbit target. */
  zoomRequest?: { id: number; factor: number } | null;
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
  zoomRequest,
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

  /** The pose a new zoom step should start from: the flight's destination if one is under way. */
  const basePose = (controls: OrbitControlsImpl) =>
    flying.current
      ? { pos: desiredPos.current.clone(), target: desiredTarget.current.clone() }
      : { pos: camera.position.clone(), target: controls.target.clone() };

  /**
   * Zoom by `factor` (<1 in, >1 out), keeping `anchor` fixed on screen if given
   * (the point under the pointer), otherwise along the view line. Eased through
   * the flight system, clamped to the controls' distance limits.
   */
  const zoomBy = (factor: number, anchor?: THREE.Vector3) => {
    const controls = controlsRef.current;
    if (!controls) return;
    const { pos, target } = basePose(controls);
    const distance = pos.distanceTo(target);
    const next = THREE.MathUtils.clamp(distance * factor, controls.minDistance, controls.maxDistance);
    const f = next / distance;
    if (Math.abs(f - 1) < 1e-4) return;
    const pivot = anchor ?? target;
    desiredPos.current.copy(pivot).add(pos.sub(pivot).multiplyScalar(f));
    desiredTarget.current.copy(pivot).add(target.sub(pivot).multiplyScalar(f));
    flying.current = true;
    invalidate();
    scheduleSave();
  };
  const zoomByRef = useRef(zoomBy);
  zoomByRef.current = zoomBy;

  useEffect(() => {
    if (zoomRequest) zoomBy(zoomRequest.factor);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoomRequest]);

  // Mouse wheel and trackpad zoom. three-stdlib's OrbitControls zooms a fixed 5% per
  // wheel event whatever the scroll distance (a mouse notch barely moves, a trackpad
  // races), and toward the orbit target only. This handler scales with the scroll
  // amount and zooms toward the point under the pointer. It listens in the capture
  // phase on the canvas's parent so the controls never see the wheel; pinch-zoom on
  // touch screens still goes through the controls.
  const gl = useThree((s) => s.gl);
  const sensitivityRef = useRef(sensitivity);
  sensitivityRef.current = sensitivity;
  useEffect(() => {
    const canvas = gl.domElement;
    const host = canvas.parentElement;
    if (!host) return;
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const viewDir = new THREE.Vector3();

    const onWheel = (e: WheelEvent) => {
      if (e.target !== canvas && !host.contains(e.target as Node)) return;
      const controls = controlsRef.current;
      if (!controls) return;
      e.preventDefault();
      e.stopPropagation();

      // Normalise to pixels: lines are ~16px, pages a screen.
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1;
      const dy = THREE.MathUtils.clamp(e.deltaY * unit, -600, 600);
      // ~27% closer per 100px (one mouse notch) at sensitivity 1; ctrl+wheel is a trackpad pinch.
      const rate = (e.ctrlKey ? 0.01 : 0.0032) * sensitivityRef.current;
      const factor = Math.exp(dy * rate);

      // The point under the pointer, on the plane through the orbit target facing the camera.
      const rect = canvas.getBoundingClientRect();
      ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      const { pos, target } = basePose(controls);
      camera.getWorldDirection(viewDir);
      const depth = target.clone().sub(pos).dot(viewDir);
      const along = raycaster.ray.direction.dot(viewDir);
      const anchor = depth > 0 && along > 0.05 ? raycaster.ray.at(depth / along, new THREE.Vector3()) : undefined;

      zoomByRef.current(factor, anchor);
    };

    host.addEventListener('wheel', onWheel, { capture: true, passive: false });
    return () => host.removeEventListener('wheel', onWheel, { capture: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, camera]);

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
      // Wheel zoom is handled above; this speed applies to touch pinch only.
      zoomSpeed={1.2 * sensitivity}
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
