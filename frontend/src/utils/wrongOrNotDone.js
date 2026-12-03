/**
 * Wyznacza pytania do powtórki: te, które nie zostały jeszcze rozwiązane
 * poprawnie (brak odpowiedzi albo odpowiedź błędna).
 *
 * @param {Array<number|string>} allIds — pełna pula pytań kategorii
 * @param {Array<{id: number|string, correct?: boolean, category?: string}>} answers
 * @param {string} category — nazwa kategorii, lista po przecinku lub 'all'
 * @returns {Array<number|string>} ID w kolejności z `allIds`
 */

/** Rozbija kategorię lub listę kategorii na tablicę nazw. */
export function parseCategoryList(value) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item || '').trim()).filter(Boolean);
  }
  return String(value || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

/** Czy odpowiedź z danej kategorii należy do wybranej kategorii/listy. */
export function matchesCategory(answerCategory, category) {
  const list = parseCategoryList(category);
  if (list.length === 0) return false;
  if (list.includes('all')) return true;
  return list.includes(answerCategory);
}

export function filterWrongOrNotDone(allIds, answers, category) {
  const mastered = new Set();

  for (const entry of answers || []) {
    if (!entry || entry.correct !== true) continue;
    if (!matchesCategory(entry.category, category)) continue;
    mastered.add(String(entry.id));
  }

  return (allIds || []).filter((id) => !mastered.has(String(id)));
}
