'use client';

import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';

interface PlateProps {
  label: string;
  onClose: () => void;
  header: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Context panel over the universe: a right-hand plate on desktop, a bottom sheet
 * on phones (above the tab bar). Near-opaque so text stays legible over the scene.
 */
export function Plate({ label, onClose, header, footer, children }: PlateProps) {
  const reduce = useReducedMotion();
  return (
    <motion.aside
      aria-label={label}
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduce ? { opacity: 0 } : { opacity: 0, y: 10, transition: { duration: 0.15, ease: 'easeIn' } }}
      transition={{ duration: 0.26, ease: [0.23, 1, 0.32, 1] }}
      className="fixed inset-x-2 bottom-[calc(env(safe-area-inset-bottom)+4.25rem)] z-40 flex max-h-[58dvh] flex-col overflow-hidden rounded-2xl border border-border-subtle bg-surface/[0.96] shadow-[0_24px_60px_-20px_rgba(0,0,0,0.9)] md:inset-x-auto md:bottom-4 md:right-4 md:top-[4.5rem] md:max-h-none md:w-[360px]"
    >
      <div aria-hidden className="mx-auto mt-2 h-1 w-9 rounded-full bg-white/15 md:hidden" />
      <header className="relative px-5 pb-4 pt-4 md:pt-5">
        <div className="pr-8">{header}</div>
        <button
          type="button"
          onClick={onClose}
          className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-white/5 hover:text-text-primary md:top-4"
          aria-label={`Close ${label.toLowerCase()}`}
        >
          <X className="h-4 w-4" />
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5">{children}</div>
      {footer && <footer className="border-t border-border-subtle px-5 py-3.5">{footer}</footer>}
    </motion.aside>
  );
}

export function PlateSection({ title, count, children }: { title: string; count?: number; children: React.ReactNode }) {
  return (
    <section className="mt-6 first:mt-0">
      <h3 className="mb-2 flex items-baseline gap-2 text-[12px] font-medium text-text-secondary">
        {title}
        {count !== undefined && <span className="font-mono text-[11px] text-text-muted tabular">{count}</span>}
      </h3>
      {children}
    </section>
  );
}
