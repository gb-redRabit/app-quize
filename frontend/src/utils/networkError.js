/**
 * Czy błąd wygląda na problem z siecią, a nie odpowiedź serwera lub błąd kodu.
 * Używane do decyzji „zapisz w kolejce offline” vs „pokaż błąd”.
 */
export function isNetworkError(error) {
  if (error?.response) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  return Boolean(error?.request || error?.code === 'ERR_NETWORK');
}
