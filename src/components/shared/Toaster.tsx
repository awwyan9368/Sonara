'use client';

import React, { useEffect } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { useSonaraStore, type ToastMessage } from '@/store/useSonaraStore';

const TONE_ICON = {
  success: CheckCircle2,
  error: AlertCircle,
  info: Info,
} as const;

const TONE_COLOR = {
  success: 'text-accent-cyan',
  error: 'text-[#FF8A8A]',
  info: 'text-text-secondary',
} as const;

function ToastItem({ toast }: { toast: ToastMessage }) {
  const dismiss = useSonaraStore((s) => s.dismissToast);
  const reduce = useReducedMotion();
  const Icon = TONE_ICON[toast.tone];

  useEffect(() => {
    // Errors stay longer so they can be read; nothing here waits on the toast.
    const ms = toast.tone === 'error' ? 8000 : 4200;
    const timer = setTimeout(() => dismiss(toast.id), ms);
    return () => clearTimeout(timer);
  }, [toast.id, toast.tone, dismiss]);

  return (
    <motion.li
      layout={!reduce}
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 10, filter: 'blur(4px)' }}
      animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      exit={reduce ? { opacity: 0 } : { opacity: 0, y: 6, transition: { duration: 0.16, ease: 'easeIn' } }}
      transition={{ duration: 0.24, ease: [0.23, 1, 0.32, 1] }}
      className="pointer-events-auto flex w-full items-start gap-3 rounded-lg border border-border-subtle bg-surface-raised/95 px-4 py-3 shadow-[0_12px_32px_-12px_rgba(0,0,0,0.8)]"
      role={toast.tone === 'error' ? 'alert' : 'status'}
    >
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${TONE_COLOR[toast.tone]}`} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium leading-snug text-text-primary">{toast.title}</p>
        {toast.description && (
          <p className="mt-0.5 text-[12px] leading-snug text-text-secondary">{toast.description}</p>
        )}
      </div>
      <button
        type="button"
        onClick={() => dismiss(toast.id)}
        className="-mr-1 -mt-0.5 rounded p-1 text-text-muted transition-colors hover:text-text-primary"
        aria-label="Dismiss notification"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </motion.li>
  );
}

/** Stack of non-blocking notifications. Mount once at the app root. */
export function Toaster() {
  const toasts = useSonaraStore((s) => s.toasts);
  return (
    <ol
      aria-live="polite"
      className="pointer-events-none fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+4.75rem)] z-[70] flex flex-col items-stretch gap-2 sm:inset-x-auto sm:bottom-5 sm:right-5 sm:w-[360px] md:bottom-6"
    >
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <ToastItem key={t.id} toast={t} />
        ))}
      </AnimatePresence>
    </ol>
  );
}
