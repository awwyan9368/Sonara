'use client';

import React, { useEffect, useMemo } from 'react';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import type { Artist, Relationship } from '@/types';

interface ConstellationLinesProps {
  artists: Artist[];
  relationships: Relationship[];
  selectedId: string | null;
  journeyPath: string[];
  /** Whether faint lines for the whole graph are drawn (label density / quality). */
  showAll: boolean;
}

/**
 * Relationships drawn as constellation lines. Only edges that exist in the data are
 * drawn. Collaborations are solid; genre-based links are dashed, so the kind of link
 * is never carried by colour alone.
 */
export function ConstellationLines({ artists, relationships, selectedId, journeyPath, showAll }: ConstellationLinesProps) {
  const positionOf = useMemo(() => {
    const m = new Map<string, [number, number, number]>();
    for (const a of artists) if (a.position) m.set(a.id, a.position);
    return m;
  }, [artists]);

  const background = useMemo(() => {
    const pts: number[] = [];
    for (const r of relationships) {
      const a = positionOf.get(r.sourceId);
      const b = positionOf.get(r.targetId);
      if (a && b) pts.push(...a, ...b);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, [relationships, positionOf]);

  useEffect(() => () => background.dispose(), [background]);

  const focusEdges = useMemo(() => {
    if (!selectedId) return [];
    return relationships
      .filter((r) => r.sourceId === selectedId || r.targetId === selectedId)
      .map((r) => ({ rel: r, a: positionOf.get(r.sourceId), b: positionOf.get(r.targetId) }))
      .filter((e): e is { rel: Relationship; a: [number, number, number]; b: [number, number, number] } => !!e.a && !!e.b);
  }, [relationships, positionOf, selectedId]);

  const journeyPoints = useMemo(
    () => journeyPath.map((id) => positionOf.get(id)).filter((p): p is [number, number, number] => !!p),
    [journeyPath, positionOf]
  );

  return (
    <group>
      {showAll && (
        <lineSegments geometry={background} renderOrder={1}>
          <lineBasicMaterial
            color="#9fb0ff"
            transparent
            opacity={selectedId || journeyPoints.length ? 0.035 : 0.075}
            depthWrite={false}
          />
        </lineSegments>
      )}

      {focusEdges.map(({ rel, a, b }) => {
        const collab = rel.type === 'collaborator';
        return (
          <Line
            key={rel.id}
            points={[a, b]}
            color={collab ? '#e8ecff' : '#a9b6ff'}
            lineWidth={collab ? 1.4 : 1}
            dashed={!collab}
            dashSize={0.9}
            gapSize={0.7}
            transparent
            opacity={collab ? 0.7 : 0.5}
            depthWrite={false}
            renderOrder={1}
          />
        );
      })}

      {journeyPoints.length >= 2 && (
        <Line
          points={journeyPoints}
          color="#e8bc83"
          lineWidth={2.2}
          transparent
          opacity={0.9}
          depthWrite={false}
          renderOrder={2}
        />
      )}
    </group>
  );
}
