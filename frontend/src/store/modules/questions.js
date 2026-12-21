import apiClient from '@/api';
import { queueCategoryGroups } from '@/services/offlineSync';
import { isNetworkError } from '@/utils/networkError';
import { retryNetwork } from '@/utils/networkRetry';
import { safeJsonParse } from '@/utils/safeJson';

function readStoredStats() {
  try {
    const raw =
      localStorage.getItem('stats') ||
      (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('stats') : null);
    const parsed = safeJsonParse(raw, {});
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function initialCategories() {
  const stats = readStoredStats();
  return Array.isArray(stats.categories)
    ? stats.categories.map((cat) => cat?.name).filter(Boolean)
    : [];
}

function initialCategoryCounts() {
  const stats = readStoredStats();
  if (!Array.isArray(stats.categories)) return {};
  return Object.fromEntries(
    stats.categories
      .filter((cat) => cat && typeof cat.name === 'string')
      .map((cat) => [cat.name, cat.count])
  );
}

function readCachedCategoryGroups() {
  try {
    const parsed = JSON.parse(localStorage.getItem('category-groups-v1') || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    return [];
  }
}

function storeCachedCategoryGroups(groups) {
  try {
    localStorage.setItem('category-groups-v1', JSON.stringify(groups || []));
  } catch (error) {
    // Brak miejsca — grupy zostaną odświeżone z API.
  }
}

export default {
  namespaced: true,
  state: {
    questions: [],
    categories: initialCategories(),
    categoryCounts: initialCategoryCounts(),
    lastFetch: null,
    categoryGroups: readCachedCategoryGroups(),
  },

  mutations: {
    SET_QUESTIONS(state, questions) {
      state.questions = questions;
    },
    SET_CATEGORIES(state, categories) {
      state.categories = categories;
    },
    SET_CATEGORY_COUNTS(state, counts) {
      state.categoryCounts = counts;
    },
    SET_LAST_FETCH(state, timestamp) {
      state.lastFetch = timestamp;
    },
    SET_CATEGORY_GROUPS(state, groups) {
      state.categoryGroups = Array.isArray(groups) ? groups : [];
    },
    CLEAR_CACHE(state) {
      state.questions = [];
      state.categories = [];
      state.categoryCounts = {};
      state.lastFetch = null;
      state.categoryGroups = [];
    },
  },

  actions: {
    async fetchStats({ commit }, options = {}) {
      const { silent = false, retry = false } = options || {};
      try {
        const run = () =>
          silent ? apiClient.get('/stats', { silent: true }) : apiClient.get('/stats');
        const res = retry ? await retryNetwork(run) : await run();
        // WYCIĄGNIJ tylko potrzebne pola i posortuj kategorie alfabetycznie
        const stats = res.data
          ? {
              categories: (res.data.categories || [])
                .slice()
                .sort((a, b) => a.name.localeCompare(b.name)),
              totalQuestions: res.data.totalQuestions || 0,
              updatedAt: res.data.updatedAt || null,
            }
          : { categories: [], totalQuestions: 0, updatedAt: null };

        // Ustaw liczbę pytań i kategorie w stanie
        commit(
          'SET_CATEGORY_COUNTS',
          Object.fromEntries(stats.categories.map((cat) => [cat.name, cat.count]))
        );
        commit(
          'SET_CATEGORIES',
          stats.categories.map((cat) => cat.name)
        );
        // --- ZAPISZ DO localStorage I sessionStorage TYLKO POTRZEBNE POLA ---
        localStorage.setItem('stats', JSON.stringify(stats));
        sessionStorage.setItem('stats', JSON.stringify(stats));
      } catch (e) {
        console.error('Błąd pobierania statystyk:', e);
      }
    },

    async fetchCategoryGroups({ commit, state }, options = {}) {
      const { force = false, silent = false } = options || {};
      try {
        const res = await apiClient.get('/category-groups', {
          noCache: force,
          ...(silent ? { silent: true } : {}),
        });
        const groups = Array.isArray(res.data?.groups) ? res.data.groups : [];
        commit('SET_CATEGORY_GROUPS', groups);
        storeCachedCategoryGroups(groups);
        return groups;
      } catch (e) {
        console.error('Błąd pobierania grup kategorii:', e);
        return state.categoryGroups;
      }
    },

    async saveCategoryGroups({ commit }, groups) {
      const applyLocal = () => {
        commit('SET_CATEGORY_GROUPS', groups);
        storeCachedCategoryGroups(groups);
        return groups;
      };

      const enqueueLocally = () => {
        queueCategoryGroups(groups);
        return { groups: applyLocal(), queued: true };
      };

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return enqueueLocally();
      }

      try {
        const res = await apiClient.put('/category-groups', { groups });
        const saved = Array.isArray(res.data?.groups) ? res.data.groups : [];
        commit('SET_CATEGORY_GROUPS', saved);
        storeCachedCategoryGroups(saved);
        return { groups: saved, queued: false };
      } catch (error) {
        // Brak odpowiedzi serwera i realny błąd sieci; nie chowamy błędów kodu.
        if (isNetworkError(error)) return enqueueLocally();
        throw error;
      }
    },

    async fetchQuestionsByCategory({ commit }, categoryName) {
      // Backend wymaga paginowania — pobieramy strony po 500, dopóki są dane.
      const PAGE_SIZE = 500;
      const questions = [];
      let page = 1;
      let total = null;

      try {
        do {
          const res = await apiClient.get(
            `/questions/category/${encodeURIComponent(categoryName)}`,
            { params: { page, limit: PAGE_SIZE } }
          );
          const chunk = Array.isArray(res.data) ? res.data : [];
          questions.push(...chunk);

          const rawTotal =
            res.headers?.['x-total-count'] ?? res.headers?.get?.('x-total-count');
          const headerTotal = Number(rawTotal);
          if (rawTotal != null && Number.isFinite(headerTotal) && headerTotal >= 0) {
            total = headerTotal;
          }

          if (chunk.length < PAGE_SIZE) break;
          page += 1;
        } while (total === null || questions.length < total);

        commit('SET_QUESTIONS', questions);
        return questions;
      } catch (e) {
        console.error('Błąd pobierania pytań z kategorii:', e);
        return [];
      }
    },
    async fetchQuestionIdsByCategory(_, categoryName) {
      try {
        const res = await apiClient.get(
          `/questions/category/${encodeURIComponent(categoryName)}?idsOnly=1`
        );
        return Array.isArray(res.data?.ids) ? res.data.ids : [];
      } catch (e) {
        console.error('Błąd pobierania ID pytań z kategorii:', e);
        return [];
      }
    },
    async fetchQuestionIdsByCategories(_, categories) {
      const list = Array.isArray(categories) ? categories.filter(Boolean) : [];
      if (list.length === 0) return [];
      try {
        const res = await apiClient.get('/questions/ids', {
          params: { categories: list.join(',') },
        });
        return Array.isArray(res.data?.ids) ? res.data.ids : [];
      } catch (e) {
        // null oznacza błąd — kompozytor użyje lokalnego cache.
        console.error('Błąd pobierania ID pytań dla kategorii:', e);
        return null;
      }
    },
    async addQuestion({ dispatch }, questionData) {
      try {
        await apiClient.post('/questions', questionData);
        // Po dodaniu pytania odśwież cache lub pobierz najnowsze pytania
        await dispatch('fetchStats'); // Aktualizuj statystyki po dodaniu
        return true;
      } catch (e) {
        console.error('Błąd dodawania pytania:', e);
        return false;
      }
    },
    async editQuestion({ dispatch }, { id, questionData }) {
      try {
        await apiClient.put(`/questions/${id}`, questionData);
        await dispatch('fetchStats'); // Aktualizuj statystyki po edycji
        return true;
      } catch (e) {
        console.error('Błąd edycji pytania:', e);
        return false;
      }
    },
    async deleteQuestion({ dispatch }, id) {
      try {
        await apiClient.delete(`/questions/${id}`);
        await dispatch('fetchStats'); // Aktualizuj statystyki po usunięciu
        return true;
      } catch (e) {
        console.error('Błąd usuwania pytania:', e);
        return false;
      }
    },
  },

  getters: {
    getQuestions: (state) => state.questions,
    getQuestionsIds: (state) => state.questions.map((q) => q.ID || q.id),
    getCategories: (state) => state.categories,
    getCategoryCounts: (state) => state.categoryCounts,
    getCategoryGroups: (state) => state.categoryGroups,
    getQuestionById: (state) => (id) => {
      return state.questions.find((q) => q.ID === id || q.id === id);
    },
    getQuestionsByCategory: (state) => (category) => {
      if (category === 'all') return state.questions;
      return state.questions.filter((q) => q.category === category);
    },
    getStats: (state) => ({
      totalQuestions: Object.values(state.categoryCounts).reduce((a, b) => a + b, 0),
      categories: state.categories,
      categoryCounts: state.categoryCounts,
    }),
  },
};
