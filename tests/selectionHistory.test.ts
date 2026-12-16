import { describe, it, expect, beforeEach } from 'vitest';
import { useSonaraStore } from '@/store/useSonaraStore';
import { DEMO_UNIVERSE_DATA as D } from './fixtures/testUniverseData';

const s = () => useSonaraStore.getState();

beforeEach(() => {
  useSonaraStore.setState({
    history: [],
    selectedArtistId: null,
    selectedClusterId: null,
    selectedTrackId: null,
    resetCameraNonce: 0,
  });
  s().setUniverse(D);
});

describe('selection history (Back)', () => {
  it('walks back through galaxy → artist → track to the overview', () => {
    const artist = D.artists[0];
    const track = D.tracks.find((t) => t.artistIds[0] === artist.id)!;
    s().selectCluster(artist.clusterId!);
    s().selectArtist(artist.id);
    s().selectTrack(track.id);

    s().goBack();
    expect(s().selectedArtistId).toBe(artist.id);
    s().goBack();
    expect(s().selectedClusterId).toBe(artist.clusterId);
    expect(s().selectedArtistId).toBeNull();
    s().goBack();
    expect(s().selectedClusterId).toBeNull();
    expect(s().resetCameraNonce).toBe(1);
    expect(s().history).toHaveLength(0);
  });

  it('does not record the same selection twice', () => {
    s().selectArtist(D.artists[0].id);
    s().selectArtist(D.artists[0].id);
    expect(s().history).toHaveLength(1);
  });

  it('gives every artist a layout position when the universe is set', () => {
    expect(s().universe.artists.every((a) => Array.isArray(a.position))).toBe(true);
  });
});
