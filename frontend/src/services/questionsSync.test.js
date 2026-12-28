import { describe, it, expect, vi, beforeEach } from 'vitest';

const { apiGet, cacheMocks } = vi.hoisted(() => ({
  apiGet: vi.fn(),
  cacheMocks: {
    getCachedVersion: vi.fn(),
    replaceAllQuestions: vi.fn(),
    putQuestion: vi.fn(),
    deleteQuestionById: vi.fn(),
    applyQuestionChanges: vi.fn(),
    updateCachedQuestionFlags: vi.fn(),
    setCachedVersion: vi.fn(),
    getQuestionsByIds: vi.fn(),
    getQuestionsByCategory: vi.fn(),
    getAllQuestions: vi.fn(),
    countQuestions: vi.fn(),
  },
}));

vi.mock('@/api', () => ({ default: { get: apiGet } }));
vi.mock('@/utils/authStorage', () => ({ getToken: () => 'test-token' }));
vi.mock('@/utils/questionsCache', () => cacheMocks);

async function loadSync() {
  vi.resetModules();
  return import('./questionsSync');
}

function respondVersion(version = 3) {
  apiGet.mockImplementation(async (url) => {
    if (url === '/questions/version') {
      return { data: { version, count: 10, updatedAt: '2026-11-26T10:00:00.000Z' } };
    }
    if (url.startsWith('/questions/changes')) {
      return {
        data: {
          version,
          updatedAt: '2026-11-26T10:00:00.000Z',
          full: false,
          changes: [
            { action: 'upsert', ID: 2, question: { ID: 2, question: 'Zmienione?' } },
            { action: 'delete', ID: 5 },
          ],
          hasMore: false,
          lastVersion: version,
        },
      };
    }
    return { data: {} };
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  cacheMocks.getCachedVersion.mockResolvedValue({ version: 1 });
  cacheMocks.replaceAllQuestions.mockResolvedValue();
  cacheMocks.putQuestion.mockResolvedValue();
  cacheMocks.deleteQuestionById.mockResolvedValue();
  cacheMocks.applyQuestionChanges.mockResolvedValue(2);
  cacheMocks.updateCachedQuestionFlags.mockResolvedValue(2);
  cacheMocks.setCachedVersion.mockResolvedValue();
});

describe('ensureQuestionsCache — synchronizacja przyrostowa', () => {
  it('dedupuje równoległe sprawdzenia wersji (stopka + synchronizacja)', async () => {
    apiGet.mockResolvedValue({
      data: { version: 7, count: 10, updatedAt: '2026-11-27T10:00:00.000Z' },
    });
    const { fetchDbVersion } = await loadSync();

    const [first, second] = await Promise.all([fetchDbVersion(), fetchDbVersion()]);

    expect(apiGet).toHaveBeenCalledTimes(1);
    expect(first.version).toBe(7);
    expect(second.version).toBe(7);
    expect(localStorage.getItem('quiz-db-version')).toContain('"version":7');
  });

  it('stosuje deltę bez pobierania pełnego snapshotu', async () => {
    respondVersion(3);
    const { ensureQuestionsCache } = await loadSync();

    const result = await ensureQuestionsCache({ force: true });

    expect(result.delta).toBe(true);
    expect(cacheMocks.applyQuestionChanges).toHaveBeenCalledWith([
      { action: 'upsert', ID: 2, question: { ID: 2, question: 'Zmienione?' } },
      { action: 'delete', ID: 5 },
    ]);
    expect(cacheMocks.putQuestion).not.toHaveBeenCalled();
    expect(cacheMocks.deleteQuestionById).not.toHaveBeenCalled();
    expect(cacheMocks.replaceAllQuestions).not.toHaveBeenCalled();
    expect(cacheMocks.setCachedVersion).toHaveBeenCalledWith(3, '2026-11-26T10:00:00.000Z');
    expect(apiGet).not.toHaveBeenCalledWith('/questions/snapshot', expect.anything());
  });

  it('stosuje kolejne strony delty w osobnych partiach IDB', async () => {
    let page = 0;
    apiGet.mockImplementation(async (url) => {
      if (url === '/questions/version') {
        return {
          data: { version: 5, count: 10, updatedAt: '2026-11-26T10:00:00.000Z' },
        };
      }
      if (url.startsWith('/questions/changes')) {
        page += 1;
        if (page === 1) {
          return {
            data: {
              version: 5,
              updatedAt: '2026-11-26T10:00:00.000Z',
              full: false,
              changes: [{ action: 'delete', ID: 1 }],
              hasMore: true,
              lastVersion: 4,
            },
          };
        }
        return {
          data: {
            version: 5,
            updatedAt: '2026-11-26T10:00:00.000Z',
            full: false,
            changes: [{ action: 'upsert', ID: 2, question: { ID: 2 } }],
            hasMore: false,
            lastVersion: 5,
          },
        };
      }
      return { data: {} };
    });
    cacheMocks.applyQuestionChanges.mockResolvedValueOnce(1).mockResolvedValueOnce(1);
    const { ensureQuestionsCache } = await loadSync();

    const result = await ensureQuestionsCache({ force: true });

    expect(result.delta).toBe(true);
    expect(result.version).toBe(5);
    expect(cacheMocks.applyQuestionChanges).toHaveBeenCalledTimes(2);
    expect(cacheMocks.applyQuestionChanges.mock.calls[0][0]).toEqual([
      { action: 'delete', ID: 1 },
    ]);
    expect(cacheMocks.applyQuestionChanges.mock.calls[1][0]).toEqual([
      { action: 'upsert', ID: 2, question: { ID: 2 } },
    ]);
    expect(apiGet).toHaveBeenCalledWith('/questions/changes?since=4&limit=500', expect.anything());
  });

  it('pobiera pełny snapshot, gdy serwer zgłosi lukę w logu zmian', async () => {
    apiGet.mockImplementation(async (url) => {
      if (url === '/questions/version') {
        return { data: { version: 5, count: 10, updatedAt: '2026-11-26T10:00:00.000Z' } };
      }
      if (url.startsWith('/questions/changes')) {
        return { data: { version: 5, full: true, changes: [] } };
      }
      if (url === '/questions/snapshot') {
        return {
          data: {
            version: 5,
            updatedAt: '2026-11-26T10:00:00.000Z',
            questions: [{ ID: 1 }, { ID: 2 }],
          },
        };
      }
      return { data: {} };
    });
    const { ensureQuestionsCache } = await loadSync();

    const result = await ensureQuestionsCache({ force: true });

    expect(result.delta).toBeUndefined();
    expect(cacheMocks.replaceAllQuestions).toHaveBeenCalledWith(
      [{ ID: 1 }, { ID: 2 }],
      5,
      '2026-11-26T10:00:00.000Z'
    );
  });

  it('po błędzie snapshotu ponawia próbę po 30 s i używa timeoutu 120 s', async () => {
    const now = 1_000_000_000;
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(now);
    let failSnapshot = true;
    apiGet.mockImplementation(async (url) => {
      if (url === '/questions/version') {
        return { data: { version: 9, count: 1, updatedAt: '2026-11-26T10:00:00.000Z' } };
      }
      if (url.startsWith('/questions/changes')) {
        return { data: { version: 9, full: true, changes: [] } };
      }
      if (url === '/questions/snapshot') {
        if (failSnapshot) throw new Error('timeout');
        return {
          data: {
            version: 9,
            updatedAt: '2026-11-26T10:00:00.000Z',
            questions: [{ ID: 1 }],
          },
        };
      }
      return { data: {} };
    });

    try {
      const { ensureQuestionsCache } = await loadSync();
      const first = await ensureQuestionsCache();
      expect(first.error).toBeTruthy();
      const snapshotCall = apiGet.mock.calls.find(([url]) => url === '/questions/snapshot');
      expect(snapshotCall[1].timeout).toBe(120000);

      nowSpy.mockReturnValue(now + 10_000);
      const throttled = await ensureQuestionsCache();
      expect(throttled.skipped).toBe(true);

      failSnapshot = false;
      nowSpy.mockReturnValue(now + 31_000);
      const retried = await ensureQuestionsCache();
      expect(retried.updated).toBe(true);
      expect(cacheMocks.replaceAllQuestions).toHaveBeenCalledWith(
        [{ ID: 1 }],
        9,
        '2026-11-26T10:00:00.000Z'
      );
    } finally {
      nowSpy.mockRestore();
    }
  });

  it('nie pobiera niczego, gdy wersje są równe', async () => {
    cacheMocks.getCachedVersion.mockResolvedValue({ version: 5 });
    apiGet.mockResolvedValue({
      data: { version: 5, count: 10, updatedAt: '2026-11-26T10:00:00.000Z' },
    });
    const { ensureQuestionsCache } = await loadSync();

    const result = await ensureQuestionsCache({ force: true });

    expect(result.upToDate).toBe(true);
    expect(apiGet).toHaveBeenCalledTimes(1);
    expect(cacheMocks.replaceAllQuestions).not.toHaveBeenCalled();
    expect(cacheMocks.putQuestion).not.toHaveBeenCalled();
  });
});

describe('handleQuestionsEvent – masowe flagi', () => {
  it('aktualizuje flagi w cache i wersję bez pobierania snapshotu', async () => {
    const { handleQuestionsEvent } = await loadSync();
    localStorage.setItem(
      'quiz-db-version',
      JSON.stringify({ version: 5, count: 10, updatedAt: '2026-11-26T10:00:00.000Z' })
    );

    await handleQuestionsEvent({
      type: 'bulk',
      action: 'flag',
      flagged: true,
      category: 'E2E',
      version: 7,
    });

    expect(cacheMocks.updateCachedQuestionFlags).toHaveBeenCalledWith('E2E', true);
    expect(cacheMocks.setCachedVersion).toHaveBeenCalledWith(7, expect.any(String));
    expect(apiGet).not.toHaveBeenCalled();
    expect(
      JSON.parse(localStorage.getItem('quiz-db-version')).version
    ).toBe(7);
  });

  it('przy pustym cache nie podnosi wersji bez pobrania snapshotu', async () => {
    vi.useFakeTimers();
    try {
      cacheMocks.getCachedVersion.mockResolvedValue(null);
      const { handleQuestionsEvent } = await loadSync();

      await handleQuestionsEvent({
        type: 'bulk',
        action: 'flag',
        flagged: true,
        category: 'E2E',
        version: 7,
      });

      expect(cacheMocks.updateCachedQuestionFlags).not.toHaveBeenCalled();
      expect(cacheMocks.setCachedVersion).not.toHaveBeenCalled();
      expect(localStorage.getItem('quiz-db-version')).toBeNull();
    } finally {
      vi.clearAllTimers();
      vi.useRealTimers();
    }
  });
});

describe('getCachedQuestionsForCategory – cache kategorii', () => {
  it('dla all czyta wszystkie pytania, dla kategorii indeks byCategory', async () => {
    cacheMocks.getAllQuestions.mockResolvedValue([{ ID: 1 }, { ID: 2 }]);
    cacheMocks.getQuestionsByCategory.mockResolvedValue([{ ID: 2 }]);
    const { getCachedQuestionsForCategory } = await loadSync();

    expect(await getCachedQuestionsForCategory('all')).toEqual([{ ID: 1 }, { ID: 2 }]);
    expect(cacheMocks.getAllQuestions).toHaveBeenCalledTimes(1);
    expect(cacheMocks.getQuestionsByCategory).not.toHaveBeenCalled();

    expect(await getCachedQuestionsForCategory('E2E')).toEqual([{ ID: 2 }]);
    expect(cacheMocks.getQuestionsByCategory).toHaveBeenCalledWith('E2E');
  });

  it('przy błędzie IndexedDB zwraca pustą tablicę', async () => {
    cacheMocks.getAllQuestions.mockRejectedValue(new Error('idb fail'));
    const { getCachedQuestionsForCategory } = await loadSync();

    expect(await getCachedQuestionsForCategory('all')).toEqual([]);
  });
});

describe('fetchQuestionsByIds — duże listy', () => {
  it('dzieli ID na paczki po 500 i zachowuje kolejność', async () => {
    const ids = Array.from({ length: 1205 }, (_, index) => index + 1);
    apiGet.mockImplementation(async (url, config) => {
      const requested = String(config.params.ids).split(',');
      return {
        data: {
          questions: requested.map((id) => ({ ID: Number(id), question: `P${id}` })),
        },
      };
    });
    const { fetchQuestionsByIds } = await loadSync();

    const result = await fetchQuestionsByIds(ids);

    expect(apiGet).toHaveBeenCalledTimes(3);
    expect(apiGet.mock.calls.map((call) => call[1].params.ids.split(',').length)).toEqual([
      500, 500, 205,
    ]);
    expect(result).toHaveLength(1205);
    expect(result[0].ID).toBe(1);
    expect(result[1204].ID).toBe(1205);
  });

  it('ogranicza współbieżność pobierania paczek ID', async () => {
    const ids = Array.from({ length: 2500 }, (_, index) => index + 1);
    let active = 0;
    let maxActive = 0;
    apiGet.mockImplementation(async (url, config) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active -= 1;
      const requested = String(config.params.ids).split(',');
      return {
        data: {
          questions: requested.map((id) => ({ ID: Number(id) })),
        },
      };
    });
    const { fetchQuestionsByIds } = await loadSync();

    const result = await fetchQuestionsByIds(ids, { concurrency: 2 });

    expect(apiGet).toHaveBeenCalledTimes(5);
    expect(maxActive).toBeLessThanOrEqual(2);
    expect(result).toHaveLength(2500);
    expect(result.map((q) => q.ID)).toEqual(ids);
  });

  it('deduplikuje ID i pomija puste wartości', async () => {
    apiGet.mockImplementation(async (url, config) => {
      const requested = String(config.params.ids).split(',');
      return { data: { questions: requested.map((id) => ({ ID: Number(id) })) } };
    });
    const { fetchQuestionsByIds } = await loadSync();

    const result = await fetchQuestionsByIds(['1', 2, '2', '', null, 3]);

    expect(apiGet).toHaveBeenCalledTimes(1);
    expect(apiGet.mock.calls[0][1].params.ids).toBe('1,2,3');
    expect(result.map((q) => q.ID)).toEqual([1, 2, 3]);
  });

  it('zwraca pustą tablicę bez wywołania API', async () => {
    const { fetchQuestionsByIds } = await loadSync();
    expect(await fetchQuestionsByIds([])).toEqual([]);
    expect(apiGet).not.toHaveBeenCalled();
  });
});
