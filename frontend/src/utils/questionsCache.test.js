import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

function createFakeIndexedDB() {
  const data = new Map();
  const storeNames = new Set();
  const transactions = [];

  const makeCursorRequest = (tx, filterCategory) => {
    const request = {};
    const keys = [...data.keys()]
      .filter((key) => {
        if (!filterCategory) return true;
        return data.get(key)?.category === filterCategory;
      })
      .sort((a, b) => a - b);
    let index = 0;

    const emit = () => {
      if (index >= keys.length) {
        tx.oncomplete?.();
        return;
      }
      const key = keys[index];
      let current = data.get(key);
      const cursor = {
        get value() {
          return current;
        },
        update(next) {
          data.set(next.ID, next);
          current = next;
        },
        continue() {
          index += 1;
          queueMicrotask(emit);
        },
      };
      request.result = cursor;
      request.onsuccess?.();
    };
    queueMicrotask(emit);
    return request;
  };

  const db = {
    objectStoreNames: {
      contains: (name) => storeNames.has(name),
    },
    createObjectStore: (name) => {
      storeNames.add(name);
      return { createIndex: () => {} };
    },
    transaction: (storeName) => {
      const tx = {
        storeName,
        oncomplete: null,
        onerror: null,
        onabort: null,
      };
      const record = { storeName, getCount: 0 };
      transactions.push(record);
      tx.objectStore = () => {
        const store = {
          get: (key) => {
            record.getCount += 1;
            const request = {};
            queueMicrotask(() => {
              request.result = data.get(key);
              request.onsuccess?.();
            });
            return request;
          },
          openCursor: (range) =>
            makeCursorRequest(tx, range && Object.prototype.hasOwnProperty.call(range, 'value') ? range.value : null),
        };
        store.index = () => ({
          openCursor: (range) => store.openCursor(range),
        });
        return store;
      };
      return tx;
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

describe('questionsCache – duże listy i flagi', () => {
  let fake;

  beforeEach(() => {
    vi.resetModules();
    fake = createFakeIndexedDB();
    vi.stubGlobal('indexedDB', fake.indexedDB);
    vi.stubGlobal('IDBKeyRange', { only: (value) => ({ value }) });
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

  it('updateCachedQuestionFlags aktualizuje kategorię lub cały cache', async () => {
    fake.data.set(1, { ID: 1, category: 'E2E', flagged: false });
    fake.data.set(2, { ID: 2, category: 'E2E', flagged: false });
    fake.data.set(3, { ID: 3, category: 'Inna', flagged: false });
    const { updateCachedQuestionFlags } = await import('./questionsCache');

    expect(await updateCachedQuestionFlags('E2E', true)).toBe(2);
    expect(fake.data.get(1).flagged).toBe(true);
    expect(fake.data.get(2).flagged).toBe(true);
    expect(fake.data.get(3).flagged).toBe(false);
    expect(await updateCachedQuestionFlags('E2E', true)).toBe(0);

    expect(await updateCachedQuestionFlags('all', false)).toBe(2);
    expect([...fake.data.values()].every((question) => !question.flagged)).toBe(true);
    expect(await updateCachedQuestionFlags(null, true)).toBe(3);
    expect([...fake.data.values()].every((question) => question.flagged)).toBe(true);
  });
});
