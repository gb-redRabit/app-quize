import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

function createFakeIndexedDB() {
  const data = new Map();
  const storeNames = new Set();
  const transactions = [];

  const db = {
    objectStoreNames: {
      contains: (name) => storeNames.has(name),
    },
    createObjectStore: (name) => {
      storeNames.add(name);
      return { createIndex: () => {} };
    },
    transaction: (storeName) => {
      const record = { storeName, getCount: 0 };
      transactions.push(record);
      return {
        objectStore: () => ({
          get: (key) => {
            record.getCount += 1;
            const request = {};
            queueMicrotask(() => {
              request.result = data.get(key);
              request.onsuccess?.();
            });
            return request;
          },
        }),
      };
    },
  };

  return {
    data,
    transactions,
    indexedDB: {
      open: () => {
        const request = {};
        queueMicrotask(() => {
          request.result = db;
          request.onupgradeneeded?.();
          request.onsuccess?.();
        });
        return request;
      },
    },
  };
}

describe('getQuestionsByIds – duże listy ID', () => {
  let fake;

  beforeEach(() => {
    vi.resetModules();
    fake = createFakeIndexedDB();
    vi.stubGlobal('indexedDB', fake.indexedDB);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('czyta ID partiami po 500 w osobnych transakcjach i zachowuje kolejność', async () => {
    for (let index = 1; index <= 600; index += 1) {
      fake.data.set(index, { ID: index, question: `Pytanie ${index}?` });
    }
    const { getQuestionsByIds } = await import('./questionsCache');
    const ids = Array.from({ length: 600 }, (_, index) => index + 1);

    const result = await getQuestionsByIds(ids);

    expect(result).toHaveLength(600);
    expect(result[0].ID).toBe(1);
    expect(result[599].ID).toBe(600);
    const questionTransactions = fake.transactions.filter(
      (transaction) => transaction.storeName === 'questions'
    );
    expect(questionTransactions).toHaveLength(2);
    expect(questionTransactions.map((transaction) => transaction.getCount)).toEqual([500, 100]);
  });

  it('pomija brakujące ID i zwraca wyniki w kolejności wejściowej', async () => {
    fake.data.set(1, { ID: 1 });
    fake.data.set(2, { ID: 2 });
    fake.data.set(3, { ID: 3 });
    const { getQuestionsByIds } = await import('./questionsCache');

    const result = await getQuestionsByIds([3, 999, 1, 2]);

    expect(result.map((row) => row.ID)).toEqual([3, 1, 2]);
    expect(await getQuestionsByIds([])).toEqual([]);
  });
});
