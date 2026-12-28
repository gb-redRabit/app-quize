import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { apiMocks } = vi.hoisted(() => ({
  apiMocks: {
    silentPost: vi.fn(),
    silentPut: vi.fn(),
    silentDelete: vi.fn(),
    clearCache: vi.fn(),
  },
}));

vi.mock('@/api', () => ({ default: apiMocks }));
vi.mock('@/utils/authStorage', () => ({ getToken: () => 'test-token' }));
vi.mock('./offlineFiles', () => ({
  saveOfflineFile: vi.fn(),
  getOfflineFile: vi.fn(),
  deleteOfflineFile: vi.fn(),
}));

async function loadSync() {
  vi.resetModules();
  return import('./offlineSync');
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  apiMocks.silentPost.mockResolvedValue({ data: {} });
  apiMocks.silentPut.mockResolvedValue({ data: {} });
  apiMocks.silentDelete.mockResolvedValue({ data: {} });
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllTimers();
});

describe('flushOfflineQueue – limit API', () => {
  it('po 429 planuje ponowienie zgodnie z Retry-After i nie gubi operacji', async () => {
    vi.useFakeTimers();
    const { flushOfflineQueue, queueHquestion } = await loadSync();
    queueHquestion({ id: 1, correct: true, category: 'E2E' });
    apiMocks.silentPost
      .mockRejectedValueOnce({
        response: { status: 429, headers: { 'retry-after': '30' } },
      })
      .mockResolvedValue({ data: {} });

    const first = await flushOfflineQueue();
    expect(first.sent).toBe(0);
    expect(apiMocks.silentPost).toHaveBeenCalledTimes(1);
    expect(JSON.parse(localStorage.getItem('offline-queue-v1') || '[]')).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(29_000);
    expect(apiMocks.silentPost).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_000);

    expect(apiMocks.silentPost).toHaveBeenCalledTimes(2);
    expect(JSON.parse(localStorage.getItem('offline-queue-v1') || '[]')).toHaveLength(0);
  });

  it('wysyła grupową edycję jednym PUT /questions/batch', async () => {
    const { flushOfflineQueue, queueQuestionsBatchUpdate } = await loadSync();
    queueQuestionsBatchUpdate({
      ids: [1, 2, 3],
      category: 'Nowa',
      descriptionPart1: '',
      descriptionPart2: 'art. 1',
    });

    const result = await flushOfflineQueue();

    expect(apiMocks.silentPut).toHaveBeenCalledWith('/questions/batch', {
      ids: [1, 2, 3],
      category: 'Nowa',
      descriptionPart1: '',
      descriptionPart2: 'art. 1',
    });
    expect(result.sent).toBe(1);
    expect(JSON.parse(localStorage.getItem('offline-queue-v1') || '[]')).toHaveLength(0);
  });

  it('wysyła masowe oznaczenie jednym PUT /questions/flagged', async () => {
    const { flushOfflineQueue, queueQuestionsFlag } = await loadSync();
    queueQuestionsFlag({ flagged: true, category: 'E2E' });

    const result = await flushOfflineQueue();

    expect(apiMocks.silentPut).toHaveBeenCalledWith('/questions/flagged', {
      flagged: true,
      category: 'E2E',
    });
    expect(result.sent).toBe(1);
    expect(JSON.parse(localStorage.getItem('offline-queue-v1') || '[]')).toHaveLength(0);
  });
});
