<template>
  <div class="app-shell question-view-shell">
    <!-- Header section -->
    <div
      class="surface mb-5 p-4 md:p-5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4"
    >
      <div class="flex flex-col sm:flex-row items-start sm:items-center gap-3">
        <div class="flex items-center gap-3">
          <!-- Kółko postępu -->
          <div v-if="isAdmin" class="relative h-14 w-14 shrink-0">
            <svg class="h-full w-full" viewBox="0 0 36 36">
              <!-- Tło kółka -->
              <circle
                class="fill-transparent"
                cx="18"
                cy="18"
                r="15.5"
                :stroke="isDarkTheme ? '#2d3748' : '#f9fafb'"
                stroke-width="3"
              ></circle>

              <!-- Wypełnienie kółka postępu -->
              <circle
                class="fill-transparent"
                cx="18"
                cy="18"
                r="15.5"
                :stroke="isDarkTheme ? '#10b981' : '#10b981'"
                stroke-width="3"
                stroke-dasharray="97.5"
                :stroke-dashoffset="
                  categoryQuestionsCount ? 97.5 * (1 - flaggedCount / categoryQuestionsCount) : 97.5
                "
                transform="rotate(-90 18 18)"
              ></circle>

              <!-- Tekst wewnątrz kółka -->
              <text
                x="18"
                y="18"
                dy=".3em"
                text-anchor="middle"
                :fill="isDarkTheme ? '#e2e8f0' : '#4a5568'"
                class="text-xs font-medium"
              >
                {{ Math.round((flaggedCount / categoryQuestionsCount) * 100) || 0 }}%
              </text>
            </svg>

            <!-- Tooltip z dokładniejszymi danymi -->
            <div
              class="absolute -bottom-4 -left-4 h-9 w-9 bg-green-100 dark:bg-green-900 rounded-full border-2 border-white dark:border-gray-800 flex items-center justify-center"
            >
              <span class="text-sm text-green-800 dark:text-green-200 font-bold">{{
                flaggedCount
              }}</span>
            </div>
            <div
              class="absolute -bottom-4 -right-4 h-9 w-9 bg-gray-400 dark:bg-[var(--bg-bento)] rounded-full border-2 border-white dark:border-gray-800 flex items-center justify-center"
            >
              <span class="text-sm text-gray-800 dark:text-gray-200 font-bold">{{
                categoryQuestionsCount
              }}</span>
            </div>
          </div>

          <h1
            class="ml-4 text-xl sm:text-2xl font-semibold tracking-tight text-gray-900 dark:text-gray-50"
          >
            Pytania z kategorii:
            <span class="text-indigo-600 dark:text-indigo-400"> {{ categoryLabel }} </span>
          </h1>
        </div>
      </div>
      <SearchBar v-model:search="searchQuery" placeholder="Szukaj po treści pytania lub ID..." />
    </div>
    <!-- Progress bar -->
    <div v-if="lastAttemptStats.total > 0" class="surface mb-5 p-4">
      <h2 class="text-sm font-semibold text-gray-900 dark:text-gray-100 mb-2">
        Ostatnie podejście
      </h2>
      <div class="flex justify-between mb-2 text-sm dark:text-gray-200">
        <span class="flex items-center gap-1.5">
          <span class="w-2.5 h-2.5 rounded-full bg-green-400"></span>
          Poprawne: {{ lastAttemptStats.correct }}
        </span>
        <span class="flex items-center gap-1.5">
          <span class="w-2.5 h-2.5 rounded-full bg-red-400"></span>
          Niepoprawne: {{ lastAttemptStats.wrong }}
        </span>
      </div>
      <div class="h-2.5 rounded-full bg-gray-100 dark:bg-gray-700 flex overflow-hidden">
        <div
          v-if="lastAttemptStats.correct > 0"
          :style="{ width: (lastAttemptStats.correct / lastAttemptStats.total) * 100 + '%' }"
          class="h-full transition-all duration-500 ease-out bg-green-400"
        ></div>
        <div
          v-if="lastAttemptStats.wrong > 0"
          :style="{ width: (lastAttemptStats.wrong / lastAttemptStats.total) * 100 + '%' }"
          class="h-full transition-all duration-500 ease-out bg-red-400"
        ></div>
      </div>
    </div>

    <!-- Actions section -->
    <div class="flex flex-wrap gap-3 mb-6">
      <!-- Przycisk Pobierz pytania - widoczny dla wszystkich -->
      <BaseButton color="green" size="md" @click="downloadQuestionsTxt">
        <div class="flex items-center">
          <img src="@/assets/icons/download.svg" alt="Pobierz" class="h-5 w-5 mr-2 icon-filter" />
          <span>Pobierz pytania</span>
        </div>
      </BaseButton>

      <!-- Przyciski widoczne tylko dla administratorów -->
      <template v-if="isAdmin">
        <!-- Przycisk Pokaż duplikaty -->
        <BaseButton
          :color="showDuplicates ? 'blue' : 'yellow'"
          size="md"
          @click="showDuplicates = !showDuplicates"
        >
          <div class="flex items-center">
            <img
              src="@/assets/icons/document-duplicate.svg"
              alt="Duplikaty"
              class="h-5 w-5 mr-2 icon-filter"
            />
            <span>{{ showDuplicates ? 'Pokaż wszystkie' : 'Pokaż duplikaty' }}</span>
          </div>
        </BaseButton>

        <!-- Przycisk Sortuj według opisu -->
        <!-- <BaseButton color="blue" size="md" @click="toggleSortByDescription">
          <div class="flex items-center">
            <img src="@/assets/icons/bars-3.svg" alt="Sortuj" class="h-5 w-5 mr-2 icon-filter" />
            <span>
              Sortuj według pytania
              <span v-if="sortByDescription">(A-Z)</span>
              <span v-else>(domyślnie)</span>
            </span>
          </div>
        </BaseButton> -->

        <!-- Przycisk Sortuj według pola "description" -->
        <BaseButton color="blue" size="md" @click="toggleSortByDescriptionField">
          <div class="flex items-center">
            <img
              src="@/assets/icons/bars-3.svg"
              alt="Sortuj opis"
              class="h-5 w-5 mr-2 icon-filter"
            />
            <span>
              Sortuj według pola "art"
              <span v-if="sortByDescriptionField">(A-Z)</span>
              <span v-else>(domyślnie)</span>
            </span>
          </div>
        </BaseButton>
        <!-- Przycisk Sortuj według treści pytania -->
        <BaseButton color="blue" size="md" @click="toggleSortByQuestion">
          <div class="flex items-center">
            <img
              src="@/assets/icons/bars-3.svg"
              alt="Sortuj pytanie"
              class="h-5 w-5 mr-2 icon-filter"
            />
            <span>
              Sortuj według pytania
              <span v-if="sortByQuestion">(A-Z)</span>
              <span v-else>(domyślnie)</span>
            </span>
          </div>
        </BaseButton>
        <!-- Przycisk Zaznacz/Odznacz wszystkie -->
        <BaseButton color="green" size="md" :loading="massFlagLoading" @click="toggleAllFlagged">
          <div class="flex items-center">
            <img src="@/assets/icons/check.svg" alt="Zaznacz" class="h-5 w-5 mr-2 icon-filter" />
            <span>
              {{
                areAllFlagged
                  ? 'Odznacz wszystkie jako niesprawdzone'
                  : 'Oznacz wszystkie jako sprawdzone'
              }}
            </span>
          </div>
        </BaseButton>
        <BaseButton
          :color="showOnlyUnflagged ? 'yellow' : 'blue'"
          size="md"
          @click="showOnlyUnflagged = !showOnlyUnflagged"
        >
          <div class="flex items-center">
            <img
              src="@/assets/icons/eye-slash.svg"
              alt="Niesprawdzone"
              class="h-5 w-5 mr-2 icon-filter"
            />
            <span>
              {{ showOnlyUnflagged ? 'Pokaż wszystkie' : 'Pokaż tylko niesprawdzone' }}
            </span>
          </div>
        </BaseButton>
      </template>
    </div>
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
      v-else-if="filteredQuestions.length === 0"
      class="surface flex flex-col items-center justify-center text-gray-500 dark:text-gray-400 p-12"
    >
      <img
        src="@/assets/icons/question-mark-circle.svg"
        alt="Brak pytań"
        class="w-14 h-14 mb-4 text-gray-400 dark:text-gray-500"
      />
      <p>Brak pytań w tej kategorii</p>
      <p class="text-sm text-gray-400 dark:text-gray-500 mt-2">
        Spróbuj zmienić kryteria wyszukiwania lub wybierz inną kategorię
      </p>
    </div>

    <!-- Questions list -->
    <div v-else class="question-split-wrap">
      <div
        class="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500 dark:text-gray-400"
        aria-label="Legenda oznaczeń pytań"
      >
        <span class="inline-flex items-center gap-1.5">
          <span class="h-2 w-2 rounded-full bg-green-500" aria-hidden="true"></span> Sprawdzone
        </span>
        <span class="inline-flex items-center gap-1.5">
          <span class="h-2 w-2 rounded-full bg-red-500" aria-hidden="true"></span> Złe
        </span>
        <span class="inline-flex items-center gap-1.5">
          <span class="h-2 w-2 rounded-full bg-yellow-500" aria-hidden="true"></span> Nie wiem
        </span>
      </div>

      <!-- Desktop: lista + szczegóły obok siebie -->
      <div v-if="isDesktop" class="question-split lg:grid lg:grid-cols-5 lg:gap-6">
        <div
          class="question-list-scroll min-w-0 lg:col-span-2 lg:overflow-y-auto overscroll-contain lg:py-1 lg:pl-1 lg:pr-2"
          @scroll.passive="handleDesktopListScroll"
        >
          <div v-for="q in visibleQuestions" :key="q.ID" class="py-1">
            <QuestionListRow
              :question="q"
              :selected="selectedQuestion && selectedQuestion.ID === q.ID"
              :last-attempt="lastAttemptMap[q.ID]"
              @select="selectQuestion"
            />
          </div>

          <div v-if="hasMoreDesktopQuestions" class="py-3 text-center">
            <BaseButton
              type="button"
              color="blue"
              variant="outline"
              size="sm"
              @click="showMoreDesktopQuestions"
            >
              Pokaż więcej ({{ sortedQuestions.length - visibleLimit }})
            </BaseButton>
          </div>

          <div
            v-if="isLoadingMore"
            class="text-center text-sm text-gray-500 dark:text-gray-400 py-4"
            aria-live="polite"
          >
            Wczytywanie pozostałych pytań… {{ localQuestions.length }}/{{ totalCount }}
          </div>
        </div>

        <aside class="hidden min-w-0 lg:col-span-3 lg:block">
          <div
            data-testid="question-editor-scroll"
            class="question-details-scroll overflow-y-auto overscroll-contain px-1 py-1 scroll-py-3"
          >
            <div v-if="isEditingQuestion && selectedQuestion" class="surface p-5">
              <QuestionEditor
                :question="selectedQuestion"
                :auto-mark-checked="
                  adminQuestionPrefs.autoEdit && adminQuestionPrefs.autoMarkChecked
                "
                :autofocus="editorAutofocus"
                @saved="handleInlineSaved"
                @cancel="isEditingQuestion = false"
                @conflict="handleConflict"
              />
            </div>
            <QuestionCard
              v-else-if="selectedQuestion"
              :question="selectedQuestion"
              :last-attempt-map="lastAttemptMap"
              inline-edit
              @toggle-flagged="toggleFlagged"
              @toggle-bad="toggleBad"
              @toggle-unknown="toggleUnknown"
              @deleted="onQuestionDeleted"
              @edited="onQuestionEdited"
              @request-edit="startInlineEdit"
            />
            <div
              v-else
              class="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-[var(--bg-subtle)] p-6 text-sm text-gray-500 dark:text-gray-400"
            >
              Wybierz pytanie z listy, aby zobaczyć odpowiedzi i opis.
            </div>
          </div>
        </aside>
      </div>

      <!-- Mobile: wirtualizowana lista kart + szczegóły w modalu -->
      <div v-else>
        <DynamicScroller
          :items="sortedQuestions"
          key-field="ID"
          :buffer="10"
          :page-mode="true"
          :min-item-size="96"
          v-slot="{ item: q, index }"
        >
          <DynamicScrollerItem
            :item="q"
            :active="true"
            :index="index"
            :size-dependencies="[q.question, q.category]"
          >
            <div class="py-1.5">
              <QuestionCard
                :question="q"
                :last-attempt-map="lastAttemptMap"
                compact
                @select="openMobileQuestion"
              />
            </div>
          </DynamicScrollerItem>
        </DynamicScroller>

        <div
          v-if="isLoadingMore"
          class="text-center text-sm text-gray-500 dark:text-gray-400 py-4"
          aria-live="polite"
        >
          Wczytywanie pozostałych pytań… {{ localQuestions.length }}/{{ totalCount }}
        </div>

        <BaseModal :show="!!mobileQuestion" @close="closeMobileQuestion">
          <template #header>
            <span class="text-base sm:text-xl">
              {{ mobileQuestion?.__pending ? 'Nowe pytanie' : `Pytanie ID ${mobileQuestion?.ID}` }}
            </span>
          </template>
          <div v-if="mobileQuestion" class="text-left">
            <QuestionEditor
              v-if="isEditingQuestion"
              :question="mobileQuestion"
              :auto-mark-checked="adminQuestionPrefs.autoEdit && adminQuestionPrefs.autoMarkChecked"
              :autofocus="editorAutofocus"
              @saved="handleInlineSaved"
              @cancel="isEditingQuestion = false"
              @conflict="handleConflict"
            />
            <QuestionCard
              v-else
              :question="mobileQuestion"
              :last-attempt-map="lastAttemptMap"
              inline-edit
              @toggle-flagged="toggleFlagged"
              @toggle-bad="toggleBad"
              @toggle-unknown="toggleUnknown"
              @deleted="onQuestionDeleted"
              @edited="onQuestionEdited"
              @request-edit="startInlineEdit"
            />
          </div>
        </BaseModal>
      </div>
    </div>
  </div>
</template>

<script setup>
import {
  ref,
  shallowRef,
  computed,
  nextTick,
  onMounted,
  onUnmounted,
  watch,
  inject,
  defineAsyncComponent,
} from 'vue';
import { useStore } from 'vuex';
import { useRoute } from 'vue-router';
import { useAdminQuestionPrefs } from '@/composables/useAdminQuestionPrefs';
const SearchBar = defineAsyncComponent(() => import('@/components/base/SearchBar.vue'));
const BaseButton = defineAsyncComponent(() => import('@/components/base/BaseButton.vue'));
const QuestionCard = defineAsyncComponent(() => import('@/components/questions/QuestionCard.vue'));
const QuestionListRow = defineAsyncComponent(
  () => import('@/components/questions/QuestionListRow.vue')
);
const QuestionEditor = defineAsyncComponent(
  () => import('@/components/questions/QuestionEditor.vue')
);
const BaseModal = defineAsyncComponent(() => import('@/components/base/BaseModal.vue'));
import apiClient from '@/api';
import { queueQuestionUpdate, queueQuestionsFlag } from '@/services/offlineSync';
import { getPendingQuestionCreates } from '@/utils/pendingQuestions';
import { markQuestionChecked } from '@/services/questionMarking';
import { getCachedQuestionsForCategory } from '@/services/questionsSync';
import { DynamicScroller, DynamicScrollerItem } from 'vue-virtual-scroller';
import 'vue-virtual-scroller/dist/vue-virtual-scroller.css';

// Wstrzykiwane zależności
const showAlert = inject('showAlert');

// Stan komponentu
const loading = ref(true);
const isLoadingMore = ref(false);
const totalCount = ref(0);
// Backend dopuszcza do 500 pytań na stronę — przy 30k pytań to 60 zamiast 150 żądań.
const PAGE_SIZE = 500;
const CONCURRENCY = 4;
const DESKTOP_PAGE_SIZE = 200;
const visibleLimit = ref(DESKTOP_PAGE_SIZE);
const searchQuery = ref('');
// Płytka reaktywność: przy 30k pytań głębokie proxy dla każdego obiektu jest
// kosztowne. Pytania traktujemy jako niemutowalne — zmiany podmieniamy przez
// nową tablicę/obiekt (patchLocalQuestion, onQuestionEdited).
const localQuestions = shallowRef([]);
const pendingQuestions = ref([]);
const showDuplicates = ref(false);
const sortByDescription = ref(false);
const massFlagLoading = ref(false);
const showOnlyUnflagged = ref(false);
// Dodaj forceUpdate tutaj, przed jego użyciem
const forceUpdate = ref(0);
const sortByDescriptionField = ref(false);
const sortByQuestion = ref(false);
const selectedQuestion = ref(null);
const mobileQuestion = ref(null);
const isEditingQuestion = ref(false);
const editorAutofocus = ref(false);
const isDesktop = ref(
  typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : false
);
let desktopMediaQuery = null;
let desktopMediaChangeHandler = null;

function selectQuestion(question) {
  if (selectedQuestion.value?.ID !== question.ID) isEditingQuestion.value = false;
  selectedQuestion.value = question;
  editorAutofocus.value = false;
  if (isAdmin.value && adminQuestionPrefs.autoEdit && !question.__pending) {
    isEditingQuestion.value = true;
  }
}

function openMobileQuestion(question) {
  if (mobileQuestion.value?.ID !== question.ID) isEditingQuestion.value = false;
  mobileQuestion.value = question;
  editorAutofocus.value = false;
  if (isAdmin.value && adminQuestionPrefs.autoEdit && !question.__pending) {
    isEditingQuestion.value = true;
  }
}

function autoMarkBeforeMove() {
  const question = selectedQuestion.value;
  if (!adminQuestionPrefs.autoEdit || !adminQuestionPrefs.autoMarkChecked) return;
  if (!isEditingQuestion.value || !question || question.__pending) return;
  if (question.flagged && !question.bad && !question.unknown) return;

  const optimistic = { ...question, flagged: true, bad: false, unknown: false };
  onQuestionEdited(optimistic, true);
  markQuestionChecked(question)
    .then((updated) => {
      if (updated?.ID) onQuestionEdited(updated, true);
    })
    .catch((error) => {
      console.warn('Nie udało się automatycznie oznaczyć pytania:', error);
    });
}

function moveQuestionSelection(delta) {
  const list = sortedQuestions.value;
  if (!list.length) return;

  const currentIndex = list.findIndex((q) => q.ID === selectedQuestion.value?.ID);
  const nextIndex =
    currentIndex === -1 ? (delta > 0 ? 0 : list.length - 1) : currentIndex + delta;
  if (nextIndex < 0 || nextIndex >= list.length) return;

  autoMarkBeforeMove();
  isEditingQuestion.value = Boolean(
    isAdmin.value && adminQuestionPrefs.autoEdit && !list[nextIndex].__pending
  );
  editorAutofocus.value = false;
  if (nextIndex >= visibleLimit.value) {
    visibleLimit.value = Math.min(list.length, nextIndex + DESKTOP_PAGE_SIZE);
  }
  selectedQuestion.value = list[nextIndex];

  nextTick(() => {
    const row = document.querySelector(
      `[data-question-id="${selectedQuestion.value?.ID}"]`
    );
    if (!row) return;
    row.scrollIntoView({ block: 'nearest' });
    const focusTarget = row.matches('[role="button"]') ? row : row.querySelector('[role="button"]');
    focusTarget?.focus();
  });
}

function closeMobileQuestion() {
  mobileQuestion.value = null;
  isEditingQuestion.value = false;
}

function startInlineEdit(question) {
  if (question?.__pending) return; // najpierw musi trafić na serwer
  if (question && question.ID) {
    selectedQuestion.value = question;
    if (!isDesktop.value) mobileQuestion.value = question;
  }
  editorAutofocus.value = true;
  isEditingQuestion.value = true;
}

function handleInlineSaved(updated) {
  isEditingQuestion.value = false;
  if (updated && updated.ID) {
    onQuestionEdited(updated);
    const kind = updated.unknown ? 'unknown' : updated.bad ? 'bad' : updated.flagged ? 'flagged' : 'saved';
    window.dispatchEvent(
      new CustomEvent('mascot-question-marked', { detail: { id: updated.ID, kind } })
    );
  }
}

function handleConflict(serverQuestion) {
  isEditingQuestion.value = false;
  if (serverQuestion && serverQuestion.ID) onQuestionEdited(serverQuestion, true);
}

// Store i router
const store = useStore();
const route = useRoute();
const { prefs: adminQuestionPrefs } = useAdminQuestionPrefs();

// Obliczane właściwości
const category = computed(() => route.params.category);
const categoryLabel = computed(() => (category.value === 'all' ? 'Wszystkie' : category.value));

const getQuestions = computed(() => store.getters['questions/getQuestions']);
const user = computed(() => store.getters['user/getUser']);
// Historia jest w osobnym getterze — `/users/me` i login celowo jej nie zwracają.
const history = computed(() => store.getters['user/getUserHistory'] || []);
const questionMap = computed(() => {
  const map = new Map();
  for (const q of getQuestions.value || []) {
    const id = q.ID ?? q.id ?? q.Id ?? q.id_question;
    if (id != null) map.set(String(id), q);
  }
  return map;
});
const questionForItem = (item) => questionMap.value.get(String(item?.id_questions));
const isAdmin = computed(() => user.value?.rola === 'admin');

const isDarkTheme = computed(() => {
  return (
    document.documentElement.classList.contains('dark') ||
    localStorage.getItem('theme') === 'dark' ||
    (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches)
  );
});

const lastAttempt = computed(() => {
  if (!history.value.length) return null;

  // Szukaj wpisu z pytaniami z tej kategorii (nowe sesje: type `exam`, stare: `egzamin`).
  const entry = [...history.value].reverse().find(
    (item) =>
      (item.type === 'quiz' || item.type === 'exam' || item.type === 'egzamin') &&
      (Array.isArray(item.list) ? item.list : []).some((row) => {
        const q = questionForItem(row);
        return category.value === 'all' || (q && q.category === category.value);
      })
  );

  if (!entry) return null;

  // Zwróć entry z listą ograniczoną do pytań z kategorii
  return {
    ...entry,
    list: (Array.isArray(entry.list) ? entry.list : []).filter((row) => {
      const q = questionForItem(row);
      return category.value === 'all' || (q && q.category === category.value);
    }),
  };
});

const lastAttemptMap = computed(() => {
  if (!lastAttempt.value) return {};

  const map = {};
  for (const item of lastAttempt.value.list) {
    if (typeof item.correct === 'boolean') {
      map[item.id_questions] = item.correct;
    } else if (item.answer) {
      const q = questionForItem(item);

      if (q) {
        const keys = ['answer_a', 'answer_b', 'answer_c', 'answer_d'];
        const correctIdx = keys.findIndex((k) => q[k] && (q[k].isCorrect || q[k].isCorret));
        const correctLetter = ['A', 'B', 'C', 'D'][correctIdx];
        map[item.id_questions] = item.answer === correctLetter;
      }
    }
  }

  return map;
});

const lastAttemptStats = computed(() => {
  if (!lastAttempt.value) return { total: 0, correct: 0, wrong: 0 };

  let total = 0,
    correct = 0,
    wrong = 0;

  for (const item of lastAttempt.value.list) {
    const q = questionForItem(item);

    if (category.value === 'all' || (q && q.category === category.value)) {
      total++;
      let isCorrect = null;

      if (typeof item.correct === 'boolean') {
        isCorrect = item.correct;
      } else if (item.answer && q) {
        const keys = ['answer_a', 'answer_b', 'answer_c', 'answer_d'];
        const correctIdx = keys.findIndex((k) => q[k] && (q[k].isCorrect || q[k].isCorret));
        const correctLetter = ['A', 'B', 'C', 'D'][correctIdx];
        isCorrect = item.answer === correctLetter;
      }

      if (isCorrect === true) correct++;
      else if (isCorrect === false) wrong++;
    }
  }

  return { total, correct, wrong };
});

const filteredQuestions = computed(() => {
  const pendingInCategory = pendingQuestions.value.filter(
    (q) => category.value === 'all' || q.category === category.value
  );
  const serverQuestions =
    category.value === 'all'
      ? localQuestions.value
      : localQuestions.value.filter((q) => q.category === category.value);

  // Pytania dodane offline pokazujemy na górze listy.
  let questions = [...pendingInCategory, ...serverQuestions];

  if (showOnlyUnflagged.value) {
    questions = questions.filter((q) => q.flagged === false);
  }

  if (!searchQuery.value) return showDuplicates.value ? duplicateQuestions.value : questions;

  const q = searchQuery.value.toLowerCase();
  const base = showDuplicates.value ? duplicateQuestions.value : questions;

  return base.filter(
    (item) =>
      (item.ID && item.ID.toString().includes(q)) ||
      (item.question && item.question.toLowerCase().includes(q))
  );
});

function refreshPendingQuestions() {
  pendingQuestions.value = getPendingQuestionCreates();
}

const duplicateQuestions = computed(() => {
  const questions =
    category.value === 'all'
      ? localQuestions.value
      : localQuestions.value.filter((q) => q.category === category.value);

  const map = {};
  for (const q of questions) {
    const norm = normalizeQuestion(q.question);
    if (!map[norm]) map[norm] = [];
    map[norm].push(q);
  }

  return Object.values(map)
    .filter((arr) => arr.length > 1)
    .flat()
    .sort((a, b) => a.question.localeCompare(b.question));
});

const sortedQuestions = computed(() => {
  const pending = filteredQuestions.value.filter((q) => q.__pending);
  let questions = filteredQuestions.value.filter((q) => !q.__pending);

  if (sortByQuestion.value) {
    questions.sort((a, b) => (a.question || '').localeCompare(b.question || ''));
  } else if (sortByDescriptionField.value) {
    questions.sort((a, b) => {
      const descA = (a.description || '').toLowerCase();
      const descB = (b.description || '').toLowerCase();
      return descA.localeCompare(descB);
    });
  } else if (sortByDescription.value) {
    questions.sort((a, b) => {
      const descA = (a.id || '').toLowerCase();
      const descB = (b.id || '').toLowerCase();
      if (descA !== descB) {
        return descA < descB ? -1 : 1;
      }
      const qA = (a.question || '').toLowerCase();
      const qB = (b.question || '').toLowerCase();
      return qA.localeCompare(qB);
    });
  } else {
    const idsInAttempt = new Set(
      lastAttempt.value
        ? lastAttempt.value.list
            .filter((item) => {
              const q = questionForItem(item);
              return category.value === 'all' || (q && q.category === category.value);
            })
            .map((item) => item.id_questions)
        : []
    );

    const wrong = [];
    const correct = [];
    const rest = [];

    for (const q of questions) {
      if (idsInAttempt.has(q.ID)) {
        if (lastAttemptMap.value[q.ID] === false) wrong.push(q);
        else if (lastAttemptMap.value[q.ID] === true) correct.push(q);
        else rest.push(q);
      } else {
        rest.push(q);
      }
    }

    questions = [...wrong, ...correct, ...rest];
  }

  return [...pending, ...questions];
});

// Desktop renderuje tylko okno listy (200 pozycji); przy 30k pytań pełne
// `v-for` tworzyłoby dziesiątki tysięcy komponentów i blokowało UI.
const visibleQuestions = computed(() => sortedQuestions.value.slice(0, visibleLimit.value));
const hasMoreDesktopQuestions = computed(
  () => sortedQuestions.value.length > visibleLimit.value
);

function showMoreDesktopQuestions() {
  visibleLimit.value = Math.min(
    sortedQuestions.value.length,
    visibleLimit.value + DESKTOP_PAGE_SIZE
  );
}

function handleDesktopListScroll(event) {
  if (!hasMoreDesktopQuestions.value) return;
  const element = event.currentTarget;
  if (!element) return;
  if (element.scrollTop + element.clientHeight >= element.scrollHeight - 300) {
    showMoreDesktopQuestions();
  }
}

watch(
  [
    category,
    searchQuery,
    showDuplicates,
    showOnlyUnflagged,
    sortByQuestion,
    sortByDescription,
    sortByDescriptionField,
  ],
  () => {
    visibleLimit.value = DESKTOP_PAGE_SIZE;
  }
);

const areAllFlagged = computed(() => {
  // Używamy forceUpdate jako zależności reaktywnej, ale nie wpływa ona na wynik
  forceUpdate.value;

  const questions =
    category.value === 'all'
      ? localQuestions.value
      : localQuestions.value.filter((q) => q.category === category.value);

  return questions.length > 0 && questions.every((q) => q.flagged);
});

const categoryQuestionsCount = computed(() => {
  return category.value === 'all'
    ? localQuestions.value.length
    : localQuestions.value.filter((q) => q.category === category.value).length;
});

const flaggedCount = computed(() => {
  const questions =
    category.value === 'all'
      ? localQuestions.value
      : localQuestions.value.filter((q) => q.category === category.value);

  return questions.filter((q) => q.flagged).length;
});

// Funkcje
function normalizeQuestion(text) {
  if (!text) return '';

  return text
    .trim()
    .replace(/[\s:.?!]+$/, '')
    .toLowerCase();
}

function downloadQuestionsTxt() {
  const questions = sortedQuestions.value;

  if (!questions.length) {
    showAlert('warning', 'Brak pytań do pobrania.');
    return;
  }

  let txt = '';
  questions.forEach((q, idx) => {
    txt += `${idx + 1}. ${q.ID}. ${q.question}\n`;

    const answers = [
      { key: 'A', obj: q.answer_a },
      { key: 'B', obj: q.answer_b },
      { key: 'C', obj: q.answer_c },
      { key: 'D', obj: q.answer_d },
    ];

    answers.forEach((ans) => {
      if (ans.obj && ans.obj.answer) {
        txt += `   ${ans.key}. ${ans.obj.answer}`;
        if (ans.obj.isCorret || ans.obj.isCorrect) txt += '   [poprawna]';
        txt += '\n';
      }
    });

    if (q.description) txt += `   Opis: ${q.description}\n`;
    txt += '\n';
  });

  try {
    const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pytania_${categoryLabel.value}.txt`;
    document.body.appendChild(a);
    a.click();

    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 100);

    showAlert('success', 'Pytania zostały pobrane.');
  } catch (e) {
    showAlert('error', 'Błąd podczas pobierania pytań.');
  }
}

function onQuestionDeleted(deletedQuestion, silent = false) {
  const hadQuestion = localQuestions.value.some((q) => q.ID === deletedQuestion.ID);
  localQuestions.value = localQuestions.value.filter((q) => q.ID !== deletedQuestion.ID);
  if (hadQuestion) totalCount.value = Math.max(0, totalCount.value - 1);
  if (selectedQuestion.value && selectedQuestion.value.ID === deletedQuestion.ID) {
    isEditingQuestion.value = false;
    selectedQuestion.value = localQuestions.value[0] || null;
  }
  if (mobileQuestion.value && mobileQuestion.value.ID === deletedQuestion.ID) {
    mobileQuestion.value = null;
  }
  if (!silent) showAlert('success', 'Pytanie zostało usunięte.');
}

function applyLocalQuestionPatches(patches) {
  if (!patches || patches.size === 0) return;
  localQuestions.value = localQuestions.value.map((q) => patches.get(q.ID) || q);
  if (selectedQuestion.value && patches.has(selectedQuestion.value.ID)) {
    selectedQuestion.value = patches.get(selectedQuestion.value.ID);
  }
  if (mobileQuestion.value && patches.has(mobileQuestion.value.ID)) {
    mobileQuestion.value = patches.get(mobileQuestion.value.ID);
  }
}

function patchLocalQuestion(id, patch) {
  const index = localQuestions.value.findIndex((q) => q.ID === id);
  if (index === -1) return null;
  const next = { ...localQuestions.value[index], ...patch };
  const copy = localQuestions.value.slice();
  copy[index] = next;
  localQuestions.value = copy;
  if (selectedQuestion.value?.ID === id) selectedQuestion.value = next;
  if (mobileQuestion.value?.ID === id) mobileQuestion.value = next;
  return next;
}

function onQuestionEdited(editedQuestion, silent = false) {
  const idx = localQuestions.value.findIndex((q) => q.ID === editedQuestion.ID);

  if (idx !== -1) {
    const stillInCategory =
      category.value === 'all' || editedQuestion.category === category.value;
    if (!stillInCategory) {
      // Pytanie zmieniło kategorię — znika z bieżącej listy bez przeładowania.
      localQuestions.value = localQuestions.value.filter((_, index) => index !== idx);
      totalCount.value = Math.max(0, totalCount.value - 1);
      if (selectedQuestion.value?.ID === editedQuestion.ID) {
        isEditingQuestion.value = false;
        selectedQuestion.value = localQuestions.value[0] || null;
      }
      if (mobileQuestion.value?.ID === editedQuestion.ID) {
        mobileQuestion.value = null;
      }
    } else {
      const copy = localQuestions.value.slice();
      copy[idx] = editedQuestion;
      localQuestions.value = copy;
      if (selectedQuestion.value && selectedQuestion.value.ID === editedQuestion.ID) {
        selectedQuestion.value = editedQuestion;
      }
      if (mobileQuestion.value && mobileQuestion.value.ID === editedQuestion.ID) {
        mobileQuestion.value = editedQuestion;
      }
    }
    if (!silent) showAlert('success', 'Pytanie zostało zaktualizowane.');
  } else {
    // Pytanie mogło właśnie zmienić kategorię na bieżącą (edycja w innym widoku).
    if (category.value === 'all' || editedQuestion.category === category.value) {
      onQuestionCreated(editedQuestion);
      return;
    }
    if (!silent) {
      showAlert('warning', 'Nie znaleziono pytania do edycji.');
    }
  }
}

async function toggleFlagged(q) {
  const prev = q.flagged;
  const nextFlagged = !prev;
  q = patchLocalQuestion(q.ID, { flagged: nextFlagged }) || { ...q, flagged: nextFlagged };
  if (nextFlagged) {
    window.dispatchEvent(
      new CustomEvent('mascot-question-marked', { detail: { id: q.ID, kind: 'flagged' } })
    );
  }

  if (navigator.onLine === false) {
    queueQuestionUpdate({ ...q });
    forceUpdate.value++;
    showAlert('info', 'Brak sieci — oznaczenie zapisane lokalnie i wysłane później.');
    return;
  }

  try {
    const updated = { ...q };
    if ('_id' in updated) delete updated._id;

    await apiClient.put(`/questions/${q.ID}`, updated);

    // Dodajemy wymuszenie ponownego renderowania
    forceUpdate.value++;

    showAlert(
      'success',
      updated.flagged ? 'Pytanie oznaczone jako sprawdzone' : 'Oznaczenie usunięte'
    );
  } catch (e) {
    if (!e?.response) {
      queueQuestionUpdate({ ...q });
      showAlert('info', 'Brak sieci — oznaczenie zapisane lokalnie i wysłane później.');
      return;
    }
    patchLocalQuestion(q.ID, { flagged: prev }); // Cofnij zmianę w razie błędu
    showAlert('error', 'Błąd podczas zmiany oznaczenia pytania');
  }
}

async function toggleBad(q) {
  const prev = q.bad;
  const nextBad = !prev;
  q = patchLocalQuestion(q.ID, { bad: nextBad }) || { ...q, bad: nextBad };
  if (nextBad) {
    window.dispatchEvent(
      new CustomEvent('mascot-question-marked', { detail: { id: q.ID, kind: 'bad' } })
    );
  }

  if (navigator.onLine === false) {
    queueQuestionUpdate({ ...q });
    showAlert('info', 'Brak sieci — oznaczenie zapisane lokalnie i wysłane później.');
    return;
  }

  try {
    const updated = { ...q };
    if ('_id' in updated) delete updated._id;

    await apiClient.put(`/questions/${q.ID}`, updated);
    showAlert('success', updated.bad ? 'Pytanie oznaczone jako złe' : 'Oznaczenie usunięte');
  } catch (e) {
    if (!e?.response) {
      queueQuestionUpdate({ ...q });
      showAlert('info', 'Brak sieci — oznaczenie zapisane lokalnie i wysłane później.');
      return;
    }
    patchLocalQuestion(q.ID, { bad: prev });
    showAlert('error', 'Błąd podczas zmiany oznaczenia "złe"');
  }
}

async function toggleUnknown(q) {
  const prev = q.unknown;
  const nextUnknown = !prev;
  q = patchLocalQuestion(q.ID, { unknown: nextUnknown }) || { ...q, unknown: nextUnknown };
  if (nextUnknown) {
    window.dispatchEvent(
      new CustomEvent('mascot-question-marked', { detail: { id: q.ID, kind: 'unknown' } })
    );
  }

  if (navigator.onLine === false) {
    queueQuestionUpdate({ ...q });
    showAlert('info', 'Brak sieci — oznaczenie zapisane lokalnie i wysłane później.');
    return;
  }

  try {
    const updated = { ...q };
    if ('_id' in updated) delete updated._id;

    await apiClient.put(`/questions/${q.ID}`, updated);
    showAlert(
      'success',
      updated.unknown ? 'Pytanie oznaczone jako "nie wiem"' : 'Oznaczenie usunięte'
    );
  } catch (e) {
    if (!e?.response) {
      queueQuestionUpdate({ ...q });
      showAlert('info', 'Brak sieci — oznaczenie zapisane lokalnie i wysłane później.');
      return;
    }
    patchLocalQuestion(q.ID, { unknown: prev });
    showAlert('error', 'Błąd podczas zmiany oznaczenia "nie wiem"');
  }
}

function toggleSortByDescriptionField() {
  sortByDescriptionField.value = !sortByDescriptionField.value;
  showAlert(
    'info',
    sortByDescriptionField.value
      ? 'Sortowanie według pola "description" (A-Z)'
      : 'Przywrócono domyślne sortowanie'
  );
}

function toggleSortByQuestion() {
  sortByQuestion.value = !sortByQuestion.value;
  showAlert(
    'info',
    sortByQuestion.value
      ? 'Sortowanie według treści pytania (A-Z)'
      : 'Przywrócono domyślne sortowanie'
  );
}

async function toggleAllFlagged() {
  const newValue = !areAllFlagged.value;
  massFlagLoading.value = true;

  // Pobierz wszystkie pytania z danej kategorii
  const questionsToUpdate =
    category.value === 'all'
      ? localQuestions.value
      : localQuestions.value.filter((q) => q.category === category.value);

  let toChange = [];
  if (newValue) {
    // Oznacz tylko te, które NIE są oznaczone jako sprawdzone
    toChange = questionsToUpdate.filter((q) => !q.flagged);
  } else {
    // Odznacz WSZYSTKIE
    toChange = questionsToUpdate;
  }

  // Optymistycznie zaktualizuj lokalny stan nowymi obiektami (shallowRef).
  const changedById = new Map();
  for (const q of toChange) {
    changedById.set(q.ID, { ...q, flagged: newValue });
  }
  applyLocalQuestionPatches(changedById);

  const payload = {
    flagged: newValue,
    category: category.value === 'all' ? null : category.value,
  };
  try {
    const res = await apiClient.put('/questions/flagged', payload);
    const changedCount = Number(res?.data?.modifiedCount ?? toChange.length);
    showAlert(
      'success',
      newValue
        ? `Oznaczono wszystkie pytania (${changedCount}) jako sprawdzone`
        : `Usunięto oznaczenie "sprawdzone" ze wszystkich pytań (${changedCount})`
    );
  } catch (e) {
    if (navigator.onLine === false || !e?.response) {
      queueQuestionsFlag(payload);
      showAlert(
        'info',
        'Brak sieci — masowe oznaczenie zapisane lokalnie i wysłane później.',
        5000
      );
      return;
    }
    // Cofnij optymistyczną zmianę — toChange wskazuje poprzednie obiekty.
    const revertById = new Map(toChange.map((q) => [q.ID, q]));
    applyLocalQuestionPatches(revertById);
    const message = e?.response?.data?.message || e?.message;
    showAlert(
      'error',
      `Błąd podczas aktualizacji pytań${message ? `: ${message}` : ''}`
    );
  } finally {
    massFlagLoading.value = false;
  }
}

// Inicjalizacja
let categoryLoadId = 0;
async function loadQuestions({ preferCache = true, silent = false } = {}) {
  const loadId = ++categoryLoadId;
  const encodedCategory = encodeURIComponent(category.value);
  if (!silent) loading.value = true;

  // 1. Lokalny cache PWA - natychmiastowy render bez czekania na sieć.
  // Działa też dla `all` (wszystkie pytania z IndexedDB) — przy 30k pytań
  // nie pobieramy wtedy 60 stron z API.
  if (preferCache && category.value) {
    try {
      const cached = await getCachedQuestionsForCategory(category.value);
      if (loadId !== categoryLoadId) return;
      if (Array.isArray(cached) && cached.length > 0) {
        localQuestions.value = [...cached].sort((a, b) => Number(a.ID) - Number(b.ID));
        totalCount.value = cached.length;
        loading.value = false;
        return;
      }
    } catch (e) {
      // Brak cache - lecimy do API.
    }
  }

  try {
    // Pierwsza porcja: szybki pierwszy render.
    const first = await apiClient.get(
      `/questions/category/${encodedCategory}?page=1&limit=${PAGE_SIZE}`,
      { noCache: true }
    );
    if (loadId !== categoryLoadId) return;
    localQuestions.value = Array.isArray(first.data) ? first.data : [];
    totalCount.value = Number(first.headers['x-total-count'] || localQuestions.value.length);
    loading.value = false;

    // Reszta w tle — z ograniczoną współbieżnością, żeby przy 30k pytań nie
    // wysyłać dziesiątek równoległych żądań i nie zapchać limitera API.
    const pages = Math.ceil(totalCount.value / PAGE_SIZE);
    if (pages > 1) {
      isLoadingMore.value = true;
      const pageNumbers = Array.from({ length: pages - 1 }, (_, idx) => idx + 2);
      const results = new Array(pageNumbers.length);
      let cursor = 0;
      const worker = async () => {
        while (cursor < pageNumbers.length) {
          const index = cursor;
          cursor += 1;
          const page = pageNumbers[index];
          try {
            const response = await apiClient.get(
              `/questions/category/${encodedCategory}?page=${page}&limit=${PAGE_SIZE}`,
              { noCache: true }
            );
            results[index] = { status: 'fulfilled', value: response };
          } catch (error) {
            results[index] = { status: 'rejected', reason: error };
          }
        }
      };
      await Promise.all(
        Array.from({ length: Math.min(CONCURRENCY, pageNumbers.length) }, () => worker())
      );
      if (loadId !== categoryLoadId) return;
      const rest = results
        .filter((result) => result?.status === 'fulfilled')
        .flatMap((result) => (Array.isArray(result.value.data) ? result.value.data : []));
      if (rest.length) {
        localQuestions.value = [...localQuestions.value, ...rest].sort(
          (a, b) => (a.ID || 0) - (b.ID || 0)
        );
      }
      if (results.some((result) => result?.status !== 'fulfilled')) {
        showAlert('warning', 'Nie udało się wczytać części pytań. Odśwież stronę.');
      }
    }
  } catch (error) {
    if (loadId !== categoryLoadId) return;
    if (!silent) {
      showAlert('error', 'Błąd podczas ładowania pytań');
      localQuestions.value = [];
    }
    loading.value = false;
  } finally {
    if (loadId === categoryLoadId) isLoadingMore.value = false;
  }
}

function onQuestionCreated(createdQuestion) {
  if (!createdQuestion || createdQuestion.ID == null) return;
  if (
    category.value !== 'all' &&
    createdQuestion.category !== category.value
  ) {
    return;
  }
  if (localQuestions.value.some((q) => q.ID === createdQuestion.ID)) return;
  const current = localQuestions.value;
  const insertAt = current.findIndex(
    (q) => (Number(q.ID) || 0) > (Number(createdQuestion.ID) || 0)
  );
  if (insertAt === -1) {
    localQuestions.value = [...current, createdQuestion];
  } else {
    localQuestions.value = [
      ...current.slice(0, insertAt),
      createdQuestion,
      ...current.slice(insertAt),
    ];
  }
  totalCount.value += 1;
}

function handleQuestionsRealtime(event) {
  const detail = event.detail || {};
  if (detail.type === 'update' && detail.question) {
    onQuestionEdited(detail.question, true);
    return;
  }
  if (detail.type === 'delete' && detail.ID) {
    onQuestionDeleted({ ID: detail.ID }, true);
    return;
  }
  if (detail.type === 'create' && detail.question) {
    onQuestionCreated(detail.question);
    return;
  }
  if (detail.type === 'bulk' && detail.action === 'flag') {
    const targetCategory = detail.category || 'all';
    const affectsView =
      targetCategory === 'all' ||
      category.value === 'all' ||
      targetCategory === category.value;
    if (affectsView) {
      const nextFlagged = Boolean(detail.flagged);
      const patches = new Map();
      for (const q of localQuestions.value) {
        if (
          (targetCategory === 'all' || q.category === targetCategory) &&
          q.flagged !== nextFlagged
        ) {
          patches.set(q.ID, { ...q, flagged: nextFlagged });
        }
      }
      applyLocalQuestionPatches(patches);
    }
    return;
  }
  // Po imporcie/czyszczeniu cache może być jeszcze nieodświeżony — bierzemy API,
  // ale bez czyszczenia listy i bez pełnoekranowego spinnera.
  loadQuestions({ preferCache: false, silent: true });
}

function handlePageShortcut(event) {
  const active = document.activeElement;
  const typing =
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(active?.tagName) ||
    active?.isContentEditable === true;

  if (event.key === 'Escape' && isEditingQuestion.value) {
    isEditingQuestion.value = false;
    return;
  }

  if (event.metaKey || event.ctrlKey || event.altKey) return;

  if (
    (event.key === 'ArrowDown' || event.key === 'ArrowUp') &&
    !typing &&
    isDesktop.value &&
    !active?.closest?.('[data-question-editor]') &&
    !document.querySelector('[role="dialog"]')
  ) {
    event.preventDefault();
    moveQuestionSelection(event.key === 'ArrowDown' ? 1 : -1);
    return;
  }

  if (
    (event.key === 'e' || event.key === 'E') &&
    !typing &&
    isDesktop.value &&
    isAdmin.value &&
    !isEditingQuestion.value &&
    selectedQuestion.value
  ) {
    event.preventDefault();
    startInlineEdit(selectedQuestion.value);
  }
}

onMounted(() => {
  refreshPendingQuestions();
  window.addEventListener('offline-queue-changed', refreshPendingQuestions);
  loadQuestions();
  window.addEventListener('questions-changed', handleQuestionsRealtime);
  window.addEventListener('keydown', handlePageShortcut);

  if (typeof window !== 'undefined') {
    desktopMediaQuery = window.matchMedia('(min-width: 1024px)');
    desktopMediaChangeHandler = (event) => {
      isDesktop.value = event.matches;
      if (event.matches) {
        selectedQuestion.value = sortedQuestions.value[0] || null;
      } else {
        selectedQuestion.value = null;
      }
    };
    if (desktopMediaQuery.addEventListener) {
      desktopMediaQuery.addEventListener('change', desktopMediaChangeHandler);
    } else {
      desktopMediaQuery.addListener(desktopMediaChangeHandler);
    }
  }
});

onUnmounted(() => {
  window.removeEventListener('offline-queue-changed', refreshPendingQuestions);
  window.removeEventListener('questions-changed', handleQuestionsRealtime);
  window.removeEventListener('keydown', handlePageShortcut);
  if (desktopMediaQuery && desktopMediaChangeHandler) {
    if (desktopMediaQuery.removeEventListener) {
      desktopMediaQuery.removeEventListener('change', desktopMediaChangeHandler);
    } else {
      desktopMediaQuery.removeListener(desktopMediaChangeHandler);
    }
  }
});

// Zaznaczenie domyślne / po zmianie listy (desktop).
watch(
  () => sortedQuestions.value,
  (list) => {
    if (!isDesktop.value) return;
    const stillExists =
      selectedQuestion.value && list.some((q) => q.ID === selectedQuestion.value.ID);
    if (!stillExists) {
      isEditingQuestion.value = false;
      editorAutofocus.value = false;
      selectedQuestion.value = list[0] || null;
      if (
        adminQuestionPrefs.autoEdit &&
        isAdmin.value &&
        selectedQuestion.value &&
        !selectedQuestion.value.__pending
      ) {
        isEditingQuestion.value = true;
      }
    }
  },
  { immediate: true }
);

watch(
  () => adminQuestionPrefs.autoEdit,
  (enabled) => {
    if (
      enabled &&
      isDesktop.value &&
      isAdmin.value &&
      selectedQuestion.value &&
      !selectedQuestion.value.__pending &&
      !isEditingQuestion.value
    ) {
      editorAutofocus.value = false;
      isEditingQuestion.value = true;
    }
  }
);

// Obserwuj zmiany w lastAttempt i aktualizuj localQuestions
watch(lastAttempt, (newAttempt) => {
  if (!newAttempt) return;

  const byId = new Map(localQuestions.value.map((q) => [q.ID, q]));
  const patches = new Map();
  for (const item of newAttempt.list) {
    const q = byId.get(item.id_questions);
    if (!q) continue;

    let value;
    if (typeof item.correct === 'boolean') {
      value = item.correct;
    } else if (item.answer) {
      const keys = ['answer_a', 'answer_b', 'answer_c', 'answer_d'];
      const correctIdx = keys.findIndex((k) => q[k] && (q[k].isCorrect || q[k].isCorret));
      const correctLetter = ['A', 'B', 'C', 'D'][correctIdx];
      value = item.answer === correctLetter;
    }
    if (typeof value === 'boolean' && q.userAnswerCorrect !== value) {
      patches.set(q.ID, { ...q, userAnswerCorrect: value });
    }
  }
  if (patches.size === 0) return;
  applyLocalQuestionPatches(patches);
});

// Dodaj computed property do sprawdzania, czy użytkownik jest adminem
</script>

<style>
@keyframes fadeIn {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

/* Dodanie filtra dla ikon w trybie jasnym i ciemnym */
.icon-filter {
  filter: brightness(0) saturate(100%);
}

/* W trybie ciemnym zmieniamy kolor ikon na biały */
:root.dark .icon-filter,
.dark .icon-filter {
  filter: brightness(0) saturate(100%) invert(1);
}

/* Dla ikon już w przycisku o ciemnym tle */
.bg-green-500 .icon-filter,
.bg-indigo-500 .icon-filter,
.bg-yellow-500 .icon-filter,
.bg-red-500 .icon-filter {
  filter: brightness(0) saturate(100%) invert(1);
}

@media (min-width: 1024px) {
  .question-view-shell {
    height: calc(100dvh - 3.5rem);
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }
  .question-view-shell > * {
    flex-shrink: 0;
  }
  .question-split-wrap {
    display: flex;
    flex: 1 1 auto;
    min-height: 0;
    flex-direction: column;
  }
  .question-split-wrap > :not(.question-split) {
    flex-shrink: 0;
  }
  .question-split {
    flex: 1 1 auto;
    min-height: 0;
    overflow: hidden;
    grid-template-rows: minmax(0, 1fr);
  }
  .question-split > * {
    min-height: 0;
  }
  .question-list-scroll,
  .question-details-scroll {
    height: 100%;
    min-height: 0;
    overflow-y: auto;
  }
}
</style>
