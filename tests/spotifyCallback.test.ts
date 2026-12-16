// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/auth/spotify-callback/route';

async function render(query: string): Promise<string> {
  const res = await GET(new NextRequest(`http://127.0.0.1:3000/api/auth/spotify-callback?${query}`));
  return res.text();
}

describe('Spotify OAuth callback page', () => {
  it('escapes the error parameter in HTML', async () => {
    const html = await render('error=' + encodeURIComponent('<img src=x onerror=alert(1)>'));
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('cannot break out of the inline script', async () => {
    const html = await render('code=' + encodeURIComponent('</script><script>alert(1)</script>') + '&state=s');
    // Only the page's own single closing script tag may appear.
    expect(html.match(/<\/script>/g)?.length).toBe(1);
  });

  it('passes a valid code and state through to the script', async () => {
    const html = await render('code=abc123&state=xyz');
    expect(html).toContain('const code = "abc123"');
    expect(html).toContain('const state = "xyz"');
  });
});
