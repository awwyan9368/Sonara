'use client';

/** Last-resort error screen if the whole page fails to render. */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div role="alert" className="flex h-[100dvh] items-center justify-center bg-background p-6 text-center">
      <div className="max-w-[440px]">
        <h1 className="font-display text-[34px] text-text-primary">SONARA hit a problem</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-text-secondary">
          The page could not be drawn. Your data is stored in this browser and has not been changed.
        </p>
        {error.message && <p className="mt-2 break-words font-mono text-[12px] text-text-muted">{error.message}</p>}
        <button type="button" onClick={reset} className="mt-6 h-10 rounded-lg bg-text-primary px-5 text-[14px] font-medium text-background">
          Try again
        </button>
      </div>
    </div>
  );
}
