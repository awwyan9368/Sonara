/** @type {import('next').NextConfig} */

const isDev = process.env.NODE_ENV !== 'production';

// SONARA talks only to Spotify's API; images come from Spotify's CDN; audio and
// recordings are local blobs. Inline scripts are needed by Next.js and the OAuth
// callback page; eval only in development (hot reload).
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://i.scdn.co https://*.scdn.co",
  "font-src 'self'",
  "media-src 'self' blob:",
  `connect-src 'self' https://api.spotify.com https://accounts.spotify.com${isDev ? ' ws: http://127.0.0.1:* http://localhost:*' : ''}`,
  "worker-src 'self' blob:",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self' https://accounts.spotify.com",
  "object-src 'none'",
].join('; ');

const nextConfig = {
  reactStrictMode: true,
  // End-to-end tests build into their own folder so they never clash with a running dev server.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  transpilePackages: ['three'],
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: csp },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
          // Screen/tab capture is used for Synesthesia; camera and microphone never are.
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), display-capture=(self)' },
        ],
      },
    ];
  },
};

export default nextConfig;
