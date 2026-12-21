/**
 * Podsumowanie wpisu historii — bez dużych list odpowiedzi.
 * Pełne wpisy trzymamy w IndexedDB, a localStorage tylko dla szybkiego startu.
 *
 * @param {object} entry
 * @returns {object|null}
 */
export function toHistorySummary(entry) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return entry;
  const summary = { ...entry, summary: true };
  delete summary.list;
  delete summary.questionTimes;
  return summary;
}

/**
 * Czy wpis wymaga doczytania pełnych szczegółów z serwera?
 * Tak dla wpisów summary (tryb lekki) oraz dla lokalnych podsumowań bez listy,
 * gdy znamy ID sesji.
 */
export function needsHistoryDetails(entry) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false;
  if (entry.summary === true) return true;
  return !Array.isArray(entry.list) && Boolean(entry.sessionId || entry.clientId);
}

function historyKey(entry) {
  if (!entry || typeof entry !== 'object') return null;
  if (entry.sessionId) return `s:${entry.sessionId}`;
  if (entry.clientId) return `c:${entry.clientId}`;
  return null;
}

function hasFullDetails(entry) {
  return (
    entry &&
    entry.summary !== true &&
    Array.isArray(entry.list) &&
    Array.isArray(entry.questionTimes)
  );
}

/**
 * Scala świeże podsumowania z serwera z pełnymi wpisami, które mamy lokalnie
 * (IndexedDB / stan po zapisie quizu), żeby szczegóły pozostały dostępne
 * offline i nie znikały po każdym odświeżeniu historii.
 */
export function mergeHistoryWithLocalDetails(incoming, previous) {
  const incomingList = Array.isArray(incoming) ? incoming : [];
  if (!Array.isArray(previous) || previous.length === 0) return incomingList;

  const fullBySession = new Map();
  const fullByClient = new Map();
  for (const entry of previous) {
    if (!hasFullDetails(entry)) continue;
    if (entry.sessionId) fullBySession.set(`s:${entry.sessionId}`, entry);
    if (entry.clientId) fullByClient.set(`c:${entry.clientId}`, entry);
  }
  if (fullBySession.size === 0 && fullByClient.size === 0) return incomingList;

  return incomingList.map((entry) => {
    if (!entry || entry.summary !== true) return entry;
    const full =
      (entry.sessionId && fullBySession.get(`s:${entry.sessionId}`)) ||
      (entry.clientId && fullByClient.get(`c:${entry.clientId}`)) ||
      null;
    if (!full) return entry;
    return {
      ...full,
      ...entry,
      sessionId: entry.sessionId || full.sessionId,
      summary: false,
      list: full.list,
      questionTimes: full.questionTimes,
    };
  });
}

/** Klucz wpisu używany przy dopasowaniu szczegółów do listy. */
export function historyEntryKey(entry) {
  return historyKey(entry);
}
