import type { UserPreferences } from '@/types';

export const DEFAULT_PREFERENCES: UserPreferences = {
  visualQuality: 'high',
  particleDensity: 1.0,
  bloomIntensity: 0.7,
  backgroundMotion: true,
  cameraSensitivity: 1.0,
  labelDensity: 'balanced',
  audioSensitivity: 1.2,
  defaultPreset: 'prism',
  visualIntensity: 1,
  reducedMotion: false,
  explorationMode: '3d',
  activeProvider: 'spotify',
};
