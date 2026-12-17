import { mkdirSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { DEMO_UNIVERSE_DATA } from '../fixtures/testUniverseData';

/** Paths of generated fixture files, shared with the specs. */
export const FIXTURE_DIR = join(tmpdir(), 'sonara-e2e');
export const BACKUP_FILE = join(FIXTURE_DIR, 'sonara-test-library.json');
export const BAD_FILE = join(FIXTURE_DIR, 'broken.json');
export const WAV_FILE = join(FIXTURE_DIR, 'sonara-test-120bpm.wav');

/** A 30 s, 120 BPM mono WAV: kick on every beat, snare on 2 and 4, eighth-note hats, an A-minor pad. */
function writeTestWav(path: string) {
  const SR = 22050;
  const N = SR * 30;
  const data = Buffer.alloc(44 + N * 2);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let i = 0; i < N; i++) {
    const t = i / SR;
    const bt = t % 0.5;
    const kick = Math.sin(2 * Math.PI * (50 + 100 * Math.exp(-bt * 30)) * bt) * Math.exp(-bt * 9);
    const snare = Math.floor(t / 0.5) % 2 === 1 ? rnd() * Math.exp(-bt * 18) * 0.5 : 0;
    const hat = rnd() * Math.exp(-(t % 0.25) * 60) * 0.2;
    const pad = (Math.sin(2 * Math.PI * 220 * t) + Math.sin(2 * Math.PI * 261.63 * t) + Math.sin(2 * Math.PI * 329.63 * t)) * 0.06;
    const v = Math.max(-1, Math.min(1, (kick * 0.8 + snare + hat + pad) * 0.6));
    data.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  data.write('RIFF', 0);
  data.writeUInt32LE(36 + N * 2, 4);
  data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(SR, 24);
  data.writeUInt32LE(SR * 2, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36);
  data.writeUInt32LE(N * 2, 40);
  writeFileSync(path, data);
}

export default function globalSetup() {
  mkdirSync(FIXTURE_DIR, { recursive: true });
  const user = <T extends { source: string }>(list: T[]) => list.map((x) => ({ ...x, source: 'user' }));
  const d = DEMO_UNIVERSE_DATA;
  writeFileSync(
    BACKUP_FILE,
    JSON.stringify({
      app: 'SONARA',
      version: '2',
      exportedAt: new Date().toISOString(),
      data: { artists: user(d.artists), albums: user(d.albums), tracks: user(d.tracks), relationships: d.relationships, journeys: [] },
    })
  );
  writeFileSync(BAD_FILE, '{ "app": "SONARA", "data": ');
  writeTestWav(WAV_FILE);
}
