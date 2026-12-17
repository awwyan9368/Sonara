'use client';

import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { LabelBus } from './labelBus';

const v = new THREE.Vector3();
const cam = new THREE.Vector3();
const edge = new THREE.Vector3();
const right = new THREE.Vector3();

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/**
 * Projects every label anchor to screen space each frame, culls labels that are
 * behind the camera, off-screen, outside their distance band, or colliding with a
 * higher-priority label, and writes the result straight to the DOM.
 */
export function LabelProjector({ bus }: { bus: LabelBus }) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);

  useFrame(() => {
    camera.getWorldPosition(cam);
    right.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
    const placed: Rect[] = [];
    const ordered = [...bus.anchors].sort((a, b) => b.priority - a.priority);

    for (const anchor of ordered) {
      const el = bus.elements.get(anchor.id);
      if (!el) continue;
      let dims = bus.sizes.get(anchor.id);
      if (!dims) {
        dims = { w: el.offsetWidth, h: el.offsetHeight };
        if (dims.w > 0) bus.sizes.set(anchor.id, dims);
      }

      v.set(anchor.position[0], anchor.position[1], anchor.position[2]);
      const distance = v.distanceTo(cam);
      v.project(camera);

      const x = (v.x * 0.5 + 0.5) * size.width;
      const y = (-v.y * 0.5 + 0.5) * size.height;
      // Labels sit to the right of their anchor (or of the object's edge), vertically centred.
      let offset = 10;
      if (anchor.offsetRadius) {
        edge.set(anchor.position[0], anchor.position[1], anchor.position[2]).addScaledVector(right, anchor.offsetRadius).project(camera);
        offset += Math.max(0, (edge.x * 0.5 + 0.5) * size.width - x);
      }
      const rect: Rect = { x: x + offset, y: y - dims.h / 2, w: dims.w, h: dims.h };
      // Flip to the left of the anchor when the label would run off the right edge.
      const flip = rect.x + rect.w > size.width - 8;
      if (flip) rect.x = x - offset - rect.w;
      const side = flip ? 'left' : 'right';
      if (el.dataset.side !== side) el.dataset.side = side;

      let visible =
        v.z < 1 &&
        x > -40 &&
        x < size.width + 40 &&
        y > -20 &&
        y < size.height + 20 &&
        (anchor.pinned || anchor.maxDistance === undefined || distance <= anchor.maxDistance) &&
        (anchor.minDistance === undefined || distance >= anchor.minDistance);

      if (visible) {
        const padded = { x: rect.x - 4, y: rect.y - 2, w: rect.w + 8, h: rect.h + 4 };
        if (placed.some((p) => overlaps(p, padded))) visible = false;
        else placed.push(padded);
      }

      el.style.transform = `translate3d(${Math.round(rect.x)}px, ${Math.round(rect.y)}px, 0)`;
      if (visible) {
        if (el.dataset.visible !== '1') {
          el.dataset.visible = '1';
          el.style.opacity = '1';
          el.style.pointerEvents = 'auto';
          el.removeAttribute('aria-hidden');
          el.tabIndex = 0;
        }
      } else if (el.dataset.visible !== '0') {
        el.dataset.visible = '0';
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
        el.setAttribute('aria-hidden', 'true');
        el.tabIndex = -1;
      }
    }
  });

  return null;
}
