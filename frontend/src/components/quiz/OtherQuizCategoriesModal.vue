<template>
  <BaseModal :show="show" @close="close" autofocus-selector='input[type="checkbox"]'>
    <template #header>
      <h2 class="text-lg font-semibold tracking-tight">Własny zestaw</h2>
    </template>

    <div class="space-y-5">
      <p class="text-sm text-gray-600 dark:text-gray-300">
        Quiz bez limitu czasu. Zaznacz kategorie i wybierz liczbę pytań — losujemy je
        z puli błędnych i jeszcze nieodpowiedzianych.
      </p>

      <div
        v-if="!categories || categories.length === 0"
        class="rounded-xl border border-dashed border-gray-300 p-4 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400"
      >
        Brak dostępnych kategorii.
      </div>

      <template v-else>
        <section
          class="rounded-xl border border-gray-200 dark:border-gray-700"
          aria-labelledby="custom-set-categories-label"
        >
          <div class="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 p-3 dark:border-gray-700">
            <h3 id="custom-set-categories-label" class="text-sm font-semibold">
              Kategorie
            </h3>
            <div class="flex items-center gap-1">
              <BaseButton
                color="gray"
                variant="ghost"
                size="sm"
                :disabled="selectedCategories.length === categories.length"
                @click="selectAll"
              >
                Zaznacz wszystkie
              </BaseButton>
              <BaseButton
                color="gray"
                variant="ghost"
                size="sm"
                :disabled="selectedCategories.length === 0"
                @click="clearSelection"
              >
                Wyczyść
              </BaseButton>
            </div>
          </div>

          <div
            class="grid max-h-[42vh] grid-cols-1 gap-2 overflow-y-auto overscroll-contain p-3 sm:grid-cols-2"
            role="group"
            aria-labelledby="custom-set-categories-label"
          >
            <label
              v-for="category in categories"
              :key="category"
              class="flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors"
              :class="
                selectedCategories.includes(category)
                  ? 'border-indigo-400 bg-indigo-50 dark:border-indigo-600 dark:bg-indigo-900/30'
                  : 'border-gray-200 hover:border-gray-300 dark:border-gray-700 dark:hover:border-gray-600'
              "
            >
              <input
                v-model="selectedCategories"
                type="checkbox"
                :value="category"
                class="mt-0.5 h-4 w-4 shrink-0 rounded border-gray-300 text-indigo-700 focus:ring-2 focus:ring-indigo-600 dark:border-gray-600 dark:bg-[var(--bg-bento)]"
              />
              <span class="min-w-0 flex-1">
                <span class="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                  <span class="text-sm font-medium text-gray-900 dark:text-gray-100">
                    {{ category }}
                  </span>
                  <span class="text-xs font-medium text-gray-600 dark:text-gray-300">
                    {{ availableFor(category) }} / {{ totalFor(category) }} do zrobienia
                  </span>
                </span>
                <span
                  v-if="categoryStats[category]"
                  class="mt-2 flex h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700"
                  aria-hidden="true"
                >
                  <span
                    class="h-full bg-green-600 dark:bg-green-400"
                    :style="{ width: `${getCorrectPercentage(category)}%` }"
                  ></span>
                  <span
                    class="h-full bg-red-600 dark:bg-red-400"
                    :style="{ width: `${getWrongPercentage(category)}%` }"
                  ></span>
                </span>
                <span class="mt-1 block text-xs text-gray-600 dark:text-gray-300">
                  Poprawne: {{ categoryStats[category]?.correct || 0 }} · Błędne:
                  {{ categoryStats[category]?.wrong || 0 }}
                </span>
              </span>
            </label>
          </div>
        </section>

        <section
          class="rounded-xl border border-gray-200 p-3 dark:border-gray-700"
          aria-labelledby="custom-set-count-label"
        >
          <label
            id="custom-set-count-label"
            for="custom-set-count"
            class="block text-sm font-semibold"
          >
            Liczba pytań
          </label>
          <div class="mt-2 flex flex-wrap items-center gap-2">
            <input
              id="custom-set-count"
              v-model.number="questionCount"
              type="number"
              min="1"
              max="2000"
              step="1"
              inputmode="numeric"
              class="h-11 w-28 rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 focus:border-indigo-600 focus:outline-hidden focus:ring-2 focus:ring-indigo-600 dark:border-gray-600 dark:bg-[var(--bg-bento)] dark:text-gray-100"
              @input="countTouched = true"
            />
            <BaseButton
              v-for="preset in PRESETS"
              :key="preset"
              color="gray"
              variant="outline"
              size="sm"
              :disabled="preset > availableCount"
              @click="selectPreset(preset)"
            >
              {{ preset }}
            </BaseButton>
          </div>
          <p class="mt-2 text-sm text-gray-700 dark:text-gray-200" aria-live="polite">
            <template v-if="selectedCategories.length === 0">
              Zaznacz co najmniej jedną kategorię.
            </template>
            <template v-else-if="availableCount === 0">
              Wybrane kategorie nie mają pytań do powtórki.
            </template>
            <template v-else-if="effectiveCount === 0">
              Podaj liczbę pytań większą od zera.
            </template>
            <template v-else>
              Wybrano {{ selectedCategories.length }}
              {{ pluralizePl(selectedCategories.length, 'kategorię', 'kategorie', 'kategorii') }}
              · dostępne {{ availableCount }} pytań · rozpocznie się
              {{ effectiveCount }}.
            </template>
          </p>
        </section>
      </template>
    </div>

    <template #footer>
      <BaseButton color="gray" @click="close">Anuluj</BaseButton>
      <BaseButton color="blue" :disabled="!canStart" @click="start">
        Rozpocznij{{ canStart ? ` (${effectiveCount})` : '' }}
      </BaseButton>
    </template>
  </BaseModal>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import BaseModal from '@/components/base/BaseModal.vue';
import BaseButton from '@/components/base/BaseButton.vue';
import { pluralizePl } from '@/utils/pluralize';

const PRESETS = [10, 25, 50, 100];

const props = defineProps({
  show: {
    type: Boolean,
    required: true,
  },
  categories: {
    type: Array,
    default: () => [],
  },
  categoryStats: {
    type: Object,
    default: () => ({}),
  },
});

const emit = defineEmits(['close', 'start-quiz']);

const selectedCategories = ref([]);
const questionCount = ref(50);
const countTouched = ref(false);

const statsFor = (category) => props.categoryStats[category] || null;

const availableFor = (category) => {
  const stats = statsFor(category);
  if (!stats) return 0;
  return Math.max(0, (stats.wrong || 0) + (stats.notDone || 0));
};

const totalFor = (category) => {
  const stats = statsFor(category);
  if (!stats) return 0;
  return (stats.correct || 0) + (stats.wrong || 0) + (stats.notDone || 0);
};

const availableCount = computed(() =>
  selectedCategories.value.reduce((sum, category) => sum + availableFor(category), 0)
);

const effectiveCount = computed(() => {
  const count = Number(questionCount.value);
  if (!Number.isSafeInteger(count) || count < 1) return 0;
  if (availableCount.value === 0) return count;
  return Math.min(count, availableCount.value);
});

const canStart = computed(
  () => selectedCategories.value.length > 0 && availableCount.value > 0 && effectiveCount.value > 0
);

const getCorrectPercentage = (category) => {
  const stats = statsFor(category);
  if (!stats) return 0;
  const total = (stats.correct || 0) + (stats.wrong || 0);
  if (total === 0) return 0;
  return ((stats.correct || 0) / total) * 100;
};

const getWrongPercentage = (category) => {
  const stats = statsFor(category);
  if (!stats) return 0;
  const total = (stats.correct || 0) + (stats.wrong || 0);
  if (total === 0) return 0;
  return ((stats.wrong || 0) / total) * 100;
};

const selectAll = () => {
  selectedCategories.value = props.categories.slice();
};

const clearSelection = () => {
  selectedCategories.value = [];
};

const selectPreset = (preset) => {
  countTouched.value = true;
  questionCount.value = preset;
};

const close = () => {
  emit('close');
};

const start = () => {
  if (!canStart.value) return;
  emit('start-quiz', [...selectedCategories.value], effectiveCount.value);
};

watch(
  () => props.show,
  (visible) => {
    if (!visible) return;
    selectedCategories.value = [];
    questionCount.value = 50;
    countTouched.value = false;
  }
);

watch(availableCount, (count) => {
  if (count <= 0 || countTouched.value) return;
  questionCount.value = Math.min(50, count);
});
</script>
