// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    silentPut: vi.fn(),
  },
}));

vi.mock('@/services/offlineSync', () => ({
  queueCategoryGroups: vi.fn(),
}));

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  sessionStorage.clear();
});

describe('questions store — start z localStorage', () => {
  it('nie wywala się przy uszkodzonym JSON statystyk', async () => {
    localStorage.setItem('stats', '{zepsuty-json');

    const mod = await import('./questions');

    expect(mod.default.state.categories).toEqual([]);
    expect(mod.default.state.categoryCounts).toEqual({});
  });

  it('czyta kategorie i liczniki z zapisanych statystyk', async () => {
    localStorage.setItem(
      'stats',
      JSON.stringify({
        categories: [
          { name: 'Prawo', count: 5 },
          { name: 'Logika', count: 2 },
        ],
      })
    );

    const mod = await import('./questions');

    expect(mod.default.state.categories).toEqual(['Prawo', 'Logika']);
    expect(mod.default.state.categoryCounts).toEqual({ Prawo: 5, Logika: 2 });
  });
});
