<template>
  <div class="app-shell">
    <!-- Nagłówek strony -->
    <PageHeader
      eyebrow="Baza pytań"
      title="Duplikaty pytań"
      subtitle="Porównaj pytania o tej samej treści i usuń nadmiarowe."
    >
      <template #actions>
        <span class="rounded-full bg-gray-100 dark:bg-[var(--bg-subtle)] px-3 py-1 text-xs font-semibold text-gray-600 dark:text-gray-300">
          {{ total }} pytań
        </span>
        <button type="button"
          @click="toggleSortByCategory"
          class="h-10 px-3 rounded-xl border text-sm font-medium whitespace-nowrap transition-colors"
          :class="
            sortByCategory
              ? 'border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300'
              : 'border-gray-200 bg-white text-gray-700 dark:border-gray-700 dark:bg-[var(--bg-bento)] dark:text-gray-200'
          "
        >
          Sortuj: kategoria
          <span class="text-xs opacity-70">{{ sortByCategory ? 'A-Z' : 'domyślnie' }}</span>
        </button>
        <select
          v-model="selectedCategory"
          class="h-10 w-full sm:w-64 px-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-[var(--bg-bento)] dark:text-gray-100 text-sm"
          aria-label="Filtruj duplikaty po kategorii"
        >
          <option value="">Wszystkie kategorie</option>
          <option v-for="cat in uniqueCategories" :key="cat" :value="cat">
            {{ cat || 'Bez kategorii' }}
          </option>
        </select>
      </template>
    </PageHeader>

    <!-- Loading state -->
    <div
      v-if="loading"
      class="flex items-center justify-center text-lg text-gray-600 dark:text-gray-300 p-12"
    >
      <div
        class="animate-spin h-6 w-6 mr-3 rounded-full border-2 border-gray-300 border-t-indigo-500"
      ></div>
      <span>Ładowanie pytań...</span>
    </div>

    <!-- Empty state -->
    <div
      v-else-if="filteredGroups.length === 0"
      class="surface flex flex-col items-center justify-center text-gray-500 dark:text-gray-400 p-12"
    >
      <img
        src="@/assets/icons/question-mark-circle.svg"
        alt="Brak pytań"
        class="w-14 h-14 mb-4 text-gray-400 dark:text-gray-500"
      />
      <p>Brak duplikatów pytań</p>
      <p class="text-sm text-gray-400 dark:text-gray-500 mt-2">
        Spróbuj wprowadzić inne dane lub sprawdź całą bazę pytań.
      </p>
    </div>

    <!-- Grupy duplikatów -->
    <div v-else class="space-y-6">
      <section
        v-for="(group, groupIndex) in visibleGroups"
        :key="`group-${group[0].ID}`"
        class="surface-muted p-3"
      >
        <header class="flex flex-wrap items-center justify-between gap-2 px-1 pb-2">
          <h2 class="text-sm font-semibold text-gray-700 dark:text-gray-200">
            Grupa {{ groupIndex + 1 }} · {{ group.length }} pytań
          </h2>
          <span class="text-xs text-gray-500 dark:text-gray-400">
            ID: {{ group.map((q) => q.ID).join(', ') }}
          </span>
        </header>

        <div class="grid gap-3" :class="group.length > 1 ? 'lg:grid-cols-2' : ''">
          <article
            v-for="q in group"
            :key="q.ID"
            class="surface overflow-hidden transition-all duration-200"
            :class="{
              'shadow-md ring-2 ring-indigo-100 dark:ring-indigo-900': isGroupExpanded(group),
            }"
          >
            <!-- Nagłówek pytania -->
            <div
              class="flex items-start p-4 cursor-pointer transition-colors hover:bg-indigo-50 dark:hover:bg-gray-700"
              :class="{
                'border-b border-gray-200 dark:border-gray-700': isGroupExpanded(group),
                'bg-indigo-50 dark:bg-gray-700': isGroupExpanded(group),
              }"
              @click="toggleGroup(group)"
            >
          <div class="font-mono text-gray-500 dark:text-gray-400 mt-1" style="min-width: 50px">
            {{ q.ID }}
          </div>
          <div class="flex-grow">
            <div class="font-medium text-gray-800 dark:text-gray-200">{{ q.question }}</div>
            <div class="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Kategoria: <span class="font-medium">{{ q.category || 'Bez kategorii' }}</span>
            </div>
          </div>
          <div class="ml-4 flex items-center justify-center">
            <div
              class="flex items-center justify-center h-8 w-8 rounded-full transition-colors duration-300 bg-gray-100 dark:bg-gray-700 hover:bg-indigo-100 dark:hover:bg-indigo-900"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                class="h-5 w-5 text-gray-500 dark:text-gray-300 transition-transform duration-300"
                :class="{ 'rotate-180': isGroupExpanded(group) }"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M19 9l-7 7-7-7"
                />
              </svg>
            </div>
            <div v-if="isAdmin" class="ml-3">
              <QuestionActions
                :question="q"
                @deleted="handleQuestionDeleted"
                @edit="handleQuestionEdited"
              />
            </div>
          </div>
        </div>

        <!-- Szczegóły pytania - animowane rozwijanie -->
        <transition
          enter-active-class="transition-all ease-out duration-300"
          enter-from-class="opacity-0 max-h-0"
          enter-to-class="opacity-100 max-h-[1000px]"
          leave-active-class="transition-all ease-in duration-300"
          leave-from-class="opacity-100 max-h-[1000px]"
          leave-to-class="opacity-0 max-h-0"
        >
          <div v-if="isGroupExpanded(group)" class="overflow-hidden">
            <div class="p-4 bg-gray-50 dark:bg-[var(--bg-subtle)] space-y-4">
              <div v-if="hasAnswers(q)">
                <h3 class="font-medium mb-3 text-gray-700 dark:text-gray-300">Odpowiedzi:</h3>
                <div class="space-y-2">
                  <div
                    v-for="(answer, key) in getAnswers(q)"
                    :key="key"
                    class="p-3 rounded-lg border border-transparent transition-all"
                    :class="
                      answer.isCorrect || answer.isCorret
                        ? 'bg-green-50 border-green-200 dark:bg-green-900 dark:border-green-800'
                        : 'bg-gray-100 dark:bg-gray-700 dark:border-gray-700'
                    "
                  >
                    <div class="flex items-center">
                      <span
                        class="inline-flex items-center justify-center h-7 w-7 rounded-full mr-3 font-medium text-sm"
                        :class="
                          answer.isCorrect || answer.isCorret
                            ? 'bg-green-200 text-green-800 dark:bg-green-800 dark:text-green-200'
                            : 'bg-gray-200 text-gray-700 dark:bg-gray-600 dark:text-gray-300'
                        "
                      >
                        {{ key.split('_')[1]?.toUpperCase() || key }}
                      </span>
                      <span class="text-gray-800 dark:text-gray-200">
                        {{ typeof answer === 'object' ? answer.answer : answer }}
                      </span>
                      <span
                        v-if="answer.isCorrect || answer.isCorret"
                        class="ml-3 text-green-600 dark:text-green-400 font-medium text-sm bg-green-100 dark:bg-green-600 py-1 px-2 rounded-sm"
                      >
                        Poprawna
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div v-if="q.description" class="mt-4">
                <h3 class="font-medium mb-2 text-gray-700 dark:text-gray-300">Opis:</h3>
                <p
                  class="text-gray-600 dark:text-gray-200 bg-gray-100 dark:bg-gray-700 p-3 rounded-lg"
                >
                  {{ q.description }}
                </p>
              </div>
            </div>
          </div>
        </transition>
          </article>
        </div>
      </section>

      <!-- Element obserwowany dla infinite scroll -->
      <div ref="loadingTrigger" class="py-4 flex justify-center mt-4">
        <div v-if="isLoading && page > 1" class="flex items-center justify-center space-x-2">
          <div class="w-3 h-3 rounded-full bg-indigo-500 animate-bounce"></div>
          <div
            class="w-3 h-3 rounded-full bg-indigo-500 animate-bounce"
            style="animation-delay: 0.2s"
          ></div>
          <div
            class="w-3 h-3 rounded-full bg-indigo-500 animate-bounce"
            style="animation-delay: 0.4s"
          ></div>
        </div>
        <p
          v-else-if="page === pages && filteredGroups.length > 0"
          class="text-gray-500 dark:text-gray-400 italic"
        >
          Koniec wyników ({{ total }} pytań)
        </p>
        <div v-else class="h-10">&nbsp;</div>
      </div>
    </div>
  </div>
</template>

<script setup>
import {
  ref,
  shallowRef,
  computed,
  onMounted,
  inject,
  nextTick,
  onBeforeUnmount,
  defineAsyncComponent,
} from 'vue';
import QuestionActions from '@/components/questions/QuestionActions.vue';
const PageHeader = defineAsyncComponent(() => import('@/components/layout/PageHeader.vue'));
import apiClient from '@/api';
import { getAllCachedQuestions } from '@/services/questionsSync';
import { useStore } from 'vuex';

const store = useStore();
const showAlert = inject('showAlert');
const loading = ref(true);
// Grupy podmieniamy niemutowalnie — przy dużej liczbie duplikatów nie tworzymy
// głębokich proxy dla wszystkich pytań.
const groups = shallowRef([]);
const expandedGroups = ref(new Set());
const isLoading = ref(false);
const page = ref(1);
const groupsPerPage = 8;
const loadingTrigger = ref(null);
const sortByCategory = ref(false);
const selectedCategory = ref('');

const isAdmin = computed(() => store.getters['user/getUser']?.rola === 'admin');

const flatQuestions = computed(() => groups.value.flat());

const filteredGroups = computed(() => {
  let arr = groups.value.map((group) => group.slice());

  if (selectedCategory.value) {
    arr = arr.filter((group) =>
      group.some((q) => (q.category || 'Bez kategorii') === selectedCategory.value)
    );
  }

  if (sortByCategory.value) {
    arr.sort((a, b) => {
      const catA = (a[0]?.category || '').toLowerCase();
      const catB = (b[0]?.category || '').toLowerCase();
      if (catA !== catB) return catA.localeCompare(catB);
      return (a[0]?.question || '').localeCompare(b[0]?.question || '');
    });
  }

  return arr;
});

const total = computed(() => filteredGroups.value.reduce((sum, group) => sum + group.length, 0));
const pages = computed(() => Math.ceil(filteredGroups.value.length / groupsPerPage));
const visibleGroups = computed(() => filteredGroups.value.slice(0, page.value * groupsPerPage));

const uniqueCategories = computed(() => {
  const set = new Set(flatQuestions.value.map((q) => q.category || 'Bez kategorii'));
  return Array.from(set).sort((a, b) => a.localeCompare(b));
});

function handleQuestionsRealtime(event) {
  const detail = event.detail || {};
  if (detail.type === 'update' && detail.question) {
    handleQuestionEdited(detail.question);
    return;
  }
  if (detail.type === 'delete' && detail.ID != null) {
    removeQuestionLocally(detail.ID);
    return;
  }
  if (detail.type === 'create' && detail.question) {
    addQuestionToMatchingGroup(detail.question);
    return;
  }
  // Import/czyszczenie/restore lub błąd — cichy refresh w tle bez spinnera.
  loadQuestions({ silent: true });
}

onMounted(async () => {
  await loadQuestions();
  observeTrigger();
  window.addEventListener('questions-changed', handleQuestionsRealtime);
});
onBeforeUnmount(() => {
  if (observer) observer.disconnect();
  window.removeEventListener('questions-changed', handleQuestionsRealtime);
});

let listLoadId = 0;
async function loadQuestions({ silent = false } = {}) {
  const loadId = ++listLoadId;
  if (!silent) loading.value = true;
  try {
    const res = await apiClient.get('/questions/all');
    if (loadId !== listLoadId) return;
    const list = Array.isArray(res.data.duplicates) ? res.data.duplicates : [];
    groups.value = list
      .map((group) => (Array.isArray(group) ? group.filter(Boolean) : []))
      .filter((group) => group.length > 1);
    pruneExpandedGroups();
  } catch (e) {
    if (silent || loadId !== listLoadId) return;
    // Offline: policz duplikaty z lokalnego cache pytań (IndexedDB).
    const cached = await getAllCachedQuestions();
    if (loadId !== listLoadId) return;
    if (cached.length) {
      groups.value = groupDuplicates(cached);
      showAlert?.('info', 'Brak sieci — duplikaty z lokalnego cache.', 4000);
    } else {
      showAlert?.('error', 'Błąd pobierania duplikatów: ' + e.message);
      groups.value = [];
    }
  } finally {
    if (loadId === listLoadId && !silent) loading.value = false;
  }
}

function normalizeQuestionText(text) {
  return (text || '')
    .replace(/[.?!\s]+$/g, '')
    .trim()
    .toLowerCase();
}

/** Grupowanie po znormalizowanej treści — ta sama reguła co na backendzie. */
function groupDuplicates(list) {
  const map = new Map();
  for (const question of list) {
    const key = normalizeQuestionText(question.question);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(question);
  }
  return Array.from(map.values()).filter((group) => group.length > 1);
}

function pruneExpandedGroups() {
  const valid = new Set(groups.value.map((group) => groupKey(group)));
  const next = new Set([...expandedGroups.value].filter((key) => valid.has(key)));
  if (next.size !== expandedGroups.value.size) expandedGroups.value = next;
}

function handleQuestionEdited(editedQuestion) {
  if (!editedQuestion?.ID) return;
  const flat = groups.value.flat();
  const target = flat.find((question) => question.ID === editedQuestion.ID);
  if (!target) return;
  const nextFlat = flat.map((question) =>
    question.ID === editedQuestion.ID ? { ...question, ...editedQuestion } : question
  );
  groups.value = groupDuplicates(nextFlat);
  pruneExpandedGroups();
}

function removeQuestionLocally(id) {
  if (id == null) return;
  groups.value = groups.value
    .map((group) => group.filter((question) => question.ID !== id))
    .filter((group) => group.length > 1);
  pruneExpandedGroups();
}

function addQuestionToMatchingGroup(question) {
  if (!question?.ID || !question.question) return;
  const key = normalizeQuestionText(question.question);
  let matched = false;
  groups.value = groups.value.map((group) => {
    if (!group.some((item) => normalizeQuestionText(item.question) === key)) return group;
    if (group.some((item) => item.ID === question.ID)) return group;
    matched = true;
    return [...group, question];
  });
  if (!matched) {
    // Pytanie mogło stworzyć duplikat z pytaniem spoza aktualnych grup — cichy refresh.
    loadQuestions({ silent: true });
  }
}

// Infinite scroll z Intersection Observer
let observer;
function observeTrigger() {
  nextTick(() => {
    if (observer) observer.disconnect();
    if (!loadingTrigger.value) return;
    observer = new window.IntersectionObserver((entries) => {
      if (entries[0].isIntersecting && !isLoading.value && page.value < pages.value) {
        loadMore();
      }
    });
    observer.observe(loadingTrigger.value);
  });
}

function loadMore() {
  if (isLoading.value || page.value >= pages.value) return;
  isLoading.value = true;
  setTimeout(() => {
    page.value++;
    isLoading.value = false;
    observeTrigger();
  }, 400); // symulacja ładowania
}

// Rozwijanie szczegółów całej grupy duplikatów
function groupKey(group) {
  return group
    .map((q) => String(q.ID))
    .sort()
    .join('-');
}

function isGroupExpanded(group) {
  return expandedGroups.value.has(groupKey(group));
}

function toggleGroup(group) {
  const key = groupKey(group);
  const next = new Set(expandedGroups.value);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  expandedGroups.value = next;
}

// Akcje na pytaniach
function handleQuestionDeleted(deletedQuestion) {
  removeQuestionLocally(deletedQuestion?.ID);
  showAlert && showAlert('success', 'Pytanie zostało usunięte.');
}

// Helpers do odpowiedzi
function hasAnswers(q) {
  return q && typeof q === 'object' && Object.keys(getAnswers(q)).length > 0;
}
function getAnswers(q) {
  // Przykład: odpowiedzi są w polach answer_a, answer_b, ...
  return Object.fromEntries(
    Object.entries(q)
      .filter(([k]) => k.startsWith('answer_') && q[k])
      .map(([k, v]) => [k, typeof v === 'object' ? v : { answer: v }])
  );
}

function toggleSortByCategory() {
  sortByCategory.value = !sortByCategory.value;
}
</script>
