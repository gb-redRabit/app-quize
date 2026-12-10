import { isNetworkError } from './networkError';

/** Opóźnienia między próbami: serwer (np. Render) potrzebuje czasu na rozbudzenie. */
export const STARTUP_RETRY_DELAYS = [3000, 8000, 15000];

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Ponawia zadanie, gdy błąd wygląda na chwilowy problem z siecią.
 * Odpowiedzi serwera (4xx/5xx) i błędy kodu lecą od razu — bez retry.
 *
 * @param {() => Promise<unknown>} task funkcja wykonująca żądanie
 * @param {object} [options]
 * @param {number[]} [options.delays] opóźnienia kolejnych prób w ms
 * @returns {Promise<unknown>} wynik ostatniej (udanej) próby
 */
export async function retryNetwork(task, { delays = STARTUP_RETRY_DELAYS } = {}) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await task();
    } catch (error) {
      const browserOffline =
        typeof navigator !== 'undefined' && navigator.onLine === false;
      if (attempt >= delays.length || browserOffline || !isNetworkError(error)) {
        throw error;
      }
      await wait(delays[attempt]);
    }
  }
}
