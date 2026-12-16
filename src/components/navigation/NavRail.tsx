'use client';

import React from 'react';
import { Compass, Dna, AudioLines, Library, Settings } from 'lucide-react';
import type { ActiveTab } from '@/store/useSonaraStore';

export type { ActiveTab };

const NAV_ITEMS: Array<{ id: ActiveTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'explore', label: 'Explore', icon: Compass },
  { id: 'tastedna', label: 'TasteDNA', icon: Dna },
  { id: 'synesthesia', label: 'Synesthesia', icon: AudioLines },
  { id: 'library', label: 'Library', icon: Library },
  { id: 'settings', label: 'Settings', icon: Settings },
];

interface NavRailProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  isSpotifyConnected?: boolean;
}

/** Brand mark: a ringed point, drawn as line like the rest of the atlas. */
function Mark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <circle cx="16" cy="16" r="2.2" fill="currentColor" />
      <ellipse cx="16" cy="16" rx="12" ry="5" fill="none" stroke="currentColor" strokeWidth="1.2" transform="rotate(-24 16 16)" opacity="0.7" />
      <ellipse cx="16" cy="16" rx="7.5" ry="3" fill="none" stroke="currentColor" strokeWidth="1" transform="rotate(-24 16 16)" opacity="0.4" />
    </svg>
  );
}

/**
 * Primary navigation: a slim labelled rail on tablets and desktops, a bottom tab bar
 * on phones. Both are the same list of buttons, so keyboard order is identical.
 */
export function NavRail({ activeTab, onTabChange, isSpotifyConnected = false }: NavRailProps) {
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-border-subtle bg-background/95 pb-[env(safe-area-inset-bottom)] md:inset-x-auto md:bottom-0 md:left-0 md:top-0 md:flex md:w-20 md:flex-col md:items-center md:border-r md:border-t-0 md:bg-background/90 md:pb-0"
    >
      <button
        type="button"
        onClick={() => onTabChange('explore')}
        className="hidden flex-col items-center gap-1 pt-5 text-text-primary md:flex"
        aria-label="SONARA, go to Explore"
      >
        <Mark className="h-8 w-8" />
        <span className="font-display text-[11px] tracking-[0.18em]">SONARA</span>
      </button>

      <ul className="flex h-16 items-stretch justify-around md:mt-auto md:mb-auto md:h-auto md:w-full md:flex-col md:gap-1 md:px-2">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <li key={id} className="flex flex-1 md:flex-none">
              <button
                type="button"
                onClick={() => onTabChange(id)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex w-full flex-col items-center justify-center gap-1 rounded-lg py-2 transition-colors md:py-2.5 ${
                  active ? 'text-text-primary' : 'text-text-muted hover:text-text-secondary'
                }`}
              >
                {active && (
                  <span aria-hidden className="absolute inset-x-3 top-0 h-px bg-text-primary md:inset-x-auto md:inset-y-3 md:left-0 md:top-auto md:h-auto md:w-px" />
                )}
                <Icon className="h-[18px] w-[18px]" />
                <span className="text-[10.5px] leading-none">{label}</span>
              </button>
            </li>
          );
        })}
      </ul>

      <div className="hidden pb-5 md:block" title={isSpotifyConnected ? 'Spotify is connected' : 'Spotify is not connected'}>
        <span className="flex items-center gap-1.5 text-[10.5px] text-text-muted">
          <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${isSpotifyConnected ? 'bg-[#1DB954]' : 'bg-text-muted/60'}`} />
          {isSpotifyConnected ? 'Spotify' : 'Offline'}
        </span>
      </div>
    </nav>
  );
}
