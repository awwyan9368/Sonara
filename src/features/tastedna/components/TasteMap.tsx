'use client';

import React, { useMemo } from 'react';
import type { MusicUniverseData, TasteCluster } from '@/types';
import { computeUniverseLayout } from '@/features/universe/layout/universeLayout';
import { randomFor } from '@/lib/utilities/random';

interface TasteMapProps {
  data: MusicUniverseData;
  selectedId: string | null;
  onSelect: (clusterId: string) => void;
}

interface MapNode {
  cluster: TasteCluster;
  x: number;
  y: number;
  r: number;
  dots: { x: number; y: number; r: number; o: number }[];
}

/**
 * The universe seen from above: each taste cluster drawn as a stippled disc at its
 * galaxy's position (projected like the overview camera), sized by member count,
 * with hairlines for links between clusters (thicker for more links). Positions are
 * relaxed after projection so no two discs overlap once flattened.
 */
export function TasteMap({ data, selectedId, onSelect }: TasteMapProps) {
  const model = useMemo(() => {
    const layout = computeUniverseLayout(data.artists, data.clusters, data.relationships);
    const byCluster = new Map(data.clusters.map((c) => [c.id, c]));
    const frames = layout.galaxies.filter((g) => byCluster.has(g.clusterId));
    if (frames.length === 0) return null;

    const maxMembers = Math.max(...frames.map((g) => g.memberCount));
    const pts = frames.map((g) => ({
      g,
      x: g.center[0],
      y: g.center[2] * 0.8 - g.center[1] * 0.6,
      r: 22 + 30 * Math.sqrt(g.memberCount / maxMembers),
    }));
    const spread = Math.max(1, ...pts.map((p) => Math.hypot(p.x, p.y)));
    const target = 60 + 70 * Math.sqrt(pts.length);
    for (const p of pts) {
      p.x = (p.x / spread) * target;
      p.y = (p.y / spread) * target;
    }
    // Each disc plus its label is a rectangle; separate overlapping rectangles along
    // the axis that needs the smaller push.
    const labelW = (g: (typeof pts)[number]) => g.r + 14 + (byCluster.get(g.g.clusterId)!.label.length * 7.4);
    const GAP = 18;
    for (let iter = 0; iter < 300; iter++) {
      let moved = false;
      for (let i = 0; i < pts.length; i++) {
        for (let j = i + 1; j < pts.length; j++) {
          const a = pts[i];
          const b = pts[j];
          const ax0 = a.x - a.r, ax1 = a.x + labelW(a), ay0 = a.y - a.r, ay1 = a.y + a.r;
          const bx0 = b.x - b.r, bx1 = b.x + labelW(b), by0 = b.y - b.r, by1 = b.y + b.r;
          const ox = Math.min(ax1, bx1) - Math.max(ax0, bx0) + GAP;
          const oy = Math.min(ay1, by1) - Math.max(ay0, by0) + GAP;
          if (ox > 0 && oy > 0) {
            if (oy <= ox) {
              const dir = b.y >= a.y ? 1 : -1;
              a.y -= (dir * oy) / 2;
              b.y += (dir * oy) / 2;
            } else {
              const dir = b.x >= a.x ? 1 : -1;
              a.x -= (dir * ox) / 2;
              b.x += (dir * ox) / 2;
            }
            moved = true;
          }
        }
      }
      if (!moved) break;
    }

    const nodes: MapNode[] = pts.map(({ g, x, y, r }) => {
      const rnd = randomFor(`map:${g.clusterId}`);
      const dots: MapNode['dots'] = [];
      const n = 60 + g.memberCount * 18;
      for (let i = 0; i < n; i++) {
        const t = Math.pow(rnd(), 0.7);
        const arm = Math.floor(rnd() * g.arms);
        const a = (arm / g.arms) * Math.PI * 2 + t * g.twist * 2 + (rnd() - 0.5) * (0.4 + t);
        dots.push({ x: Math.cos(a) * t * r, y: Math.sin(a) * t * r * 0.8, r: 0.7 + rnd() * 1.1, o: 0.35 + rnd() * 0.65 });
      }
      return { cluster: byCluster.get(g.clusterId)!, x, y, r, dots };
    });

    const clusterOf = new Map(data.artists.map((a) => [a.id, a.clusterId]));
    const counts = new Map<string, number>();
    for (const rel of data.relationships) {
      const a = clusterOf.get(rel.sourceId);
      const b = clusterOf.get(rel.targetId);
      if (!a || !b || a === b) continue;
      const key = a < b ? `${a}|${b}` : `${b}|${a}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const pos = new Map(nodes.map((n) => [n.cluster.id, n]));
    const links = [...counts]
      .map(([key, count]) => {
        const [a, b] = key.split('|');
        return { key, a: pos.get(a), b: pos.get(b), count };
      })
      .filter((l): l is { key: string; a: MapNode; b: MapNode; count: number } => !!l.a && !!l.b);

    // Fit the view to discs plus labels (~7.4 units per character at 15px italic).
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const n of nodes) {
      minX = Math.min(minX, n.x - n.r);
      maxX = Math.max(maxX, n.x + n.r + 14 + n.cluster.label.length * 7.4);
      minY = Math.min(minY, n.y - n.r);
      maxY = Math.max(maxY, n.y + n.r);
    }
    const view = { x: minX - 16, y: minY - 16, w: maxX - minX + 32, h: maxY - minY + 32 };
    return { nodes, links, view };
  }, [data]);

  if (!model) return null;
  const { nodes, links, view } = model;

  return (
    <svg
      viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
      className="h-auto max-h-[520px] w-full"
      role="group"
      aria-label="Taste map: your clusters seen from above"
    >
      {links.map((l) => {
        const active = selectedId && (l.a.cluster.id === selectedId || l.b.cluster.id === selectedId);
        return (
          <line
            key={l.key}
            x1={l.a.x}
            y1={l.a.y}
            x2={l.b.x}
            y2={l.b.y}
            stroke="currentColor"
            className={active ? 'text-text-secondary' : 'text-white/15'}
            strokeWidth={Math.min(3, 0.6 + l.count * 0.35)}
          >
            <title>{`${l.count} link${l.count === 1 ? '' : 's'} between ${l.a.cluster.label} and ${l.b.cluster.label}`}</title>
          </line>
        );
      })}
      {nodes.map((n) => {
        const selected = n.cluster.id === selectedId;
        const dim = selectedId && !selected;
        return (
          <g
            key={n.cluster.id}
            transform={`translate(${n.x} ${n.y})`}
            role="button"
            tabIndex={0}
            aria-pressed={selected}
            aria-label={`${n.cluster.label}, ${n.cluster.memberArtistIds.length} artists`}
            onClick={() => onSelect(n.cluster.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelect(n.cluster.id);
              }
            }}
            className="cursor-pointer outline-none [&:focus-visible>circle.ring]:opacity-100"
            style={{ opacity: dim ? 0.45 : 1, transition: 'opacity 200ms var(--ease-out)' }}
          >
            <circle r={n.r + 6} fill="transparent" />
            <circle className="ring" r={n.r + 5} fill="none" stroke="rgb(var(--accent-cyan))" strokeWidth={1} opacity={0} />
            {n.dots.map((d, i) => (
              <circle key={i} cx={d.x} cy={d.y} r={d.r} fill={i % 4 === 0 ? n.cluster.color : '#f1f3ff'} opacity={d.o} />
            ))}
            {selected && <circle r={n.r + 4} fill="none" stroke="#e8ecff" strokeOpacity={0.5} strokeWidth={0.8} />}
            <text x={n.r + 12} y={5} className="fill-text-primary font-display" style={{ fontSize: 15, fontStyle: 'italic' }}>
              {n.cluster.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
