/** Parsuje JSON bez rzucania — przy uszkodzonym wpisie zwraca fallback. */
export function safeJsonParse(raw, fallback = null) {
  if (typeof raw !== 'string' || raw.length === 0) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}
