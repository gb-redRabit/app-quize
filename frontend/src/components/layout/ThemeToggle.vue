<template>
  <button
    type="button"
    class="grid h-11 w-11 place-items-center rounded-xl border border-gray-200 bg-white text-gray-600 shadow-sm transition-colors hover:bg-gray-100 hover:text-gray-900 dark:border-gray-700 dark:bg-[var(--bg-bento)] dark:text-gray-300 dark:hover:bg-[var(--bg-subtle)] dark:hover:text-gray-100"
    :aria-label="isDark ? 'Włącz jasny motyw' : 'Włącz ciemny motyw'"
    :title="isDark ? 'Jasny motyw' : 'Ciemny motyw'"
    @click="toggle"
  >
    <svg
      v-if="isDark"
      class="h-5 w-5"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="4" stroke-width="2" />
      <path
        stroke-linecap="round"
        stroke-width="2"
        d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"
      />
    </svg>
    <svg
      v-else
      class="h-5 w-5"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      aria-hidden="true"
    >
      <path
        stroke-linecap="round"
        stroke-linejoin="round"
        stroke-width="2"
        d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z"
      />
    </svg>
  </button>
</template>

<script setup>
import { computed } from 'vue';
import { useStore } from 'vuex';

const store = useStore();
const isDark = computed(() => Boolean(store.getters['ui/isDarkTheme']));

function toggle() {
  store.dispatch('ui/setTheme', isDark.value ? 'light' : 'dark');
}
</script>
