/** Lokalny klucz dnia (YYYY-MM-DD) — bez przesunięcia UTC. */
export function dayKey(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Postęp dnia i seria dni nauki na podstawie lokalnej historii sesji.
 * Sesja liczy się, gdy ma co najmniej jedną poprawną lub błędną odpowiedź.
 */
export function getDailyProgress(history = [], now = new Date()) {
  const today = dayKey(now);
  const answeredByDay = new Map();

  for (const entry of history || []) {
    if (!entry) continue;
    const total = (Number(entry.correct) || 0) + (Number(entry.wrong) || 0);
    if (total <= 0) continue;
    const key = dayKey(entry.data);
    if (!key) continue;
    answeredByDay.set(key, (answeredByDay.get(key) || 0) + total);
  }

  const answered = answeredByDay.get(today) || 0;
  let streak = 0;
  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!answeredByDay.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  while (answeredByDay.has(dayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  return { answered, streak, activeToday: answered > 0 };
}

/** Najsłabsza kategoria w podsumowaniu quizu (min. 1 odpowiedź). */
export function getWeakestCategory(byCategory = {}) {
  let weakest = null;
  for (const [category, stats] of Object.entries(byCategory || {})) {
    const total = Number(stats?.total) || 0;
    if (total <= 0) continue;
    const correct = Number(stats?.correct) || 0;
    const ratio = correct / total;
    if (!weakest || ratio < weakest.ratio) {
      weakest = { category, correct, total, ratio };
    }
  }
  return weakest;
}
