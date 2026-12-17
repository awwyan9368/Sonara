/**
 * Shared, non-React channel between the DOM label layer and the in-canvas projector.
 * The projector writes positions straight to the label elements every frame, so
 * camera motion never re-renders React.
 */

export type LabelKind = 'galaxy' | 'artist' | 'planet';

export interface LabelAnchor {
  id: string;
  kind: LabelKind;
  text: string;
  /** Secondary line (e.g. "14 artists"). */
  detail?: string;
  position: [number, number, number];
  /** Higher wins when labels collide. */
  priority: number;
  /** Shown regardless of camera distance (still culled by collisions with higher priority). */
  pinned?: boolean;
  /** Hide once the camera is farther than this from the anchor. */
  maxDistance?: number;
  /** Hide once the camera is closer than this (e.g. a galaxy label when you are inside it). */
  minDistance?: number;
  /** World-space radius of the labelled object: the label is placed beyond its right edge. */
  offsetRadius?: number;
  /** Visual state. */
  tone?: 'default' | 'active' | 'related';
}

export interface LabelBus {
  anchors: LabelAnchor[];
  elements: Map<string, HTMLElement>;
  sizes: Map<string, { w: number; h: number }>;
  /** The WebGL canvas, so input that lands on a label can be passed through to the camera. */
  canvas: HTMLCanvasElement | null;
}

export function createLabelBus(): LabelBus {
  return { anchors: [], elements: new Map(), sizes: new Map(), canvas: null };
}
