'use client';

import React, { useLayoutEffect } from 'react';
import type { LabelAnchor, LabelBus } from './labelBus';

interface LabelLayerProps {
  bus: LabelBus;
  anchors: LabelAnchor[];
  onActivate: (anchor: LabelAnchor) => void;
}

/**
 * DOM labels for the universe. Positions and visibility are written by
 * <LabelProjector /> inside the canvas; this component only renders the set.
 */
export function LabelLayer({ bus, anchors, onActivate }: LabelLayerProps) {
  useLayoutEffect(() => {
    bus.anchors = anchors;
    // Text or tone may change the width: re-measure on the next frame.
    bus.sizes.clear();
  }, [bus, anchors]);

  return (
    <div
      className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
      aria-label="Universe labels"
      // Labels sit over the scene; scrolling on one must still zoom the camera.
      onWheel={(e) => {
        const n = e.nativeEvent;
        bus.canvas?.dispatchEvent(
          new WheelEvent('wheel', {
            deltaX: n.deltaX,
            deltaY: n.deltaY,
            deltaZ: n.deltaZ,
            deltaMode: n.deltaMode,
            clientX: n.clientX,
            clientY: n.clientY,
            screenX: n.screenX,
            screenY: n.screenY,
            ctrlKey: n.ctrlKey,
            shiftKey: n.shiftKey,
            altKey: n.altKey,
            metaKey: n.metaKey,
            bubbles: true,
            cancelable: true,
          })
        );
      }}
    >
      {anchors.map((a) => (
        <button
          key={a.id}
          type="button"
          ref={(el) => {
            if (el) bus.elements.set(a.id, el);
            else bus.elements.delete(a.id);
          }}
          data-visible="0"
          aria-hidden="true"
          tabIndex={-1}
          onClick={() => onActivate(a)}
          className={`group label-${a.kind} label-tone-${a.tone ?? 'default'} absolute left-0 top-0 select-none whitespace-nowrap text-left opacity-0 transition-opacity duration-200 ease-out will-change-transform focus-visible:outline-offset-4`}
          style={{ pointerEvents: 'none' }}
        >
          {a.kind === 'galaxy' ? (
            <span className="flex items-start gap-2 group-data-[side=left]:flex-row-reverse group-data-[side=left]:text-right">
              <span aria-hidden className="mt-[9px] block h-px w-4 bg-white/35" />
              <span className="flex flex-col leading-none group-data-[side=left]:items-end">
                <span className="font-display text-[15px] italic tracking-[0.01em] text-text-primary">{a.text}</span>
                {a.detail && (
                  <span className="mt-1 font-mono text-[10px] uppercase tracking-[0.12em] text-text-secondary/80 tabular">
                    {a.detail}
                  </span>
                )}
              </span>
            </span>
          ) : (
            <span
              className={`block text-[12px] leading-none ${
                a.tone === 'active'
                  ? 'font-medium text-text-primary'
                  : a.tone === 'related'
                    ? 'text-[#c9d2ff]'
                    : 'text-text-secondary'
              } ${a.kind === 'planet' ? 'text-[11px]' : ''} [text-shadow:0_0_6px_#05060a,0_0_2px_#05060a]`}
            >
              {a.text}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
