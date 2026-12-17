import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { SpotifyAdapter, generateRandomString } from '@/features/music/spotify/spotifyAdapter';

describe('Spotify PKCE sign-in', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('sonara_spotify_client_id', 'test-client-id');
  });
  afterEach(() => vi.restoreAllMocks());

  it('sends an opaque state that carries neither the verifier nor the client id', async () => {
    const { redirectUrl } = await new SpotifyAdapter().connect();
    const url = new URL(redirectUrl!);
    const state = url.searchParams.get('state')!;
    const verifier = localStorage.getItem('sonara_spotify_verifier')!;
    expect(state).toBe(localStorage.getItem('sonara_spotify_state'));
    expect(state).toHaveLength(32);
    expect(redirectUrl).not.toContain(verifier);
    expect(state).not.toContain('test-client-id');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('code_challenge')).not.toBe(verifier);
  });

  it('rejects a callback whose state does not match the one this browser sent', async () => {
    const adapter = new SpotifyAdapter();
    await adapter.connect();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    await expect(adapter.handleAuthCallback('code', 'forged-state')).rejects.toThrow(/did not start here/);
    expect(fetchSpy).not.toHaveBeenCalled();
    // The pending sign-in is discarded so it cannot be replayed.
    expect(localStorage.getItem('sonara_spotify_verifier')).toBeNull();
  });

  it('rejects a callback when no sign-in was started', async () => {
    await expect(new SpotifyAdapter().handleAuthCallback('code', 'anything')).rejects.toThrow(/did not start here/);
  });

  it('exchanges the code with the stored verifier and clears it afterwards', async () => {
    const adapter = new SpotifyAdapter();
    const { redirectUrl } = await adapter.connect();
    const state = new URL(redirectUrl!).searchParams.get('state')!;
    const verifier = localStorage.getItem('sonara_spotify_verifier')!;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ access_token: 'at', refresh_token: 'rt', expires_in: 3600 }), { status: 200 })
    );
    await adapter.handleAuthCallback('the-code', state);
    const body = new URLSearchParams(String(fetchSpy.mock.calls[0][1]!.body));
    expect(body.get('code_verifier')).toBe(verifier);
    expect(body.get('code')).toBe('the-code');
    expect(localStorage.getItem('sonara_spotify_access_token')).toBe('at');
    expect(localStorage.getItem('sonara_spotify_verifier')).toBeNull();
    expect(localStorage.getItem('sonara_spotify_state')).toBeNull();
  });
});

describe('generateRandomString', () => {
  it('uses only PKCE-safe characters and varies between calls', () => {
    const a = generateRandomString(128);
    expect(a).toMatch(/^[A-Za-z0-9\-._~]{128}$/);
    expect(generateRandomString(128)).not.toBe(a);
  });
});
