// useQuestions.js
import { computed } from 'vue';
import { useStore } from 'vuex';
import { getCachedQuestionIdsByCategory } from '@/services/questionsSync';
import { filterWrongOrNotDone } from '@/utils/wrongOrNotDone';

export function useQuestions() {
  const store = useStore();

  // Stan i gettery
  const categoryCounts = computed(() => store.getters['questions/getCategoryCounts'] || {});
  const categories = computed(() =>
    (store.getters['questions/getCategories'] || []).slice().sort((a, b) => a.localeCompare(b))
  );
  const hiddenCategory = computed(() => store.getters['user/getUser'].hiddenCategory || []);
  const storedGroups = computed(() => store.getters['questions/getCategoryGroups'] || []);

  function legacyGroups(allCategories) {
    const exam = allCategories.filter((cat) => cat && cat.toLowerCase().includes('egzamin'));
    const lawtest = allCategories.filter((cat) => cat && cat.startsWith('TP:'));
    const assigned = new Set([...exam, ...lawtest]);
    return [
      {
        key: 'egzaminy',
        name: 'Egzaminy',
        order: 0,
        isFallback: false,
        categories: exam,
      },
      {
        key: 'pozostale',
        name: 'Pozostałe',
        order: 1,
        isFallback: true,
        categories: allCategories.filter((cat) => !assigned.has(cat)),
      },
      {
        key: 'testy-prawnicze',
        name: 'Testy prawnicze',
        order: 2,
        isFallback: false,
        categories: lawtest,
      },
    ];
  }

  // Grupy z bazy; offline lub przed pierwszym pobraniem — stare heurystyki.
  const categoryGroups = computed(() => {
    const all = categories.value;
    const configured = storedGroups.value
      .filter((group) => group && group.key)
      .slice()
      .sort((a, b) => (a.order || 0) - (b.order || 0));

    if (configured.length === 0) return legacyGroups(all);

    const custom = configured.filter((group) => !group.isFallback);
    const assigned = new Set(
      custom.flatMap((group) => (Array.isArray(group.categories) ? group.categories : []))
    );
    const fallbackCategories = all.filter((category) => !assigned.has(category));
    const hasFallback = configured.some((group) => group.isFallback);
    const groups = configured.map((group) => ({
      ...group,
      categories: group.isFallback
        ? fallbackCategories
        : (Array.isArray(group.categories) ? group.categories : []).filter((category) =>
            all.includes(category)
          ),
    }));

    if (!hasFallback) {
      groups.push({
        key: 'pozostale',
        name: 'Pozostałe',
        order: groups.length,
        isFallback: true,
        categories: fallbackCategories,
      });
    }

    return groups;
  });

  const categoriesByGroup = computed(() => {
    const map = { all: categories.value };
    for (const group of categoryGroups.value) map[group.key] = group.categories;
    return map;
  });

  const examCategories = computed(() => categoriesByGroup.value.egzaminy || []);
  const otherCategories = computed(
    () =>
      categoriesByGroup.value.pozostale ||
      categories.value.filter((cat) => !examCategories.value.includes(cat))
  );
  const lawTestCategories = computed(() => categoriesByGroup.value['testy-prawnicze'] || []);

  // Metody
  const refreshStats = async () => {
    return await store.dispatch('questions/fetchStats');
  };

  const fetchQuestionsByCategory = async (category) => {
    return await store.dispatch('questions/fetchQuestionsByCategory', category);
  };

  const getQuestionIdsForQuiz = async (cat) => {
    try {
      // Pobierz tylko ID pytań z kategorii (bez pełnych treści i odpowiedzi)
      let allIds = await store.dispatch('questions/fetchQuestionIdsByCategory', cat);

      // Offline lub błąd API: użyj lokalnej kopii z IndexedDB.
      if (!Array.isArray(allIds) || allIds.length === 0) {
        allIds = await getCachedQuestionIdsByCategory(cat);
      }

      // Jedno przejście po odpowiedziach (Set) zamiast filter + find.
      return filterWrongOrNotDone(allIds, store.getters['user/getHquestion'] || [], cat);
    } catch (e) {
      console.error('Błąd pobierania pytań dla quizu:', e);
      return [];
    }
  };

  /** ID pytań do własnego zestawu z wielu kategorii (bez duplikatów). */
  const getQuestionIdsForCategories = async (categories) => {
    const list = [...new Set((Array.isArray(categories) ? categories : []).filter(Boolean))];
    if (list.length === 0) return [];
    if (list.length === 1) return getQuestionIdsForQuiz(list[0]);
    if (list.includes('all')) return getQuestionIdsForQuiz('all');

    let allIds = await store.dispatch('questions/fetchQuestionIdsByCategories', list);
    if (!Array.isArray(allIds)) {
      // Offline lub błąd API: złóż pulę z lokalnego cache IndexedDB.
      const cached = await Promise.all(
        list.map((category) => getCachedQuestionIdsByCategory(category))
      );
      allIds = [...new Set(cached.flat())];
    }

    return filterWrongOrNotDone(
      allIds,
      store.getters['user/getHquestion'] || [],
      'all'
    );
  };

  // Zwracane API
  return {
    categories,
    categoryCounts,
    categoryGroups,
    categoriesByGroup,
    examCategories,
    otherCategories,
    lawTestCategories,
    hiddenCategory,
    refreshStats,
    fetchQuestionsByCategory,
    getQuestionIdsForQuiz,
    getQuestionIdsForCategories,
  };
}
