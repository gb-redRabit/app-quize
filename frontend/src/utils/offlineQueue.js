/**
 * Kolejka operacji wykonanych offline (odpowiedzi i wpisy historii).
 * Trzymana w localStorage, bo jest mała i musi przetrwać reload.
 */

const STORAGE_KEY = 'offline-queue-v1';
export const MAX_ENTRIES = 1000;
export const MAX_BYTES = 3 * 1024 * 1024;

// Cache sparsowanej kolejki: każda odpowiedź offline czyta i zapisuje całą
// kolejkę, a przy flushu `shiftQueue` leci pozycja po pozycji. Porównanie
// surowego stringa wykrywa zmiany z innych kart (localStorage).
let cachedRaw = null;
let cachedEntries = null;

function invalidateCache() {
  cachedRaw = null;
  cachedEntries = null;
}

function read() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === cachedRaw && cachedEntries) return cachedEntries;
    const parsed = raw ? JSON.parse(raw) : [];
    cachedEntries = Array.isArray(parsed) ? parsed : [];
    cachedRaw = raw;
    return cachedEntries;
  } catch (e) {
    invalidateCache();
    return [];
  }
}

/**
 * Ogranicza kolejkę do limitu pozycji i rozmiaru, zachowując NAJNOWSZE wpisy.
 * Zwraca liczbę odrzuconych (najstarszych) operacji.
 */
export function trimQueue(
  entries,
  { maxEntries = MAX_ENTRIES, maxBytes = MAX_BYTES } = {}
) {
  const list = Array.isArray(entries) ? entries : [];
  if (list.length === 0) return { entries: [], dropped: 0 };

  const kept = [];
  let total = 2; // "[]"
  let dropped = 0;

  for (let i = list.length - 1; i >= 0; i -= 1) {
    const size = JSON.stringify(list[i]).length + 1;
    if (kept.length >= maxEntries || total + size > maxBytes) {
      dropped = i + 1;
      break;
    }
    kept.push(list[i]);
    total += size;
  }

  kept.reverse();
  return { entries: kept, dropped };
}

function notify(name, detail) {
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(name, { detail }));
    }
  } catch (e) {
    // ignoruj
  }
}

function write(entries) {
  try {
    const raw = JSON.stringify(entries);
    localStorage.setItem(STORAGE_KEY, raw);
    cachedRaw = raw;
    cachedEntries = entries;
    return true;
  } catch (e) {
    // Brak miejsca / tryb prywatny — zgłoś, żeby użytkownik wiedział.
    invalidateCache();
    notify('offline-queue-write-failed', { size: entries.length });
    return false;
  }
}

export function getQueue() {
  return read();
}

export function queueSize() {
  return read().length;
}

function notifyQueueChanged(size = queueSize()) {
  notify('offline-queue-changed', { size });
}

export function enqueue(op) {
  const entries = [...read()];
  entries.push({ ...op, queuedAt: Date.now() });

  const { entries: trimmed, dropped } = trimQueue(entries);
  const stored = write(trimmed);

  if (dropped > 0) {
    notify('offline-queue-overflow', { dropped, size: trimmed.length });
  }
  notifyQueueChanged(trimmed.length);
  return { ok: stored && dropped === 0, dropped };
}

/**
 * Dodaje operację, usuwając wcześniejsze wpisy tego samego typu spełniające
 * `match` (np. odpowiedź na to samo pytanie — liczy się ostatnia).
 */
export function upsertQueueOp(type, payload, match) {
  const entries = read().filter(
    (op) => !(op?.type === type && typeof match === 'function' && match(op.payload || {}, payload || {}))
  );
  entries.push({ type, payload, queuedAt: Date.now() });

  const { entries: trimmed, dropped } = trimQueue(entries);
  const stored = write(trimmed);

  if (dropped > 0) {
    notify('offline-queue-overflow', { dropped, size: trimmed.length });
  }
  notifyQueueChanged(trimmed.length);
  return { ok: stored && dropped === 0, dropped };
}

/**
 * Scalanie z ostatnią operacją tego typu (np. wiele zmian profilu offline).
 * Jeśli nie ma takiej operacji, dodaje nową. `mergePayload` dostaje
 * (staryPayload, nowyPayload) i zwraca połączony obiekt.
 */
export function mergeQueueOp(type, payload, mergePayload) {
  const entries = [...read()];
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    if (entries[index]?.type !== type) continue;

    const current = entries[index].payload || {};
    const next = payload || {};
    const merged =
      typeof mergePayload === 'function'
        ? mergePayload(current, next)
        : { ...current, ...next };

    entries[index] = { ...entries[index], payload: merged, queuedAt: Date.now() };
    const { entries: trimmed, dropped } = trimQueue(entries);
    const stored = write(trimmed);
    if (dropped > 0) {
      notify('offline-queue-overflow', { dropped, size: trimmed.length });
    }
    notifyQueueChanged(trimmed.length);
    return { ok: stored && dropped === 0, merged: true, dropped };
  }

  return enqueue({ type, payload });
}

export function shiftQueue(count = 1) {
  const entries = [...read()];
  entries.splice(0, Math.max(1, count));
  write(entries);
  notifyQueueChanged(entries.length);
}

export function clearQueue() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (e) {
    // ignoruj
  }
  cachedRaw = null;
  cachedEntries = [];
  notifyQueueChanged(0);
}

export function newClientId() {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch (e) {
    // fallback poniżej
  }
  return `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
