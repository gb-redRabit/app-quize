import { describe, it, expect } from 'vitest';
import {
  DEFAULT_MASCOT_SETTINGS,
  normalizeMascotSettings,
} from './useMascotSettings';

describe('normalizeMascotSettings', () => {
  it('zwraca domyślne ustawienia dla pustego obiektu', () => {
    expect(normalizeMascotSettings({})).toEqual(DEFAULT_MASCOT_SETTINGS);
    expect(normalizeMascotSettings()).toEqual(DEFAULT_MASCOT_SETTINGS);
  });

  it('scala częściowe ustawienia i zachowuje domyślne reakcje', () => {
    const settings = normalizeMascotSettings({
      verbosity: 'chatty',
      reactions: { peeks: false },
      appearance: { size: 'lg' },
    });
    expect(settings.verbosity).toBe('chatty');
    expect(settings.reactions.peeks).toBe(false);
    expect(settings.reactions.hints).toBe(true);
    expect(settings.appearance.size).toBe('lg');
    expect(settings.appearance.position).toBe('right');
    expect(settings.sleepAfter).toBe(2);
  });

  it('odrzuca nieznane wartości i wraca do domyślnych', () => {
    const settings = normalizeMascotSettings({
      verbosity: 'krzykliwy',
      sleepAfter: 3,
      appearance: { position: 'top', quality: 'ultra' },
    });
    expect(settings.verbosity).toBe(DEFAULT_MASCOT_SETTINGS.verbosity);
    expect(settings.sleepAfter).toBe(DEFAULT_MASCOT_SETTINGS.sleepAfter);
    expect(settings.appearance.position).toBe('right');
    expect(settings.appearance.quality).toBe('full');
  });
});
