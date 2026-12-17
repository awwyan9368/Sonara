'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDownUp, Check, Pause, Play, Save } from 'lucide-react';
import type { Artist, Journey, MusicUniverseData } from '@/types';
import { db } from '@/lib/storage/db';
import { toast } from '@/store/useSonaraStore';
import { relationshipLabel } from '@/lib/utilities/format';
import { Plate, PlateSection } from '@/components/panels/Plate';
import { planJourney, suggestDestinations, journeyStillValid, toJourney, type RouteMode } from './journeyPlanner';

interface CosmicJourneyPanelProps {
  universe: MusicUniverseData;
  initialStartId: string | null;
  initialDestId?: string | null;
  /** A saved journey being replayed: its stored route is shown as it was saved. */
  replay?: Journey | null;
  reducedMotion: boolean;
  onClose: () => void;
  onNavigateToArtist: (artist: Artist) => void;
  onUpdateJourneyPath: (path: string[]) => void;
}

function LinkGlyph({ dashed }: { dashed: boolean }) {
  return (
    <svg aria-hidden width="16" height="2" className="shrink-0 overflow-visible">
      <line x1="0" y1="1" x2="16" y2="1" stroke="currentColor" strokeWidth="1.4" strokeDasharray={dashed ? '3 2' : undefined} />
    </svg>
  );
}

export function CosmicJourneyPanel({
  universe,
  initialStartId,
  initialDestId,
  replay,
  reducedMotion,
  onClose,
  onNavigateToArtist,
  onUpdateJourneyPath,
}: CosmicJourneyPanelProps) {
  const { artists, relationships, clusters } = universe;
  const byId = useMemo(() => new Map(artists.map((a) => [a.id, a])), [artists]);
  const clusterOf = useMemo(() => new Map(clusters.map((c) => [c.id, c])), [clusters]);
  const sorted = useMemo(() => [...artists].sort((a, b) => a.name.localeCompare(b.name)), [artists]);

  const [startId, setStartId] = useState(replay?.startArtistId ?? initialStartId ?? sorted[0]?.id ?? '');
  const [destId, setDestId] = useState(replay?.destinationArtistId ?? initialDestId ?? '');
  const [mode, setMode] = useState<RouteMode>('strongest');
  const [useReplay, setUseReplay] = useState(!!replay);
  const [title, setTitle] = useState(replay?.title ?? '');
  // What was last saved (route + title); the Save button shows "Saved" while both still match.
  const [savedAs, setSavedAs] = useState<{ route: string; title: string } | null>(
    replay ? { route: replay.orderedPath.join('>'), title: replay.title ?? '' } : null
  );
  const [step, setStep] = useState(0);
  const [travelling, setTravelling] = useState(false);

  const replayValid = replay ? journeyStillValid(replay, relationships) : false;
  const result = useMemo(() => {
    if (!startId || !destId) return null;
    if (useReplay && replay && replayValid) {
      return { found: true, path: replay.orderedPath, explanations: replay.relationshipExplanations, totalDistance: replay.orderedPath.length - 1 };
    }
    return planJourney(startId, destId, relationships, mode);
  }, [startId, destId, mode, relationships, useReplay, replay, replayValid]);

  const suggestions = useMemo(() => (startId ? suggestDestinations(startId, universe) : []), [startId, universe]);

  useEffect(() => {
    onUpdateJourneyPath(result?.found ? result.path : []);
  }, [result, onUpdateJourneyPath]);
  useEffect(() => () => onUpdateJourneyPath([]), [onUpdateJourneyPath]);

  // A new route resets travel progress.
  const routeKey = result?.found ? result.path.join('>') : '';
  useEffect(() => {
    setStep(0);
    setTravelling(false);
  }, [routeKey]);
  const isSaved = !!savedAs && savedAs.route === routeKey && savedAs.title === title;

  useEffect(() => {
    if (!title && startId && destId) {
      const a = byId.get(startId)?.name;
      const b = byId.get(destId)?.name;
      if (a && b) setTitle(`${a} to ${b}`);
    }
    // Only fill the default once per pair.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startId, destId]);

  // Travel: step through the stops, flying the camera to each.
  useEffect(() => {
    if (!travelling || !result?.found) return;
    const stop = byId.get(result.path[step]);
    if (stop) onNavigateToArtist(stop);
    if (step >= result.path.length - 1) {
      setTravelling(false);
      return;
    }
    const t = setTimeout(() => setStep((s) => s + 1), reducedMotion ? 2200 : 3000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [travelling, step]);

  // Keep the current stop in view while travelling.
  useEffect(() => {
    document.querySelector('aside [aria-current="step"]')?.scrollIntoView({ block: 'nearest', behavior: reducedMotion ? 'auto' : 'smooth' });
  }, [step, reducedMotion]);

  const goTo = (i: number) => {
    setTravelling(false);
    setStep(i);
    const stop = result?.found ? byId.get(result.path[i]) : undefined;
    if (stop) onNavigateToArtist(stop);
  };

  const save = async () => {
    if (!result?.found) return;
    const journey = toJourney(result, title);
    try {
      await db.journeys.put(journey);
      setSavedAs({ route: routeKey, title });
      toast.success('Journey saved', 'Find it in your Library to replay later.');
    } catch {
      toast.error('Could not save the journey', 'Browser storage is unavailable.');
    }
  };

  const start = byId.get(startId);
  const dest = byId.get(destId);
  const selectClass = 'h-9 w-full min-w-0 rounded-lg border border-border-subtle bg-surface-raised px-2 text-[13px] text-text-primary';

  return (
    <Plate
      label="Cosmic Journey"
      onClose={onClose}
      header={
        <>
          <h2 className="font-display text-[26px] leading-[1.1] text-text-primary">Cosmic Journey</h2>
          <p className="mt-1 text-[13px] leading-snug text-text-secondary">Travel from one artist to another along real links.</p>
        </>
      }
      footer={
        result?.found && result.path.length > 1 ? (
          <div className="space-y-2.5">
            <label className="block">
              <span className="sr-only">Journey title</span>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={120}
                placeholder="Name this journey"
                className="h-9 w-full rounded-lg border border-border-subtle bg-surface-raised px-3 text-[13px] text-text-primary placeholder:text-text-muted"
              />
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  if (travelling) setTravelling(false);
                  else {
                    if (step >= result.path.length - 1) setStep(0);
                    setTravelling(true);
                  }
                }}
                className="flex h-10 flex-1 items-center justify-center gap-2 rounded-lg bg-text-primary text-[13px] font-medium text-background transition-[background-color,transform] hover:bg-white active:scale-[0.98]"
              >
                {travelling ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                {travelling ? 'Pause' : step > 0 && step < result.path.length - 1 ? 'Continue' : 'Travel'}
              </button>
              <button
                type="button"
                onClick={save}
                disabled={isSaved}
                className="flex h-10 items-center gap-2 rounded-lg border border-border-subtle px-3 text-[13px] text-text-secondary transition-colors hover:border-border-strong hover:text-text-primary disabled:text-accent-amber disabled:hover:border-border-subtle"
              >
                {isSaved ? <Check className="h-4 w-4" /> : <Save className="h-4 w-4" />}
                {isSaved ? 'Saved' : 'Save'}
              </button>
            </div>
          </div>
        ) : undefined
      }
    >
      <div className="grid grid-cols-[1fr_auto] items-end gap-2">
        <div className="space-y-2">
          <label className="block">
            <span className="mb-1 block text-[11px] text-text-muted">From</span>
            <select
              value={startId}
              onChange={(e) => {
                setStartId(e.target.value);
                setUseReplay(false);
              }}
              className={selectClass}
            >
              {sorted.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] text-text-muted">To</span>
            <select
              value={destId}
              onChange={(e) => {
                setDestId(e.target.value);
                setUseReplay(false);
              }}
              className={selectClass}
            >
              <option value="">Choose a destination</option>
              {sorted
                .filter((a) => a.id !== startId)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </select>
          </label>
        </div>
        <button
          type="button"
          onClick={() => {
            if (!destId) return;
            setStartId(destId);
            setDestId(startId);
            setUseReplay(false);
          }}
          disabled={!destId}
          className="mb-0.5 flex h-9 w-9 items-center justify-center rounded-lg border border-border-subtle text-text-secondary transition-colors hover:border-border-strong hover:text-text-primary disabled:opacity-40"
          aria-label="Swap start and destination"
        >
          <ArrowDownUp className="h-4 w-4" />
        </button>
      </div>

      {destId && !(useReplay && replayValid) && (
        <div role="radiogroup" aria-label="Route" className="mt-3 grid grid-cols-2 gap-1 rounded-lg border border-border-subtle p-1">
          {(
            [
              ['strongest', 'Strongest links'],
              ['fewest', 'Fewest steps'],
            ] as const
          ).map(([m, label]) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              onClick={() => setMode(m)}
              className={`h-8 rounded-md text-[12px] transition-colors ${mode === m ? 'bg-white/[0.08] text-text-primary' : 'text-text-secondary hover:text-text-primary'}`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {replay && !replayValid && (
        <p className="mt-3 rounded-lg border border-border-subtle px-3 py-2 text-[12px] leading-snug text-text-secondary">
          Some links in this saved journey are no longer in your library, so the route below is planned again from today’s data.
        </p>
      )}

      {!destId && (
        <PlateSection title={start ? `Reachable from ${start.name}` : 'Destinations'}>
          {suggestions.length === 0 ? (
            <p className="text-[13px] leading-relaxed text-text-secondary">
              {start?.name ?? 'This artist'} has no links that lead into another cluster. Pick any destination to check for a route.
            </p>
          ) : (
            <ul className="-mx-2">
              {suggestions.map(({ artist, steps }) => (
                <li key={artist.id}>
                  <button
                    type="button"
                    onClick={() => setDestId(artist.id)}
                    className="flex w-full items-baseline justify-between gap-3 rounded-md px-2 py-2 text-left transition-colors hover:bg-white/[0.04]"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] text-text-primary">{artist.name}</span>
                      <span className="block truncate text-[12px] text-text-muted">{clusterOf.get(artist.clusterId ?? '')?.label}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-text-muted tabular">{steps} steps</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </PlateSection>
      )}

      {result && !result.found && dest && (
        <PlateSection title="No route">
          <p className="text-[13px] leading-relaxed text-text-secondary">
            No chain of known links connects {start?.name} and {dest.name} in your library. SONARA only travels along links that
            exist: shared track credits and shared genres.
          </p>
          {suggestions.length > 0 && (
            <p className="mt-2 text-[13px] text-text-secondary">
              From {start?.name} you can reach{' '}
              {suggestions.map((s, i) => (
                <React.Fragment key={s.artist.id}>
                  {i > 0 && (i === suggestions.length - 1 ? ' and ' : ', ')}
                  <button type="button" onClick={() => setDestId(s.artist.id)} className="text-text-primary underline-offset-4 hover:underline">
                    {s.artist.name}
                  </button>
                </React.Fragment>
              ))}
              .
            </p>
          )}
        </PlateSection>
      )}

      {result?.found && result.path.length > 1 && (
        <PlateSection title={`${result.path.length - 1} ${result.path.length - 1 === 1 ? 'step' : 'steps'}`}>
          <ol className="relative">
            {result.path.map((id, i) => {
              const a = byId.get(id);
              const link = result.explanations[i];
              const cluster = clusterOf.get(a?.clusterId ?? '');
              const reached = i <= step;
              return (
                <li key={`${id}-${i}`} className="relative pl-6">
                  {/* Rail */}
                  {i < result.path.length - 1 && (
                    <span aria-hidden className={`absolute left-[5px] top-4 h-full w-px ${i < step ? 'bg-accent-amber/70' : 'bg-white/15'}`} />
                  )}
                  <span
                    aria-hidden
                    className={`absolute left-0 top-[9px] h-[11px] w-[11px] rounded-full border ${
                      i === step ? 'border-accent-amber bg-accent-amber' : reached ? 'border-accent-amber/70 bg-background' : 'border-white/30 bg-background'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => goTo(i)}
                    aria-current={i === step ? 'step' : undefined}
                    className="block w-full rounded-md py-1.5 text-left transition-colors hover:bg-white/[0.03]"
                  >
                    <span className={`block text-[14px] ${i === step ? 'font-medium text-text-primary' : 'text-text-primary/90'}`}>{a?.name ?? id}</span>
                    {cluster && <span className="block text-[11px] text-text-muted">{cluster.label}</span>}
                  </button>
                  {link && (
                    <p className="flex items-start gap-2 pb-3 pt-1 text-[12px] leading-snug text-text-muted">
                      <span className="mt-[7px] text-text-secondary">
                        <LinkGlyph dashed={link.type !== 'collaborator'} />
                      </span>
                      <span>
                        <span className="text-text-secondary">{relationshipLabel(link.type)}.</span> {link.explanation}
                      </span>
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
        </PlateSection>
      )}

      {destId === startId && destId && <p className="mt-4 text-[13px] text-text-secondary">Choose two different artists.</p>}
    </Plate>
  );
}
