'use client';

import React, { useEffect, useRef } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useSonaraStore } from '@/store/useSonaraStore';

/** Accessible replacement for window.confirm. Driven by `confirmAction()`. */
export function ConfirmDialog() {
  const request = useSonaraStore((s) => s.confirmRequest);
  const setRequest = useSonaraStore((s) => s.setConfirmRequest);
  const reduce = useReducedMotion();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  const close = (ok: boolean) => {
    request?.resolve(ok);
    setRequest(null);
  };

  useEffect(() => {
    if (!request) return;
    returnFocusRef.current = document.activeElement as HTMLElement | null;
    // Destructive actions default focus to Cancel.
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close(false);
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>('button');
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      returnFocusRef.current?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);

  const danger = request?.tone === 'danger';

  return (
    <AnimatePresence>
      {request && (
        <motion.div
          key="confirm"
          className="fixed inset-0 z-[80] flex items-end justify-center bg-black/60 p-3 sm:items-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.14 } }}
          transition={{ duration: 0.18 }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) close(false);
          }}
        >
          <motion.div
            ref={dialogRef}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-title"
            aria-describedby={request.description ? 'confirm-desc' : undefined}
            className="w-full max-w-[400px] rounded-xl border border-border-subtle bg-surface p-5 shadow-[0_24px_64px_-16px_rgba(0,0,0,0.9)]"
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98, transition: { duration: 0.14, ease: 'easeIn' } }}
            transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
          >
            <h2 id="confirm-title" className="text-[15px] font-semibold text-text-primary">
              {request.title}
            </h2>
            {request.description && (
              <p id="confirm-desc" className="mt-1.5 text-[13px] leading-relaxed text-text-secondary">
                {request.description}
              </p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                ref={cancelRef}
                type="button"
                onClick={() => close(false)}
                className="h-9 rounded-md border border-border-subtle px-3.5 text-[13px] text-text-secondary transition-colors hover:border-white/20 hover:text-text-primary active:scale-[0.97]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => close(true)}
                className={`h-9 rounded-md px-3.5 text-[13px] font-medium transition-[background-color,transform] active:scale-[0.97] ${
                  danger
                    ? 'bg-[#E5484D] text-white hover:bg-[#EC5D62]'
                    : 'bg-text-primary text-background hover:bg-white'
                }`}
              >
                {request.confirmLabel ?? 'Confirm'}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
