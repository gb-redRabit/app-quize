import apiClient from '@/api';
import { getToken } from '@/utils/authStorage';
import { saveOfflineFile, getOfflineFile, deleteOfflineFile } from './offlineFiles';
import {
  enqueue,
  upsertQueueOp,
  getQueue,
  shiftQueue,
  mergeQueueOp,
  newClientId,
  queueSize,
} from '@/utils/offlineQueue';

export const MAX_OFFLINE_IMPORT_BYTES = 15 * 1024 * 1024;
/** Ten sam limit, co JSON body dla `POST /questions/import/rows` (32mb). */
export const MAX_OFFLINE_ROWS_BYTES = 32 * 1024 * 1024;

/** Klucz w IndexedDB jest liczbowy — normalizujemy ID z formularzy. */
function normalizeQuestionId(id) {
  const numeric = Number(id);
  return Number.isSafeInteger(numeric) ? numeric : id;
}

let flushing = null;
let listenersReady = false;
let retryTimer = null;
const MIN_RETRY_MS = 5 * 1000;
const MAX_RETRY_MS = 15 * 60 * 1000;
const DEFAULT_RETRY_MS = 60 * 1000;

function retryDelayMs(error) {
  const headers = error?.response?.headers;
  let raw = headers?.['retry-after'];
  if (raw == null && typeof headers?.get === 'function') {
    raw = headers.get('retry-after');
  }
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.min(MAX_RETRY_MS, Math.max(MIN_RETRY_MS, seconds * 1000));
  }
  return DEFAULT_RETRY_MS;
}

function scheduleOfflineRetry(delayMs) {
  if (typeof setTimeout !== 'function') return;
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = setTimeout(() => {
    retryTimer = null;
    flushOfflineQueue();
  }, delayMs);
}

/** Odpowiedź na pytanie (idempotentne po ID) — bezpieczne do ponowienia. */
export function queueHquestion({ id, correct, category }) {
  // Ta sama odpowiedź offline kilka razy (np. powtórki): liczy się ostatnia,
  // więc nie zaśmiecamy limitu kolejki.
  upsertQueueOp(
    'hquestion',
    { id, correct, category },
    (existing, next) => Number(existing.id) === Number(next.id)
  );
}

/** Nowe pytanie dodane offline — backend nada ID po synchronizacji. */
export function queueQuestionCreate(payload) {
  enqueue({ type: 'question-create', payload });
}

/** Edycja istniejącego pytania (po ID) wykonana offline. */
export function queueQuestionUpdate(payload) {
  enqueue({ type: 'question-update', payload });
}

/**
 * Grupowa edycja offline: jeden wpis kolejki z ID zamiast tysięcy
 * pojedynczych `question-update` (limit kolejki to 1000 pozycji).
 */
export function queueQuestionsBatchUpdate(payload) {
  const ids = Array.isArray(payload?.ids) ? payload.ids : [];
  if (ids.length === 0) throw new Error('Brak pytań do zapisania offline');
  const clean = { ids };
  if (typeof payload.category === 'string' && payload.category.trim()) {
    clean.category = payload.category;
  }
  if (typeof payload.descriptionPart1 === 'string') {
    clean.descriptionPart1 = payload.descriptionPart1;
  }
  if (typeof payload.descriptionPart2 === 'string') {
    clean.descriptionPart2 = payload.descriptionPart2;
  }
  enqueue({ type: 'questions-batch-update', payload: clean });
}

/** Usunięcie pytania wykonane offline (po ID). */
export function queueQuestionDelete(id) {
  enqueue({ type: 'question-delete', payload: { ID: id } });
}

/** Masowe oznaczenie/odznaczenie pytań offline (jeden wpis kolejki). */
export function queueQuestionsFlag({ flagged, category } = {}) {
  if (typeof flagged !== 'boolean') {
    throw new Error('Brak wartości oznaczenia offline');
  }
  const normalizedCategory =
    typeof category === 'string' && category && category !== 'all' ? category : null;
  enqueue({
    type: 'questions-flag',
    payload: { flagged, category: normalizedCategory },
  });
}

/**
 * Import Excel wykonany offline: plik trafia do IndexedDB, do kolejki tylko
 * metadane. Po powrocie sieci plik jest wysyłany jako multipart.
 */
export async function queueExcelImport(file) {
  if (!file) throw new Error('Brak pliku do importu');
  if (file.size > MAX_OFFLINE_IMPORT_BYTES) {
    throw new Error('Plik jest za duży do importu offline (limit 15 MB).');
  }
  const fileId = `import-${newClientId()}`;
  await saveOfflineFile(fileId, file, { name: file.name });
  enqueue({
    type: 'import-excel',
    payload: { fileId, name: file.name, size: file.size },
  });
  return fileId;
}

/** Wpis historii z quizu/egzaminu. `clientId` chroni przed duplikatem. */
export function queueHistory(historyItem) {
  const payload = { ...historyItem, clientId: historyItem.clientId || newClientId() };
  enqueue({ type: 'history', payload });
  return payload.clientId;
}

/**
 * Import pytań wklejonych z arkusza wykonany offline: wiersze trafiają do
 * IndexedDB (localStorage nie pomieści tysięcy wierszy), a kolejka trzyma
 * tylko metadane.
 */
export async function queueRowsImport(rows) {
  const list = Array.isArray(rows) ? rows : [];
  if (list.length === 0) throw new Error('Brak wierszy do importu');

  const payload = JSON.stringify({ rows: list });
  const size = new Blob([payload]).size;
  if (size > MAX_OFFLINE_ROWS_BYTES) {
    throw new Error('Import jest za duży do zapisania offline (limit 32 MB).');
  }

  const fileId = `rows-${newClientId()}`;
  const name = `wklejone-${list.length}-pytan.json`;
  await saveOfflineFile(fileId, new Blob([payload], { type: 'application/json' }), {
    name,
  });
  enqueue({
    type: 'import-rows',
    payload: { fileId, count: list.length, size, name },
  });
  return fileId;
}

/** Zapis grup kategorii offline — serwer dostanie ostatnią wersję po sieci. */
export function queueCategoryGroups(groups) {
  const list = Array.isArray(groups) ? groups : [];
  if (list.length === 0) throw new Error('Brak grup do zapisania');
  enqueue({ type: 'category-groups-update', payload: { groups: list } });
}

const PROFILE_UPDATE_KEYS = [
  'option',
  'avatar',
  'avatarColors',
  'hiddenCategory',
  'settings',
];

/** Zmiana profilu offline; kolejne zmiany tego samego typu są scalane. */
export function queueProfileUpdate(payload) {
  const patch = {};
  for (const key of PROFILE_UPDATE_KEYS) {
    if (payload && Object.prototype.hasOwnProperty.call(payload, key)) {
      patch[key] = payload[key];
    }
  }
  if (Object.keys(patch).length === 0) {
    throw new Error('Brak zmian profilu do zapisania');
  }

  return mergeQueueOp('profile-update', patch, (current, next) => {
    const merged = { ...current, ...next };
    if (current.settings || next.settings) {
      merged.settings = { ...(current.settings || {}), ...(next.settings || {}) };
    }
    return merged;
  });
}

/** Wyczyszczenie historii kategorii offline. */
export function queueClearCategoryHistory(category) {
  if (typeof category !== 'string') {
    throw new Error('Brak kategorii do wyczyszczenia');
  }
  enqueue({ type: 'clear-category-history', payload: { category } });
}

/** Wyczyszczenie całej historii offline (osobny typ, bo backend kończy na nim request). */
export function queueClearHistory() {
  enqueue({ type: 'clear-history', payload: { clearHistory: true } });
}

export function isOfflineQueueEmpty() {
  return queueSize() === 0;
}

/**
 * Wysyła kolejkę po kolei. Zatrzymuje się przy błędzie sieci (spróbujemy
 * później), a błędne operacje 4xx odrzuca, żeby nie blokowały kolejki.
 */
export async function flushOfflineQueue() {
  if (flushing) return flushing;

  flushing = (async () => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { skipped: true };
    }

    // Bez tokenu nie ma sensu wysyłać — poczekamy na logowanie.
    if (!getToken()) {
      return { skipped: true, reason: 'unauthenticated' };
    }

    let sent = 0;
    let questionsChanged = false;
    let userDataChanged = false;
    let conflicts = 0;
    const importsDone = [];
    const importsFailed = [];
    const questionEvents = [];
    while (true) {
      const [op] = getQueue();
      if (!op) break;

      try {
        if (op.type === 'hquestion') {
          await apiClient.silentPost('/users/hquestion', op.payload);
          userDataChanged = true;
        } else if (op.type === 'history') {
          await apiClient.silentPut('/users/update-profile', { addHistory: op.payload });
          userDataChanged = true;
        } else if (op.type === 'question-create') {
          const response = await apiClient.silentPost('/questions', op.payload);
          const createdId = response?.data?.ID ?? op.payload?.ID;
          if (createdId != null) {
            questionEvents.push({
              type: 'create',
              question: { ...op.payload, ID: normalizeQuestionId(createdId) },
            });
          }
          questionsChanged = true;
        } else if (op.type === 'question-update') {
          await apiClient.silentPut(`/questions/${op.payload.ID}`, op.payload);
          const question = { ...op.payload };
          delete question.expectedUpdatedAt;
          question.ID = normalizeQuestionId(question.ID);
          questionEvents.push({ type: 'update', question });
          questionsChanged = true;
        } else if (op.type === 'question-delete') {
          await apiClient.silentDelete(`/questions/${op.payload.ID}`);
          if (op.payload?.ID != null) {
            questionEvents.push({
              type: 'delete',
              ID: normalizeQuestionId(op.payload.ID),
            });
          }
          questionsChanged = true;
        } else if (op.type === 'questions-batch-update') {
          await apiClient.silentPut('/questions/batch', op.payload);
          questionsChanged = true;
        } else if (op.type === 'questions-flag') {
          await apiClient.silentPut('/questions/flagged', op.payload);
          questionsChanged = true;
        } else if (op.type === 'import-excel') {
          const record = await getOfflineFile(op.payload.fileId);
          if (!record) {
            // Plik zniknął z IndexedDB — nie ma czego wysłać.
            shiftQueue();
            continue;
          }
          const formData = new FormData();
          formData.append('file', record.blob, record.name || 'import.xlsx');
          const response = await apiClient.silentPost(
            '/questions/import/excel',
            formData,
            {
              headers: { 'Content-Type': 'multipart/form-data' },
              skipErrorPage: true,
              timeout: 300000,
            }
          );
          importsDone.push({ name: record.name, ...(response.data || {}) });
          await deleteOfflineFile(op.payload.fileId);
          questionsChanged = true;
        } else if (op.type === 'import-rows') {
          const record = await getOfflineFile(op.payload.fileId);
          if (!record) {
            shiftQueue();
            continue;
          }
          const text = await record.blob.text();
          let rows = [];
          try {
            const parsed = JSON.parse(text);
            rows = Array.isArray(parsed?.rows) ? parsed.rows : [];
          } catch (parseError) {
            // Uszkodzony zapis w IndexedDB — nie blokujemy kolejki.
            await deleteOfflineFile(op.payload.fileId).catch(() => {});
            shiftQueue();
            continue;
          }
          if (rows.length === 0) {
            await deleteOfflineFile(op.payload.fileId).catch(() => {});
            shiftQueue();
            continue;
          }
          const response = await apiClient.silentPost(
            '/questions/import/rows',
            { rows },
            { skipErrorPage: true, timeout: 300000 }
          );
          importsDone.push({ name: record.name, ...(response.data || {}) });
          await deleteOfflineFile(op.payload.fileId);
          questionsChanged = true;
        } else if (op.type === 'category-groups-update') {
          await apiClient.silentPut('/category-groups', {
            groups: Array.isArray(op.payload?.groups) ? op.payload.groups : [],
          });
        } else if (op.type === 'profile-update') {
          await apiClient.silentPut('/users/update-profile', op.payload);
          userDataChanged = true;
        } else if (op.type === 'clear-category-history') {
          await apiClient.silentPut('/users/clear-category', {
            category: op.payload?.category ?? '',
          });
          userDataChanged = true;
        } else if (op.type === 'clear-history') {
          await apiClient.silentPut('/users/update-profile', { clearHistory: true });
          userDataChanged = true;
        }
        shiftQueue();
        sent += 1;
      } catch (error) {
        const status = error?.response?.status;
        if (status === 409) {
          // Ktoś zmienił pytanie w międzyczasie — nie nadpisujemy nowszej wersji.
          conflicts += 1;
          console.warn('Konflikt edycji — pominięto zmianę offline:', op.type);
          shiftQueue();
          continue;
        }
        // 401/403/429 nie są trwałym błędem danych: po ponownym logowaniu,
        // zmianie uprawnień lub odczekaniu limit nie wolno tracić operacji.
        if (status === 429) {
          scheduleOfflineRetry(retryDelayMs(error));
          break;
        }
        if (status === 401 || status === 403) {
          break;
        }
        if (status && status >= 400 && status < 500) {
          // Niepoprawne dane — nie ma sensu próbować w kółko.
          console.warn('Odrzucono niepoprawną operację z kolejki offline:', op.type, status);
          if (op.type === 'import-excel' || op.type === 'import-rows') {
            const message =
              error?.response?.data?.error ||
              error?.response?.data?.message ||
              'Import został odrzucony przez serwer.';
            importsFailed.push({ name: op.payload?.name, message });
            await deleteOfflineFile(op.payload?.fileId).catch(() => {});
          }
          shiftQueue();
          continue;
        }
        // Błąd sieci/serwera — zostawiamy resztę na później.
        break;
      }
    }

    if (questionsChanged) {
      // Odśwież widoki i statystyki po zsynchronizowaniu pytań.
      try {
        apiClient.clearCache();
        // Najpierw punktowe aktualizacje cache — bez czekania na deltę.
        for (const detail of questionEvents) {
          window.dispatchEvent(new CustomEvent('questions-changed', { detail }));
        }
        // Import Excel zmienia wiele pytań naraz; pojedyncze operacje tylko
        // domykają numer wersji (delta), nie wymuszają pełnego snapshotu.
        window.dispatchEvent(
          new CustomEvent('questions-changed', {
            detail: {
              type: importsDone.length > 0 ? 'bulk' : 'sync',
              action: 'sync',
            },
          })
        );
      } catch (e) {
        // ignoruj
      }
    }

    if (userDataChanged) {
      // Serwer ma już odpowiedzi/wynik — odśwież stan, żeby UI i cache były spójne.
      try {
        apiClient.clearCache();
        window.dispatchEvent(
          new CustomEvent('user-data-synced', { detail: { sent } })
        );
      } catch (e) {
        // ignoruj
      }
    }

    if (conflicts > 0) {
      try {
        window.dispatchEvent(
          new CustomEvent('offline-conflicts', { detail: { count: conflicts } })
        );
      } catch (e) {
        // ignoruj
      }
    }

    if (importsDone.length > 0 || importsFailed.length > 0) {
      try {
        window.dispatchEvent(
          new CustomEvent('offline-import-finished', {
            detail: { done: importsDone, failed: importsFailed },
          })
        );
      } catch (e) {
        // ignoruj
      }
    }

    return { sent };
  })();

  try {
    return await flushing;
  } finally {
    flushing = null;
  }
}

/** Uruchamia automatyczne dosyłanie po powrocie sieci. */
export function initOfflineSync() {
  if (listenersReady || typeof window === 'undefined') return;
  listenersReady = true;

  window.addEventListener('online', () => {
    flushOfflineQueue();
  });

  // Na starcie aplikacji również spróbuj dosłać zaległości.
  flushOfflineQueue();
}
