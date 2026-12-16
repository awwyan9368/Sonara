import * as THREE from 'three';
import type { Artist, Track } from '@/types';
import type { GalaxyFrame, UniverseLayout } from '../layout/universeLayout';
import { applyTilt, computePlanetOrbits } from '../layout/universeLayout';

export interface CameraShot {
  position: [number, number, number];
  target: [number, number, number];
}

const tuple = (v: THREE.Vector3): [number, number, number] => [v.x, v.y, v.z];

function galaxyAxes(frame: GalaxyFrame) {
  const normal = new THREE.Vector3(...applyTilt(0, 1, 0, frame.tilt)).normalize();
  const side = new THREE.Vector3(...applyTilt(0, 0, 1, frame.tilt)).normalize();
  // Always view a galaxy from its upper face so shots are consistent.
  if (normal.y < 0) normal.negate();
  return { normal, side };
}

/**
 * The whole universe from above and in front, framed to its bounds. On narrow
 * (portrait) screens the camera pulls back so the width still fits.
 */
export function homeShot(layout: UniverseLayout, aspect = 16 / 9, fovDeg = 45): CameraShot {
  const R = layout.boundsRadius;
  const halfV = THREE.MathUtils.degToRad(fovDeg / 2);
  const halfH = Math.atan(Math.tan(halfV) * aspect);
  const reference = halfV * 1.1;
  const widen = halfH < reference ? Math.tan(reference) / Math.tan(halfH) : 1;
  return { position: [0, R * 0.72 * widen, R * 1.3 * widen], target: [0, 0, 0] };
}

/** A three-quarter view onto a galaxy's disc. */
export function galaxyShot(frame: GalaxyFrame): CameraShot {
  const { normal, side } = galaxyAxes(frame);
  const center = new THREE.Vector3(...frame.center);
  const dir = normal.clone().multiplyScalar(0.8).add(side.clone().multiplyScalar(0.6)).normalize();
  return { position: tuple(center.clone().add(dir.multiplyScalar(frame.radius * 2.5))), target: frame.center };
}

/** A star and its planetary system, framed so the outermost orbit fits. */
export function artistShot(artist: Artist, trackCount: number, frame?: GalaxyFrame): CameraShot | null {
  if (!artist.position) return null;
  const { normal, side } = frame ? galaxyAxes(frame) : { normal: new THREE.Vector3(0, 1, 0), side: new THREE.Vector3(0, 0, 1) };
  const outer = trackCount > 0 ? 2.4 + (trackCount - 1) * 1.35 : 3;
  const distance = 6 + outer * 2.7;
  const p = new THREE.Vector3(...artist.position);
  const dir = normal.clone().multiplyScalar(0.55).add(side.clone().multiplyScalar(0.85)).normalize();
  return { position: tuple(p.clone().add(dir.multiplyScalar(distance))), target: artist.position };
}

/** Close on a planet, from its lit side, with the star off-frame. */
export function trackShot(
  track: Track,
  artist: Artist,
  artistTracks: Track[],
  frame?: GalaxyFrame
): CameraShot | null {
  if (!artist.position) return null;
  const orbit = computePlanetOrbits(artist.position, artistTracks, frame?.tilt).find((o) => o.trackId === track.id);
  if (!orbit) return null;
  const { normal } = frame ? galaxyAxes(frame) : { normal: new THREE.Vector3(0, 1, 0) };
  const planet = new THREE.Vector3(...orbit.position);
  const outward = planet.clone().sub(new THREE.Vector3(...artist.position)).normalize();
  const tangent = new THREE.Vector3().crossVectors(normal, outward).normalize();
  // Side-on to the star (along the orbit tangent), so the day/night terminator crosses the disc.
  const dir = tangent.multiplyScalar(1).add(normal.clone().multiplyScalar(0.25)).normalize();
  return { position: tuple(planet.clone().add(dir.multiplyScalar(orbit.size * 7.5))), target: orbit.position };
}
