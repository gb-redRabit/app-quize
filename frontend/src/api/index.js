import axios from 'axios';
import { getToken, clearSession } from '@/utils/authStorage';
import { getUiAlert, getUiLoader } from '@/services/uiBridge';
import { clearQueue } from '@/utils/offlineQueue';
import { clearOfflineFiles } from '@/services/offlineFiles';
import { clearSavedQuizProgress } from '@/utils/quizProgress';

/**
 * Konfigurowalna instancja klienta API z zaawansowanym cachowaniem i obsługą błędów
 */
const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'https://app-quize.onrender.com/api',
  // baseURL: 'http://localhost:3000/api',
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 15000,
});

// System cachowania z różnymi czasami TTL
const cache = new Map();
const inflight = new Map();
const MAX_CACHE_ENTRIES = 200;

/** Wstawia do cache i usuwa najstarszy wpis po przekroczeniu limitu. */
const setCachedResponse = (key, value) => {
  if (cache.size >= MAX_CACHE_ENTRIES && !cache.has(key)) {
    const oldestKey = cache.keys().next().value;
    cache.delete(oldestKey);
  }
  cache.set(key, value);
};

// Konfiguracja czasów TTL (w ms) dla różnych endpointów
const cacheTTLConfig = {
  '/stats': 5 * 60 * 1000, // 5 minut dla statystyk
  '/questions': 10 * 60 * 1000, // 10 minut dla pytań
  '/users/hquestion': 2 * 60 * 1000, // 2 minuty dla historii
  default: 1 * 60 * 1000, // domyślnie 1 minuta
};

/**
 * Znajduje odpowiedni TTL dla danego URL
 * @param {string} url - URL zapytania
 * @return {number} Czas TTL w ms
 */
const findTTLForUrl = (url) => {
  // Szybsze i bardziej optymalne wyszukiwanie
  for (const key in cacheTTLConfig) {
    if (key !== 'default' && url.includes(key)) {
      return cacheTTLConfig[key];
    }
  }
  return cacheTTLConfig.default;
};

// Przechowaj oryginalne metody API
const originalMethods = {
  get: apiClient.get,
  post: apiClient.post,
  put: apiClient.put,
  delete: apiClient.delete,
  patch: apiClient.patch,
};

/**
 * Usprawniony mechanizm GET z cachowaniem
 */
apiClient.get = function (url, config = {}) {
  const cacheKey = url + (config.params ? JSON.stringify(config.params) : '');
  const useCache = !config.noCache && import.meta.env.PROD;

  // Sprawdź cache (tylko produkcja)
  if (useCache) {
    const cachedResponse = cache.get(cacheKey);
    const ttl = findTTLForUrl(url);
    if (cachedResponse && Date.now() - cachedResponse.timestamp < ttl) {
      return Promise.resolve(cachedResponse.data);
    }
  }

  // Deduplikacja równoległych identycznych zapytań (np. 3× /users/me na starcie)
  if (!config.noCache && inflight.has(cacheKey)) {
    return inflight.get(cacheKey);
  }

  const request = originalMethods
    .get(url, config)
    .then((response) => {
      if (useCache) {
        setCachedResponse(cacheKey, {
          data: response,
          timestamp: Date.now(),
        });
      }
      return response;
    })
    .finally(() => {
      inflight.delete(cacheKey);
    });

  if (!config.noCache) {
    inflight.set(cacheKey, request);
  }

  return request;
};

/**
 * Uzyskuje dostęp do komponentu loadera (rejestrowany przez App.vue).
 */
const getLoader = () => getUiLoader();

/**
 * Uzyskuje dostęp do systemu alertów (rejestrowany przez App.vue).
 */
const getAlerter = () => getUiAlert();

/**
 * Pokazuje alert z automatycznym zamknięciem
 * @param {string} type - Typ alertu (success, error, warning, info)
 * @param {string} message - Treść alertu
 * @param {number} duration - Czas wyświetlania w ms (opcjonalny)
 */
const showAlert = (type, message, duration = 3000) => {
  const alert = getAlerter();
  if (alert) {
    alert(type, message, duration);
  } else {
    console[type === 'error' ? 'error' : 'log'](type, message);
  }
};

/**
 * Obsługa tokenów uwierzytelniania
 */
const tokenManager = {
  getToken: () => getToken(),

  removeToken: () => {
    clearSession();
  },

  handleSessionExpired: () => {
    tokenManager.removeToken();
    // Na wspólnym urządzeniu dane poprzedniego konta nie mogą przejść dalej:
    // kolejka offline wysłałaby jego operacje na nowe konto, a quiz-progress
    // pokazałby jego pytania i odpowiedzi.
    clearQueue();
    clearSavedQuizProgress();
    clearOfflineFiles().catch(() => {});
    showAlert('warning', 'Twoja sesja wygasła. Zaloguj się ponownie.', 5000);

    // Przekieruj do strony logowania tylko jeśli nie jesteśmy już na niej
    if (window.location.pathname !== '/login') {
      window.location.href = '/login';
    }
  },
};

function setAuthHeader(headers, token) {
  if (!headers) return;
  const value = `Bearer ${token}`;
  // Axios 1.x używa instancji AxiosHeaders; starsze wersje — zwykłego obiektu.
  if (typeof headers.set === 'function') headers.set('Authorization', value);
  else headers.Authorization = value;
}

// Interceptor dla zapytań - dodaje token i obsługuje loader
let activeRequests = 0;

function beginRequest(config) {
  if (config?.silent) return;
  config._loaderTracked = true;
  activeRequests += 1;
  const loader = getLoader();
  if (!loader) return;
  if (config.loaderMessage && typeof loader.showWithMessage === 'function') {
    loader.showWithMessage(config.loaderMessage);
  } else {
    loader.show();
  }
}

function endRequest(config) {
  if (!config?._loaderTracked) return;
  config._loaderTracked = false;
  activeRequests = Math.max(0, activeRequests - 1);
  if (activeRequests === 0) {
    const loader = getLoader();
    if (loader) loader.hide();
  }
}

apiClient.interceptors.request.use(
  (config) => {
    // Gdy przeglądarka wie, że jest offline, nie ma sensu wysyłać żądań:
    // kończymy je od razu błędem sieciowym (komponenty mają fallback/kolejkę).
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const error = new Error('Offline');
      error.config = config;
      error.isOffline = true;
      return Promise.reject(error);
    }

    beginRequest(config);

    // Dodaj token uwierzytelniania jeśli istnieje
    const token = tokenManager.getToken();
    if (token) setAuthHeader(config.headers, token);

    return config;
  },
  (error) => {
    endRequest(error?.config);
    return Promise.reject(error);
  }
);

// Interceptor dla odpowiedzi - ukrywa loader i obsługuje błędy
let lastNetworkErrorAt = 0;

apiClient.interceptors.response.use(
  (response) => {
    endRequest(response.config);
    // Mutacje unieważniają pamięć podręczną GET-ów (np. edycja pytania).
    const method = String(response.config?.method || 'get').toLowerCase();
    if (method !== 'get') {
      cache.clear();
    }
    return response;
  },
  (error) => {
    endRequest(error.config);
    const originalRequest = error.config;
    const requestUrl = String(originalRequest?.url || '');
    const isAuthEndpoint = /\/auth\/(login|register|refresh)$/.test(requestUrl);

    // 401 jest definitywne: nie próbujemy odświeżać wygasłego tokenu.
    // Aktywne sesje odświeża proaktywny tokenRefresh przed wygaśnięciem.
    if (error.response) {
      switch (error.response.status) {
        case 401:
          if (!isAuthEndpoint) tokenManager.handleSessionExpired();
          break;

        case 403:
          // Brak uprawnień nie oznacza wygaśnięcia sesji.
          if (!error.config?.silent) {
            showAlert('error', 'Brak uprawnień do tej operacji.', 5000);
          }
          break;

        case 404:
          console.warn('Zasób nie został znaleziony:', error.config.url);
          break;

        case 429:
          showAlert('warning', 'Zbyt wiele zapytań. Spróbuj ponownie za chwilę.', 5000);
          break;

        case 500:
        case 502:
        case 503:
          // Chwilowy błąd serwera nie może wyrzucać z quizu/egzaminu ani gubić
          // kontekstu — widoki pokazują toast i pozwalają spróbować ponownie.
          showAlert('error', 'Wystąpił błąd serwera. Spróbuj ponownie później.', 5000);
          break;
      }
    } else if (error.request) {
      // Brak odpowiedzi od serwera. Odczyt (GET) obsługują widoki: pokazują cache
      // i własny komunikat. Globalny toast tylko dla akcji zapisu, żeby budzący się
      // backend nie straszył użytkownika fałszywym „brakiem internetu”.
      const browserOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
      const method = String(originalRequest?.method || 'get').toLowerCase();
      const isReadRequest = method === 'get';
      if (!error.config?.silent && !browserOffline && !isReadRequest) {
        const now = Date.now();
        if (now - lastNetworkErrorAt > 10000) {
          lastNetworkErrorAt = now;
          showAlert('error', 'Brak odpowiedzi z serwera. Sprawdź połączenie internetowe.', 5000);
        }
      }
    }

    return Promise.reject(error);
  }
);

// Metody API dla cichych zapytań (bez loadera)
apiClient.silentGet = (url, config = {}) => originalMethods.get(url, { ...config, silent: true });

apiClient.silentPost = (url, data, config = {}) =>
  originalMethods.post(url, data, { ...config, silent: true });

apiClient.silentPut = (url, data, config = {}) =>
  originalMethods.put(url, data, { ...config, silent: true });

apiClient.silentDelete = (url, config = {}) =>
  originalMethods.delete(url, { ...config, silent: true });

apiClient.silentPatch = (url, data, config = {}) =>
  originalMethods.patch(url, data, { ...config, silent: true });

// Metody zarządzania cache
apiClient.clearCache = () => cache.clear();

apiClient.invalidateCache = (url, params = {}) => {
  const cacheKey = url + (params ? JSON.stringify(params) : '');
  cache.delete(cacheKey);
};

// Metoda do zapytań z niestandardową wiadomością loadera
apiClient.withLoaderMessage = (message) => ({
  get: (url, config = {}) => originalMethods.get(url, { ...config, loaderMessage: message }),
  post: (url, data, config = {}) =>
    originalMethods.post(url, data, { ...config, loaderMessage: message }),
  put: (url, data, config = {}) =>
    originalMethods.put(url, data, { ...config, loaderMessage: message }),
  delete: (url, config = {}) => originalMethods.delete(url, { ...config, loaderMessage: message }),
  patch: (url, data, config = {}) =>
    originalMethods.patch(url, data, { ...config, loaderMessage: message }),
});

export default apiClient;
