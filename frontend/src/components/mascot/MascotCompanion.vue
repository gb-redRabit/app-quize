<template>
  <div class="hidden lg:flex fixed bottom-20 right-4 z-30 flex-col items-end gap-2">
    <transition
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="translate-x-6 opacity-0"
      enter-to-class="translate-x-0 opacity-100"
      leave-active-class="transition duration-150 ease-in"
      leave-from-class="translate-x-0 opacity-100"
      leave-to-class="translate-x-6 opacity-0"
    >
      <div v-if="expanded" class="w-[248px] overflow-visible">
        <DwarfLawyerMascot bubble-side="left" :height="184" />
      </div>
    </transition>

    <button
      type="button"
      data-testid="mascot-toggle"
      class="flex h-11 items-center gap-2 rounded-full border px-4 text-xs font-semibold shadow-lg transition-colors"
      style="
        background-color: var(--bg-bento);
        border-color: var(--border-bento);
        color: var(--text-primary);
      "
      :aria-expanded="expanded"
      :aria-label="expanded ? 'Schowaj krasnoludka' : 'Krasnoludek — pokaż maskotkę'"
      @click="toggle"
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        class="h-4 w-4"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        aria-hidden="true"
      >
        <path stroke-linecap="round" stroke-linejoin="round" d="M5 10h14M7 10V7a5 5 0 0110 0v3M4 10h16l-1.2 10H5.2L4 10z" />
      </svg>
      <span>{{ expanded ? 'Schowaj' : 'Krasnoludek' }}</span>
    </button>
  </div>
</template>

<script setup>
import { ref } from 'vue';
import DwarfLawyerMascot from './DwarfLawyerMascot.vue';

const STORAGE_KEY = 'mascot-companion-open';
const expanded = ref(readExpanded());

function readExpanded() {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function toggle() {
  expanded.value = !expanded.value;
  try {
    localStorage.setItem(STORAGE_KEY, expanded.value ? '1' : '0');
  } catch {
    // localStorage może być zablokowany — stan zostaje w pamięci.
  }
}
</script>
