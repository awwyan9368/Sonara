import { NextRequest, NextResponse } from 'next/server';

/** Escape text for safe placement inside HTML element content. */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** JSON for an inline <script>: escapes `<`, so `</script>` cannot close the tag. */
function scriptJson(value: string | null): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get('code');
  const state = searchParams.get('state');
  const error = searchParams.get('error');

  const heading = error ? 'Spotify sign-in failed' : 'Connecting to SONARA…';
  const message = error ? escapeHtml(error) : 'Returning to your universe…';

  const html = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>SONARA — Spotify sign-in</title>
    <style>
      body { background:#05060A; color:#F3F4F8; font-family:system-ui,sans-serif; display:flex; align-items:center; justify-content:center; height:100vh; margin:0; }
      .card { background:#0B0D14; border:1px solid rgba(255,255,255,0.09); border-radius:12px; padding:28px 32px; text-align:center; max-width:380px; }
      h1 { font-size:16px; font-weight:600; margin:0 0 8px; }
      p { font-size:13px; color:#A0A6B5; margin:0; }
    </style>
  </head>
  <body>
    <div class="card"><h1>${heading}</h1><p>${message}</p></div>
    <script>
      const code = ${scriptJson(code)};
      const state = ${scriptJson(state)};
      const error = ${scriptJson(error)};
      if (code && state) {
        if (window.opener) {
          try { window.opener.postMessage({ type: 'SPOTIFY_AUTH_SUCCESS', code, state }, window.location.origin); } catch (e) {}
          setTimeout(() => { window.close(); }, 600);
        } else {
          window.location.href = '/?spotify_code=' + encodeURIComponent(code) + '&spotify_state=' + encodeURIComponent(state);
        }
      } else {
        setTimeout(() => { window.location.href = '/?spotify_error=' + encodeURIComponent(error || 'unknown'); }, 1500);
      }
    </script>
  </body>
</html>`;

  return new NextResponse(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
    },
  });
}
