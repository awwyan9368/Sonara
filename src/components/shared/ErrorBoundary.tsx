'use client';

import React from 'react';

interface ErrorBoundaryProps {
  /** Name of the area, used in the message ("TasteDNA could not be shown"). */
  area: string;
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

/**
 * Contains a crash to one part of the app: the rest keeps working and the user
 * can retry that part or reload. Your data is never touched by a render error.
 */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error(`[${this.props.area}]`, error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="flex h-full w-full items-center justify-center p-6">
        <div className="max-w-[420px] text-center">
          <h2 className="font-display text-[26px] text-text-primary">{this.props.area} could not be shown</h2>
          <p className="mt-3 text-[14px] leading-relaxed text-text-secondary">
            Something went wrong while drawing this part of SONARA. Your library and journeys are safe in this browser.
          </p>
          <p className="mt-2 break-words font-mono text-[12px] text-text-muted">{this.state.error.message}</p>
          <div className="mt-6 flex justify-center gap-2">
            <button
              type="button"
              onClick={() => this.setState({ error: null })}
              className="h-9 rounded-lg bg-text-primary px-4 text-[13px] font-medium text-background hover:bg-white"
            >
              Try again
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="h-9 rounded-lg border border-border-subtle px-4 text-[13px] text-text-secondary hover:text-text-primary"
            >
              Reload
            </button>
          </div>
        </div>
      </div>
    );
  }
}
