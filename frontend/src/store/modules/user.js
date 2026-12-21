import apiClient from '@/api';
import {
  getToken,
  getStoredUser,
  setSession,
  setUser,
  setCachedHistory,
  setCachedHQuestionMarker,
  getCachedUserData,
  getLegacyCachedHQuestion,
  clearLegacyCachedHQuestion,
  clearCachedHQuestionMarker,
  getCachedEtag,
  setCachedEtag,
  clearCachedEtags,
  clearSession,
} from '@/utils/authStorage';
import {
  getHistoryCache,
  replaceHistoryCache,
  getHQuestionCache,
  replaceHQuestionCache,
  clearUserCache,
} from '@/utils/userCache';
import {
  queueClearCategoryHistory,
  queueClearHistory,
} from '@/services/offlineSync';
import { clearOfflineFiles } from '@/services/offlineFiles';
import { clearQueue } from '@/utils/offlineQueue';
import { isNetworkError } from '@/utils/networkError';
import { retryNetwork } from '@/utils/networkRetry';
import { clearSavedQuizProgress } from '@/utils/quizProgress';
import { mergeHistoryWithLocalDetails } from '@/utils/historySummary';

function persistHistory(userId, history) {
  if (!userId) return;
  replaceHistoryCache(userId, history).catch((e) => {
    console.warn('Nie udało się zapisać pełnej historii lokalnie:', e?.message || e);
  });
}

function persistHQuestion(userId, answers) {
  if (!userId) return;
  replaceHQuestionCache(userId, answers).catch((e) => {
    console.warn('Nie udało się zapisać odpowiedzi lokalnie:', e?.message || e);
  });
}

/** Czyści sesję i dane użytkownika w Vuex/storage po wylogowaniu lub 401/403. */
function clearLocalUserState(commit) {
  commit('SET_AUTHENTICATED', false);
  commit('SET_USER', {});
  commit('SET_USER_HISTORY', []);
  commit('SET_HISTORY_SOURCE', '');
  commit('SET_HISTORY_SYNCED_AT', 0);
  commit('SET_HISTORY_CACHED', false);
  commit('SET_HQUESTION_CACHED', false);
  commit('SET_HQUESTION', []);
  clearSession();
  clearCachedEtags();
  // Kolejka, pliki offline i postęp quizu należą do konkretnego konta —
  // na wspólnym urządzeniu nie mogą przejść na następną osobę.
  clearQueue();
  clearSavedQuizProgress();
  clearOfflineFiles().catch(() => {});
  // Pełne dane użytkownika nie mogą zostać na współdzielonym urządzeniu.
  clearUserCache().catch(() => {});
}

/** Vuex przechowuje reaktywne proxy — IndexedDB wymaga zwykłych obiektów. */
function toPlain(value) {
  try {
    return JSON.parse(JSON.stringify(value));
  } catch (e) {
    return value;
  }
}

const ALLOW_304 = (status) => (status >= 200 && status < 300) || status === 304;

/** Warunkowy GET: ETag tylko gdy mamy pełną lokalną kopię. */
function conditionalGet(etag) {
  const config = { noCache: true };
  if (etag) {
    config.headers = { 'If-None-Match': etag };
    config.validateStatus = ALLOW_304;
  }
  return config;
}

export default {
  namespaced: true,
  state: {
    user: {},
    history: [],
    hquestion: [],
    historyLoadedFromServer: false,
    historyCachedLocally: false,
    historySyncedAt: 0,
    hquestionCachedLocally: false,
    isAuthenticated: false,
  },
  mutations: {
    SET_USER(state, user) {
      state.user = user;
    },
    SET_USER_HISTORY(state, history) {
      state.history = history;
    },
    SET_HISTORY_SOURCE(state, source) {
      state.historyLoadedFromServer = source === 'server';
    },
    SET_HISTORY_SYNCED_AT(state, value) {
      state.historySyncedAt = Number(value) || 0;
    },
    SET_HISTORY_CACHED(state, cached) {
      state.historyCachedLocally = Boolean(cached);
    },
    SET_HQUESTION_CACHED(state, cached) {
      state.hquestionCachedLocally = Boolean(cached);
    },
    SET_HQUESTION(state, hq) {
      state.hquestion = hq || [];
    },
    SET_AUTHENTICATED(state, status) {
      state.isAuthenticated = status;
    },
    CLEAR_CATEGORY_HISTORY_OPTIMISTIC(state, category) {
      // Ta część jest POPRAWNA - usuwa historię odpowiedzi na poszczególne pytania
      if (state.hquestion) {
        state.hquestion = state.hquestion.filter((q) => q.category !== category);
      }

      // Usuwamy tę część, aby nie kasować historii ukończonych quizów/egzaminów
      /*
      if (state.history) {
        state.history = state.history.filter(h => {
          if (h.category) return h.category !== category;
          if (h.categories) return !h.categories.includes(category);
          return true;
        });
      }
      */
    },
  },
  actions: {
    // Inicjalizacja danych użytkownika (wywoływana przed mountem aplikacji).
    async initUser({ commit, state }) {
      const user = getStoredUser();
      const token = getToken();

      if (user && token) {
        commit('SET_USER', user);
        commit('SET_AUTHENTICATED', true);
      }

      // Ostatnia znana historia/odpowiedzi — używane offline i przy starcie.
      const cached = getCachedUserData();
      if (Array.isArray(cached.history)) commit('SET_USER_HISTORY', cached.history);

      // Stara, pełna kopia odpowiedzi (jeśli jest) — do migracji do IndexedDB.
      const legacyHQ = Array.isArray(cached.hquestion) ? cached.hquestion : null;
      if (legacyHQ) {
        commit('SET_HQUESTION', legacyHQ);
        commit('SET_HQUESTION_CACHED', true);
      }

      if (!user?._id) return;
      try {
        // Pełne wpisy z IndexedDB. Serwer ma pierwszeństwo: jeśli zdążył już
        // odpowiedzieć, nie nadpisujemy świeższych danych.
        const [fullHistory, fullHQuestion] = await Promise.all([
          getHistoryCache(user._id),
          getHQuestionCache(user._id),
        ]);

        if (Array.isArray(fullHistory) && fullHistory.length > 0 && !state.historyLoadedFromServer) {
          commit('SET_USER_HISTORY', fullHistory);
          commit('SET_HISTORY_CACHED', true);
        }
        if (Array.isArray(fullHQuestion) && fullHQuestion.length > 0 && !state.hquestion?.length) {
          commit('SET_HQUESTION', fullHQuestion);
          commit('SET_HQUESTION_CACHED', true);
        }

        if (fullHQuestion.length > 0) {
          setCachedHQuestionMarker(user._id, fullHQuestion.length);
          clearLegacyCachedHQuestion();
        } else if (legacyHQ) {
          // Jednorazowa migracja starej kopii z localStorage.
          await replaceHQuestionCache(user._id, legacyHQ);
          setCachedHQuestionMarker(user._id, legacyHQ.length);
        }
      } catch (e) {
        // Brak IndexedDB — zostają podsumowania i ewentualna stara kopia.
      }
    },

    async login({ commit, dispatch }, credentials) {
      try {
        const response = await apiClient.post('/auth/login', credentials);
        const { user, token } = response.data;

        commit('SET_AUTHENTICATED', true);
        commit('SET_USER', user);
        setSession(token, user);

        // Ustaw motyw z preferencji użytkownika
        if (user.option) {
          dispatch('ui/setTheme', user.option, { root: true });
        }

        // Profil jest już w odpowiedzi logowania. Historię i statystyki dociągamy
        // w tle, żeby logowanie nie czekało na wolne API (nawet +5 s zimą).
        void Promise.allSettled([
          dispatch('fetchUserHistoryAndHQ', { withProfile: false }),
          dispatch('questions/fetchStats', null, { root: true }),
        ]);
        return true;
      } catch (error) {
        commit('SET_AUTHENTICATED', false);
        commit('SET_USER', {});
        clearSession();
        throw (
          (error.response && error.response.data && error.response.data.message) || 'Błąd logowania'
        );
      }
    },
    async fetchUserHistory({ commit, state }) {
      const ownerId = state.user?._id || getStoredUser()?._id;
      const etag = state.historyCachedLocally ? getCachedEtag(ownerId, 'history') : null;
      const res = await apiClient.get('/users/history', {
        ...conditionalGet(etag),
        params: { summary: 1 },
      });
      if (res.status === 304) {
        commit('SET_HISTORY_SYNCED_AT', Date.now());
        return;
      }

      const incoming = Array.isArray(res.data) ? res.data : [];
      const history = mergeHistoryWithLocalDetails(incoming, state.history);
      commit('SET_USER_HISTORY', history);
      commit('SET_HISTORY_SOURCE', 'server');
      commit('SET_HISTORY_CACHED', true);
      commit('SET_HISTORY_SYNCED_AT', Date.now());
      setCachedHistory(history);
      persistHistory(ownerId, history);
      setCachedEtag(ownerId, 'history', res.headers?.etag);
    },
    /** Doczytuje pełne szczegóły jednej sesji historii (lista odpowiedzi, czasy). */
    async fetchHistoryEntry({ commit, state }, entry) {
      const sessionId = entry?.sessionId;
      if (!sessionId) throw new Error('Brak identyfikatora sesji historii');
      const res = await apiClient.get(`/users/history/${encodeURIComponent(sessionId)}`, {
        silent: true,
      });
      const full = { ...res.data };
      const ownerId = state.user?._id || getStoredUser()?._id;
      const current = Array.isArray(state.history) ? state.history : [];
      let merged = null;
      const history = current.map((item) => {
        if (!item) return item;
        const sameSession = item.sessionId && item.sessionId === sessionId;
        const sameClient =
          !sameSession && entry?.clientId && item.clientId && item.clientId === entry.clientId;
        if (!sameSession && !sameClient) return item;
        merged = {
          ...item,
          ...full,
          sessionId: full.sessionId || sessionId,
          summary: false,
        };
        return merged;
      });
      if (!merged) {
        merged = { ...full, sessionId: full.sessionId || sessionId, summary: false };
        history.push(merged);
      }
      commit('SET_USER_HISTORY', history);
      setCachedHistory(history);
      persistHistory(ownerId, history);
      return merged;
    },
    /** Zapisuje bieżący stan odpowiedzi do IndexedDB (tryb offline). */
    async persistHQuestionLocally({ state, commit }) {
      const userId = state.user?._id;
      if (!userId) return false;
      try {
        setCachedHQuestionMarker(userId, state.hquestion.length);
        await replaceHQuestionCache(userId, toPlain(state.hquestion));
        commit('SET_HQUESTION_CACHED', true);
        return true;
      } catch (e) {
        return false;
      }
    },
    /** Zapisuje bieżącą historię (z listami odpowiedzi) do IndexedDB. */
    async persistHistoryLocally({ state, commit }) {
      const userId = state.user?._id;
      if (!userId) return false;
      try {
        setCachedHistory(state.history);
        await replaceHistoryCache(userId, toPlain(state.history));
        commit('SET_HISTORY_CACHED', true);
        return true;
      } catch (e) {
        return false;
      }
    },
    /** Sam profil — używany przy starcie, gdy nie ma lokalnej kopii danych. */
    async fetchUserProfile({ commit }, options = {}) {
      const { silent = false } = options || {};
      const res = silent
        ? await apiClient.get('/users/me', { silent: true })
        : await apiClient.get('/users/me');
      const updatedUser = { ...res.data };
      commit('SET_USER', updatedUser);
      setUser(updatedUser);
      return updatedUser;
    },
    /**
     * Historia + odpowiedzi (+ opcjonalnie profil). Żądania lecą równolegle,
     * a błąd sieci zostawia ostatnią lokalną kopię (offline-first).
     * `silent` wycisza toast o braku sieci, `retry` ponawia połączenie,
     * gdy serwer dopiero się budzi.
     */
    async fetchUserHistoryAndHQ({ commit, state }, options = {}) {
      const { withProfile = true, silent = false, retry = false } = options || {};
      try {
        const currentUserId = state.user?._id || getStoredUser()?._id;
        const historyEtag = state.historyCachedLocally
          ? getCachedEtag(currentUserId, 'history')
          : null;
        const hquestionEtag = state.hquestionCachedLocally
          ? getCachedEtag(currentUserId, 'hquestion')
          : null;
        const extraConfig = silent ? { silent: true, skipErrorPage: true } : {};

        const fetchAll = () => {
          const requests = [
            apiClient.get('/users/history', {
              ...conditionalGet(historyEtag),
              ...extraConfig,
              params: { summary: 1 },
            }),
            apiClient.get('/users/hquestion', {
              ...conditionalGet(hquestionEtag),
              ...extraConfig,
            }),
          ];
          if (withProfile) requests.push(apiClient.get('/users/me', extraConfig));
          return Promise.all(requests);
        };

        const [historyRes, hqRes, meRes] = retry
          ? await retryNetwork(fetchAll)
          : await fetchAll();
        const ownerId = meRes?.data?._id || currentUserId;

        if (historyRes.status !== 304) {
          const incoming = Array.isArray(historyRes.data) ? historyRes.data : [];
          const history = mergeHistoryWithLocalDetails(incoming, state.history);
          commit('SET_USER_HISTORY', history);
          commit('SET_HISTORY_SOURCE', 'server');
          commit('SET_HISTORY_CACHED', true);
          setCachedHistory(history);
          persistHistory(ownerId, history);
          setCachedEtag(ownerId, 'history', historyRes.headers?.etag);
        }
        commit('SET_HISTORY_SYNCED_AT', Date.now());

        if (hqRes.status !== 304) {
          const hquestion = Array.isArray(hqRes.data) ? hqRes.data : [];
          commit('SET_HQUESTION', hquestion);
          commit('SET_HQUESTION_CACHED', true);
          setCachedHQuestionMarker(ownerId, hquestion.length);
          persistHQuestion(ownerId, hquestion);
          setCachedEtag(ownerId, 'hquestion', hqRes.headers?.etag);
        }

        // Profil (bez historii/hquestion) — aktualizujemy avatar, motyw itp.
        if (meRes) {
          const updatedUser = { ...meRes.data };
          commit('SET_USER', updatedUser);
          setUser(updatedUser);
        }
      } catch (e) {
        // Offline lub błąd sieci: zostaje ostatnia zapisana kopia. Nie nadpisujemy
        // pełnych danych z IndexedDB uboższymi podsumowaniami.
        const cached = getCachedUserData();
        if (!state.history?.length && Array.isArray(cached.history)) {
          commit('SET_USER_HISTORY', cached.history);
        }
        if (!state.hquestion?.length) {
          const legacyHQ = getLegacyCachedHQuestion();
          if (Array.isArray(legacyHQ)) {
            commit('SET_HQUESTION', legacyHQ);
            commit('SET_HQUESTION_CACHED', true);
          }
        }
      }
    },
    async logout({ commit }) {
      // Unieważnij token po stronie serwera (best effort — offline nie blokuje).
      try {
        await apiClient.silentPost('/auth/logout');
      } catch (error) {
        // 401/offline: lokalne dane i tak zostaną wyczyszczone.
      }

      // Na wspólnym urządzeniu nie mogą zostać operacje poprzedniego użytkownika.
      // Pliki IDB czyścimy z awaitem, zanim `useLogout` przeładuje stronę.
      try {
        await clearOfflineFiles();
      } catch (error) {
        // Brak IndexedDB nie może blokować wylogowania.
      }

      clearLocalUserState(commit);
    },
    /** Wygasła sesja: czyści dane konta bez zbędnego żądania do API. */
    clearExpiredSession({ commit }) {
      clearLocalUserState(commit);
    },
    async clearCategoryHistory({ dispatch, state }, { category }) {
      const queueLocally = () => {
        queueClearCategoryHistory(category);
        const userId = state.user?._id;
        if (userId) {
          setCachedHQuestionMarker(userId, state.hquestion.length);
          persistHQuestion(userId, state.hquestion);
        }
        dispatch('questions/fetchStats', null, { root: true }).catch(() => {});
        return true;
      };

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return queueLocally();
      }

      try {
        const response = await apiClient.put('/users/clear-category', { category });
        // Odśwież statystyki pytań i utrwal lokalny stan odpowiedzi (IDB).
        dispatch('questions/fetchStats', null, { root: true });
        const userId = state.user?._id;
        if (userId) {
          setCachedHQuestionMarker(userId, state.hquestion.length);
          persistHQuestion(userId, state.hquestion);
        }
        return response.data?.success ?? true;
      } catch (e) {
        if (isNetworkError(e)) return queueLocally();
        console.error('Błąd API podczas czyszczenia pytań z kategorii:', e);
        return false;
      }
    },
    async clearHistory({ dispatch, commit }) {
      const clearLocal = async () => {
        // Natychmiast czyść wszystkie powiązane dane
        commit('SET_USER_HISTORY', []);
        commit('SET_HISTORY_SOURCE', 'server');
        commit('SET_HISTORY_CACHED', false);
        commit('SET_HQUESTION_CACHED', false);
        commit('SET_HQUESTION', []);
        setCachedHistory([]);
        clearCachedHQuestionMarker();
        clearCachedEtags();
        await clearUserCache().catch(() => {});

        // Wyczyść dane w pamięci sesji trwałej
        try {
          const userData = getStoredUser();
          if (userData) {
            userData.history = [];
            userData.hquestion = [];
            setUser(userData);
          }
        } catch (e) {
          console.error('Błąd podczas aktualizacji danych użytkownika', e);
        }

        window.dispatchEvent(
          new CustomEvent('user-data-refreshed', { detail: { all: true } })
        );
      };

      const queueLocally = async () => {
        queueClearHistory();
        await clearLocal();
        return true;
      };

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return queueLocally();
      }

      try {
        await apiClient.put('/users/update-profile', { clearHistory: true });
        await clearLocal();

        // Pobierz świeże dane
        await dispatch('fetchUserHistoryAndHQ');
        return true;
      } catch (error) {
        if (isNetworkError(error)) return queueLocally();
        console.error('Error clearing history:', error);
        throw error;
      }
    },
    async verifySession({ commit }) {
      try {
        // Sprawdź ważność tokenu przez zapytanie do chronionego endpointu
        await apiClient.silentGet('/users/me');
        return true;
      } catch (error) {
        // 401 = wygasły/unieważniony token, 403 = brak uprawnień.
        if (
          error.response &&
          (error.response.status === 401 || error.response.status === 403)
        ) {
          clearLocalUserState(commit);
          throw new Error('Sesja wygasła');
        }
        return false;
      }
    },
  },
  getters: {
    getUser: (state) => state.user,
    getUserHistory: (state) => state.history || [],
    getHquestion: (state) => state.hquestion,
    isAuthenticated: (state) => state.isAuthenticated,
  },
};
