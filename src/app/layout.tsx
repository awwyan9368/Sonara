import type { Metadata, Viewport } from 'next';
import { Geist, Geist_Mono, Bodoni_Moda } from 'next/font/google';
import './globals.css';

// next/font downloads these at build time and serves them from this app,
// so no request goes to a remote font service at runtime.
const sans = Geist({ subsets: ['latin'], variable: '--font-sans', display: 'swap' });
const mono = Geist_Mono({ subsets: ['latin'], variable: '--font-mono', display: 'swap' });
const display = Bodoni_Moda({
  subsets: ['latin'],
  variable: '--font-display',
  display: 'swap',
  style: ['normal', 'italic'],
});

export const metadata: Metadata = {
  title: 'SONARA — your music as a universe',
  description:
    'Explore your Spotify library as a 3D universe: taste clusters become galaxies, artists become stars, and real connections become constellations.',
};

export const viewport: Viewport = {
  themeColor: '#05060A',
  colorScheme: 'dark',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable} ${display.variable}`}>
      <body className="h-[100dvh] w-screen overflow-hidden bg-background font-sans text-text-primary">
        {children}
      </body>
    </html>
  );
}
