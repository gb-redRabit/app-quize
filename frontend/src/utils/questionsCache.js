/**
 * Lokalny cache pytań (IndexedDB). To replika tylko do odczytu — źródłem
 * prawdy pozostaje baza na serwerze, a świeżość pilnuje numer wersji.
 */

const DB_NAME = 'quiz-cache';
const DB_VERSION = 1;
const STORE_QUESTIONS = 'questions';
const STORE_META = 'meta';

let dbPromise = null;

function requestAsPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function openDb() {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB niedostępne'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_QUESTIONS)) {
        const store = db.createObjectStore(STORE_QUESTIONS, { keyPath: 'ID' });
        store.createIndex('byCategory', 'category', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  return dbPromise;
}

async function withStore(storeName, mode, callback) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, mode);
    const store = transaction.objectStore(storeName);
    let result;
    try {
      result = callback(store);
    } catch (error) {
      reject(error);
      return;
    }
    transaction.oncomplete = () => resolve(result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

export async function getMeta(key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE_META, 'readonly').objectStore(STORE_META).get(key);
    request.onsuccess = () => resolve(request.result ? request.result.value : null);
    request.onerror = () => reject(request.error);
  });
}

export async function setMeta(key, value) {
  return withStore(STORE_META, 'readwrite', (store) => {
    store.put({ key, value });
  });
}

export async function getCachedVersion() {
  const version = await getMeta('version');
  const updatedAt = await getMeta('updatedAt');
  if (version === null) return null;
  return { version, updatedAt };
}

export async function setCachedVersion(version, updatedAt) {
  await setMeta('version', version);
  if (updatedAt) await setMeta('updatedAt', updatedAt);
}

export async function clearQuestions() {
  return withStore(STORE_QUESTIONS, 'readwrite', (store) => {
    store.clear();
  });
}

/**
 * Zapisuje pytania porcjami, żeby nie blokować długo transakcji.
 */
export async function bulkPutQuestions(questions, chunkSize = 500) {
  const db = await openDb();
  for (let i = 0; i < questions.length; i += chunkSize) {
    const chunk = questions.slice(i, i + chunkSize);
    await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_QUESTIONS, 'readwrite');
      const store = transaction.objectStore(STORE_QUESTIONS);
      for (const question of chunk) store.put(question);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  }
}

/**
 * Zastępuje cały cache nowym snapshotem i zapisuje wersję.
 */
export async function replaceAllQuestions(questions, version, updatedAt) {
  // Najpierw unieważnij wersję: przerwany zapis snapshotu (np. zamknięcie karty
  // w trakcie 30k pytań) nie może zostawić starej wersji przy niepełnym cache.
  await setMeta('version', null);
  await clearQuestions();
  await bulkPutQuestions(questions);
  await setCachedVersion(version, updatedAt);
}

export async function applyQuestionChanges(changes, chunkSize = 500) {
  const list = (Array.isArray(changes) ? changes : []).filter(
    (change) =>
      (change?.action === 'delete' && change.ID != null) ||
      (change?.action === 'upsert' && change.question)
  );
  if (list.length === 0) return 0;

  const db = await openDb();
  for (let i = 0; i < list.length; i += chunkSize) {
    const chunk = list.slice(i, i + chunkSize);
    await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_QUESTIONS, 'readwrite');
      const store = transaction.objectStore(STORE_QUESTIONS);
      for (const change of chunk) {
        if (change.action === 'delete') {
          store.delete(Number(change.ID));
        } else {
          store.put(change.question);
        }
      }
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  }
  return list.length;
}

/**
 * Aktualizuje flagę pytania w cache bez pobierania pełnego snapshotu.
 * Zwraca liczbę zmienionych rekordów.
 */
export async function updateCachedQuestionFlags(category, flagged) {
  const db = await openDb();
  const targetFlag = Boolean(flagged);
  const filterCategory =
    typeof category === 'string' && category && category !== 'all' ? category : null;
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_QUESTIONS, 'readwrite');
    const store = transaction.objectStore(STORE_QUESTIONS);
    let updated = 0;
    const source = filterCategory ? store.index('byCategory') : store;
    const request = filterCategory
      ? source.openCursor(IDBKeyRange.only(filterCategory))
      : source.openCursor();
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      const question = cursor.value;
      if (question && question.flagged !== targetFlag) {
        cursor.update({ ...question, flagged: targetFlag });
        updated += 1;
      }
      cursor.continue();
    };
    transaction.oncomplete = () => resolve(updated);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

export async function putQuestion(question) {
  if (!question || question.ID == null) return;
  return withStore(STORE_QUESTIONS, 'readwrite', (store) => {
    store.put(question);
  });
}

export async function deleteQuestionById(id) {
  return withStore(STORE_QUESTIONS, 'readwrite', (store) => {
    store.delete(Number(id));
  });
}

export async function getQuestionById(id) {
  const db = await openDb();
  const request = db
    .transaction(STORE_QUESTIONS, 'readonly')
    .objectStore(STORE_QUESTIONS)
    .get(Number(id));
  return requestAsPromise(request);
}

export async function getQuestionsByIds(ids, chunkSize = 500) {
  const list = Array.isArray(ids) ? ids : [];
  if (list.length === 0) return [];
  const db = await openDb();
  const results = [];
  const size = Math.max(1, Number(chunkSize) || 500);
  for (let index = 0; index < list.length; index += size) {
    const chunk = list.slice(index, index + size);
    const store = db.transaction(STORE_QUESTIONS, 'readonly').objectStore(STORE_QUESTIONS);
    const chunkResults = await Promise.all(
      chunk.map((id) => requestAsPromise(store.get(Number(id))))
    );
    results.push(...chunkResults.filter(Boolean));
  }
  return results;
}

export async function getQuestionsByCategory(category) {
  const db = await openDb();
  const store = db.transaction(STORE_QUESTIONS, 'readonly').objectStore(STORE_QUESTIONS);
  return requestAsPromise(store.index('byCategory').getAll(category));
}

/** Same ID pytań z kategorii — bez wczytywania pełnych dokumentów. */
export async function getQuestionIdsByCategory(category) {
  const db = await openDb();
  const store = db.transaction(STORE_QUESTIONS, 'readonly').objectStore(STORE_QUESTIONS);
  const request =
    category === 'all'
      ? store.getAllKeys()
      : store.index('byCategory').getAllKeys(category);
  const keys = await requestAsPromise(request);
  return keys.map(Number).sort((a, b) => a - b);
}

export async function getAllQuestions() {
  const db = await openDb();
  const store = db.transaction(STORE_QUESTIONS, 'readonly').objectStore(STORE_QUESTIONS);
  return requestAsPromise(store.getAll());
}

export async function countQuestions() {
  const db = await openDb();
  const store = db.transaction(STORE_QUESTIONS, 'readonly').objectStore(STORE_QUESTIONS);
  return requestAsPromise(store.count());
}
