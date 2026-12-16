'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';

/**
 * Shifts the projection so the camera's focus centres in the part of the viewport
 * not covered by a panel: left of the side panel on desktop, above the bottom sheet
 * on phones. Eased so opening a panel slides the scene rather than jumping.
 */
export function ViewOffset({ panelOpen, sidePanelWidth = 376 }: { panelOpen: boolean; sidePanelWidth?: number }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const current = useRef({ x: 0, y: 0 });

  useFrame((_, delta) => {
    const wide = size.width >= 768;
    // The phone sheet is at most 58% of the viewport high; lift the focus by half of it.
    const target = {
      x: panelOpen && wide ? sidePanelWidth / 2 : 0,
      y: panelOpen && !wide ? size.height * 0.24 : 0,
    };
    const c = current.current;
    if (Math.abs(target.x - c.x) < 0.05 && Math.abs(target.y - c.y) < 0.05) {
      if (c.x === target.x && c.y === target.y) return;
      c.x = target.x;
      c.y = target.y;
    } else {
      const k = 1 - Math.exp(-delta * 6);
      c.x += (target.x - c.x) * k;
      c.y += (target.y - c.y) * k;
    }
    if (Math.abs(c.x) < 0.05 && Math.abs(c.y) < 0.05) camera.clearViewOffset();
    else camera.setViewOffset(size.width, size.height, c.x, c.y, size.width, size.height);
  });
  return null;
}
