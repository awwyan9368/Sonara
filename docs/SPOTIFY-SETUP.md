# Connecting Spotify

SONARA uses the Spotify Web API with **Authorization Code + PKCE**, the flow Spotify recommends for apps without a server. There is no client secret anywhere in this project.

## 1. Create a Spotify app

1. Sign in at the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) and choose **Create app**.
2. Under **Redirect URIs**, add the address SONARA shows in Settings → Spotify. For local development that is
   `http://127.0.0.1:3000/api/auth/spotify-callback` (use the port you actually run on). Spotify accepts the loopback IP for `http`, not `localhost`.
3. For a deployment, also add `https://<your-domain>/api/auth/spotify-callback`.
4. Select **Web API** and save. Copy the **Client ID**.

## 2. Give SONARA the Client ID

Either paste it in **Settings → Spotify** (stored in this browser), or put it in `.env.local`:

```
NEXT_PUBLIC_SPOTIFY_CLIENT_ID=your_client_id
```

The Client ID is public by design for PKCE apps.

## 3. Connect

Settings → **Connect Spotify** → approve on Spotify → you return to SONARA, which maps your universe.

## Scopes requested

| Scope | Used for |
|---|---|
| `user-read-private` | Your display name on the Settings page |
| `user-top-read` | Top artists and tracks (medium and long term) |
| `user-read-recently-played` | Recently played tracks |
| `playlist-read-private` | Tracks from your first playlists |
| `user-read-playback-state`, `user-read-currently-playing` | "Spotify is playing …" context in Synesthesia |

SONARA never writes to your account.

## What Spotify does not provide (and SONARA does not fake)

- Track audio, audio features and audio analysis are not available to new apps, so Synesthesia listens to your computer's output (or a file) instead, and TasteDNA never claims sound-based similarity.
- Related-artists data is not available to new apps. Links come only from shared track credits and shared genres.
- Play counts are not available. Star size uses Spotify's global popularity, labelled as such.
- Genre lists can be empty for some artists. They then cluster only through credits, or appear as "Unconnected artists".

## Development-mode limits

A new Spotify app is in development mode: only users you add under **User Management** in the dashboard can sign in, and request rates are limited. SONARA backs off on HTTP 429 using `Retry-After`.

## Security

- The PKCE verifier never leaves the browser. `state` is a random 32-character value; the callback is accepted only if it matches the one saved before the redirect, and both are discarded after one use.
- Tokens are kept in `localStorage` and refreshed automatically. **Disconnect** removes them; **Delete everything** removes them and all local data.

## Troubleshooting

| Message | Fix |
|---|---|
| `INVALID_CLIENT: Invalid redirect URI` | The dashboard Redirect URI must match Settings exactly (scheme, 127.0.0.1, port, path). |
| "This sign-in did not start here or has expired" | Start again with Connect Spotify, from the same address you will return to. |
| "Spotify refused the sign-in (400)" | Usually a Client ID or Redirect URI mismatch, or the user is not in User Management. |
| "Spotify returned no artists" | The account has no listening history yet. Listen for a while, then Sync. |
