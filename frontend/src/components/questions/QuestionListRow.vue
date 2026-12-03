<template>
  <div
    class="surface overflow-hidden transition-all duration-200"
    :data-question-id="question.ID"
    :class="[
      selected ? 'ring-2 ring-indigo-400 dark:ring-indigo-600' : '',
      lastAttempt === true
        ? 'border-l-4 border-green-400 dark:border-green-500'
        : lastAttempt === false
          ? 'border-l-4 border-red-400 dark:border-red-500'
          : '',
    ]"
  >
    <div
      class="flex items-start gap-2 p-4 transition-colors hover:bg-indigo-50 dark:hover:bg-gray-700"
    >
      <button
        type="button"
        role="button"
        class="flex min-w-0 flex-1 items-start rounded-lg text-left focus:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500"
        :aria-current="selected ? 'true' : undefined"
        @click="$emit('select', question)"
      >
        <span
          v-if="question.__pending"
          class="mt-0.5 shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-900/50 dark:text-amber-200"
        >
          Nowe
        </span>
        <span
          v-else
          class="mt-1 shrink-0 font-mono text-sm text-gray-500 dark:text-gray-400"
          style="min-width: 36px"
        >
          {{ question.ID }}
        </span>
        <span class="min-w-0 flex-grow">
          <span class="block text-sm font-medium text-gray-800 dark:text-gray-200 sm:text-base">
            {{ question.question }}
          </span>
          <span class="mt-1 flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
            <span class="truncate">
              Kategoria: <span class="font-medium">{{ question.category || 'Bez kategorii' }}</span>
            </span>
            <span
              v-if="question.flagged || question.bad || question.unknown"
              class="flex shrink-0 items-center gap-1"
              aria-hidden="true"
            >
              <span
                v-if="question.flagged"
                class="h-2 w-2 rounded-full bg-green-500"
                title="Sprawdzone"
              ></span>
              <span v-if="question.bad" class="h-2 w-2 rounded-full bg-red-500" title="Złe"></span>
              <span
                v-if="question.unknown"
                class="h-2 w-2 rounded-full bg-yellow-500"
                title="Nie wiem"
              ></span>
            </span>
          </span>
        </span>
        <span class="ml-2 flex shrink-0 items-center justify-center">
          <span
            class="flex h-8 w-8 items-center justify-center rounded-full bg-gray-100 transition-colors duration-300 dark:bg-gray-700"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              class="h-5 w-5 text-gray-500 transition-transform duration-300 dark:text-gray-300"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              aria-hidden="true"
            >
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M19 9l-7 7-7-7"
              />
            </svg>
          </span>
        </span>
      </button>
    </div>

    <div v-if="$slots.actions" class="sm:hidden px-4 pb-3">
      <slot name="actions"></slot>
    </div>
  </div>
</template>

<script setup>
defineProps({
  question: {
    type: Object,
    required: true,
  },
  selected: {
    type: Boolean,
    default: false,
  },
  lastAttempt: {
    default: null,
  },
});

defineEmits(['select']);
</script>
