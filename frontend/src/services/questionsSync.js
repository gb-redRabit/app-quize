import apiClient from '@/api';
import { getToken } from '@/utils/authStorage';
import {
  getCachedVersion,
  replaceAllQuestions,
  putQuestion,
  deleteQuestionById,
  applyQuestionChanges,
  updateCachedQuestionFlags,
  setCachedVersion,
  getQuestionsByIds as cacheGetByIds,
  getQuestionsByCategory as cacheGetByCategory,
  getQuestionIdsByCategory as cacheGetIdsByCategory,
  getAllQuestions as cacheGetAll,
  countQuestions,
} from '@/utils/questionsCache';

const VERSION_STORAGE_KEY = 'quiz-db-version';
const MIN_CHECK_INTERVAL_MS = 5 * 60 * 1000;
const FAILURE_RETRY_MS = 30 * 1000;
const SNAPSHOT_TIMEOUT_MS = 120 * 1000;

let inFlightSync = null;
let lastCheckAt = 0;
let bulkSyncTimer = null;
let versionRequest = null;
let lastVersionAt = 0;

function readStoredVersion() {
  try {
    const raw = localStorage.getItem(VERSION_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function storeVersion(info) {
  try {
    localStorage.setItem(VERSION_STORAGE_KEY, JSON.stringify({ ...info, fetchedAt: Date.now() }));
  } catch (e) {
    // Brak dostępu do localStorage — pomijamy.
  }
}

/** Ostatnio znana wersja bazy — do natychmiastowego pokazania w stopce. */
export function getKnownDbVersion() {
  return readStoredVersion();
}

/** Pobiera wersję z serwera (publiczny endpoint) i zapamiętuje ją lokalnie. */
export async function fetchDbVersion({ force = false } = {}) {
  // Współdzielony request: stopka i synchronizacja nie pytają dwa razy.
  if (!force && versionRequest) return versionRequest;
  if (!force && Date.now() - lastVersionAt < 30 * 1000) {
    const stored = readStoredVersion();
    if (stored) return stored;
  }

  versionRequest = apiClient
    .get('/questions/version', { silent: true, noCache: true })
    .then((res) => {
      const info = {
        version: res.data?.version ?? null,
        count: res.data?.count ?? null,
        updatedAt: res.data?.updatedAt || null,
      };
      storeVersion(info);
      lastVersionAt = Date.now();
      return info;
    })
    .finally(() => {
      versionRequest = null;
    });

  return versionRequest;
}

/**
 * Dociąga pełny snapshot pytań, jeśli wersja na serwerze różni się od lokalnej.
 * Bezpieczne do wywoływania często — sprawdzenie wersji jest tanie i
 * ograniczone do raz na 5 minut (chyba że `force`).
 */
export async function ensureQuestionsCache({ force = false } = {}) {
  if (inFlightSync) return inFlightSync;

  // Snapshot wymaga tokenu — bez logowania nie ma czego synchronizować.
  if (!getToken()) {
    return { skipped: true, reason: 'unauthenticated' };
  }

  // Sprawdzenie throttlingu musi być POZA async IIFE: synchroniczny return
  // wewnątrz uruchamiał `finally` przed przypisaniem `inFlightSync` i zostawiał
  // w nim już rozwiązane `{ skipped: true }` na zawsze.
  if (!force && Date.now() - lastCheckAt < MIN_CHECK_INTERVAL_MS) {
    return { skipped: true };
  }

  inFlightSync = (async () => {
    try {
      const local = await getCachedVersion().catch(() => null);
      const server = await fetchDbVersion({ force });

      if (
        local &&
        local.version != null &&
        server.version != null &&
        Number(local.version) === Number(server.version)
      ) {
        lastCheckAt = Date.now();
        return { upToDate: true, version: server.version };
      }

      // Delta sync: pobierz tylko zmiany od lokalnej wersji (zamiast ~5 MB snapshotu).
      const localVersion = local?.version != null ? Number(local.version) : null;
      if (
        localVersion != null &&
        localVersion > 0 &&
        server.version != null &&
        localVersion < Number(server.version)
      ) {
        try {
          let since = localVersion;
          let guard = 0;
          let appliedAny = false;

          while (guard < 20) {
            guard += 1;
            const res = await apiClient.get(`/questions/changes?since=${since}&limit=500`, {
              silent: true,
              noCache: true,
            });
            const data = res.data || {};

            if (data.full) break; // log zmian nie pokrywa zakresu → pełny snapshot

            const changes = Array.isArray(data.changes) ? data.changes : [];
            // Jedna transakcja IDB na partię zmian zamiast transakcji na rekord.
            const applied = await applyQuestionChanges(changes);
            if (applied > 0) appliedAny = true;

            if (data.hasMore) {
              since = Number(data.lastVersion) || since;
              continue;
            }

            const finalVersion = data.version ?? server.version;
            const finalUpdatedAt = data.updatedAt || server.updatedAt;
            await setCachedVersion(finalVersion, finalUpdatedAt);
            storeVersion({
              version: finalVersion,
              count: server.count,
              updatedAt: finalUpdatedAt,
            });
            lastCheckAt = Date.now();

            return {
              updated: appliedAny,
              delta: true,
              version: finalVersion,
            };
          }
        } catch (deltaError) {
          console.warn(
            'Synchronizacja przyrostowa nie powiodła się — pełny snapshot:',
            deltaError?.message || deltaError
          );
        }
      }

      const res = await apiClient.get('/questions/snapshot', {
        silent: true,
        noCache: true,
        timeout: SNAPSHOT_TIMEOUT_MS,
      });
      const data = res.data || {};
      if (!Array.isArray(data.questions)) {
        throw new Error('Niepoprawny format snapshotu');
      }

      await replaceAllQuestions(data.questions, data.version, data.updatedAt);
      storeVersion({
        version: data.version,
        count: data.questions.length,
        updatedAt: data.updatedAt,
      });
      lastCheckAt = Date.now();

      return { updated: true, version: data.version, count: data.questions.length };
    } catch (error) {
      // Po błędzie (np. timeout 22 MB snapshotu przy 30k pytań) ponawiamy
      // szybciej niż po pełnych 5 minutach, ale bez pętli co żądanie.
      lastCheckAt = Date.now() - MIN_CHECK_INTERVAL_MS + FAILURE_RETRY_MS;
      console.warn('Synchronizacja cache pytań nie powiodła się:', error?.message || error);
      return { error };
    } finally {
      inFlightSync = null;
    }
  })();

  return inFlightSync;
}

/** Reakcja na zdarzenie SSE — aktualizuje pojedyncze rekordy bez pełnego pobierania. */
export async function handleQuestionsEvent(detail = {}) {
  const type = detail.type;

  try {
    if ((type === 'update' || type === 'create') && detail.question) {
      await putQuestion(detail.question);
      if (detail.version != null) await setCachedVersion(detail.version, new Date().toISOString());
      return;
    }

    if (type === 'delete' && detail.ID != null) {
      await deleteQuestionById(detail.ID);
      if (detail.version != null) await setCachedVersion(detail.version, new Date().toISOString());
      return;
    }

    if (type === 'sync') {
      // Po wysłaniu kolejki offline cache jest już łatany punktowo — tutaj
      // tylko domykamy numer wersji (delta), bez pełnego snapshotu.
      ensureQuestionsCache({ force: true });
      return;
    }

    if (
      type === 'bulk' &&
      detail.action === 'flag' &&
      detail.version != null
    ) {
      const cachedVersion = await getCachedVersion().catch(() => null);
      if (
        cachedVersion &&
        cachedVersion.version != null &&
        Number(detail.version) >= Number(cachedVersion.version)
      ) {
        try {
          await updateCachedQuestionFlags(detail.category || 'all', Boolean(detail.flagged));
          const updatedAt = detail.updatedAt || new Date().toISOString();
          await setCachedVersion(detail.version, updatedAt);
          const known = readStoredVersion() || {};
          storeVersion({
            version: detail.version,
            count: known.count ?? null,
            updatedAt,
          });
          return;
        } catch (error) {
          console.warn(
            'Nie udało się zaktualizować flag w cache pytań:',
            error?.message || error
          );
        }
      }
    }

    if (type === 'bulk') {
      // Import/czyszczenie/usunięcie kategorii — pełne odświeżenie w tle.
      clearTimeout(bulkSyncTimer);
      bulkSyncTimer = setTimeout(() => {
        ensureQuestionsCache({ force: true });
      }, 1500);
    }
  } catch (error) {
    console.warn('Aktualizacja cache pytań nie powiodła się:', error?.message || error);
  }
}

// --- Odczyty dla widoków (z fallbackiem do API po stronie wywołującego) ---

export async function getCachedQuestionsByIds(ids) {
  try {
    const questions = await cacheGetByIds(ids);
    return questions;
  } catch (e) {
    return [];
  }
}

/**
 * Pobiera pytania po ID w paczkach. Backend odrzuca listy >1000 ID, a duże
 * kategorie potrafią mieć ich ponad 1500. Zachowujemy kolejność wejściową.
 */
export async function fetchQuestionsByIds(ids, { chunkSize = 500, concurrency = 4 } = {}) {
  const unique = [];
  const seen = new Set();
  for (const raw of Array.isArray(ids) ? ids : []) {
    const id = String(raw ?? '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    unique.push(id);
  }
  if (unique.length === 0) return [];

  const size = Math.min(1000, Math.max(1, Number(chunkSize) || 500));
  const chunks = [];
  for (let index = 0; index < unique.length; index += size) {
    chunks.push(unique.slice(index, index + size));
  }

  // Przy 30k ID to 60 paczek — ograniczamy współbieżność, żeby nie wysłać
  // kilkudziesięciu żądań naraz (limit API i łącza na telefonie).
  const responses = new Array(chunks.length);
  let cursor = 0;
  const workerCount = Math.min(chunks.length, Math.max(1, Number(concurrency) || 1));
  const worker = async () => {
    while (cursor < chunks.length) {
      const index = cursor;
      cursor += 1;
      responses[index] = await apiClient.get('/questions', {
        params: { ids: chunks[index].join(',') },
        noCache: true,
      });
    }
  };
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  const byId = new Map();
  for (const response of responses) {
    const questions = response?.data?.questions || [];
    for (const question of questions) {
      if (question?.ID == null) continue;
      byId.set(String(question.ID), question);
    }
  }

  return unique.map((id) => byId.get(id)).filter(Boolean);
}

export async function getCachedQuestionsByCategory(category) {
  try {
    return await cacheGetByCategory(category);
  } catch (e) {
    return [];
  }
}

/** Pytania z kategorii `all` (wszystkie) albo konkretnej kategorii z IndexedDB. */
export async function getCachedQuestionsForCategory(category) {
  if (!category || category === 'all') return getAllCachedQuestions();
  return getCachedQuestionsByCategory(category);
}

/** ID pytań z kategorii prosto z IndexedDB (offline, bez sieci). */
export async function getCachedQuestionIdsByCategory(category) {
  try {
    return await cacheGetIdsByCategory(category);
  } catch (e) {
    return [];
  }
}

export async function getAllCachedQuestions() {
  try {
    return await cacheGetAll();
  } catch (e) {
    return [];
  }
}

export async function getCachedQuestionCount() {
  try {
    return await countQuestions();
  } catch (e) {
    return 0;
  }
}
