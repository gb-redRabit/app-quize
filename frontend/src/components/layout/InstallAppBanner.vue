<template>
  <div
    v-if="visible"
    class="bento-glass fixed left-1/2 z-40 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 p-3 flex items-center gap-3 bottom-[calc(6.25rem+env(safe-area-inset-bottom))] lg:bottom-6"
    role="region"
    aria-label="Instalacja aplikacji"
  >
    <span
      class="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300"
      aria-hidden="true"
    >
      <svg class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path
          stroke-linecap="round"
          stroke-linejoin="round"
          stroke-width="2"
          d="M12 4v10m0 0l-4-4m4 4l4-4M5 17v1a2 2 0 002 2h10a2 2 0 002-2v-1"
        />
      </svg>
    </span>

    <div class="min-w-0 flex-1">
      <p class="text-sm font-semibold text-gray-800 dark:text-gray-100">
        {{ iosHint ? 'Dodaj do ekranu głównego' : 'Zainstaluj Quiz App' }}
      </p>
      <p class="text-xs text-gray-600 dark:text-gray-300">
        <template v-if="iosHint">
          W Safari: Udostępnij → Dodaj do ekranu początkowego.
        </template>
        <template v-else> Szybki dostęp i praca offline. </template>
      </p>
    </div>

    <button
      v-if="!iosHint"
      type="button"
      class="h-9 shrink-0 rounded-lg bg-indigo-700 px-3 text-sm font-medium text-white transition-colors hover:bg-indigo-800"
      @click="install"
    >
      Zainstaluj
    </button>
    <button
      v-else
      type="button"
      class="h-9 shrink-0 rounded-lg bg-indigo-700 px-3 text-sm font-medium text-white transition-colors hover:bg-indigo-800"
      @click="dismiss"
    >
      Rozumiem
    </button>
    <button
      type="button"
      class="h-9 w-9 shrink-0 rounded-lg text-gray-600 transition-colors hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700"
      aria-label="Zamknij propozycję instalacji"
      @click="dismiss"
    >
      ✕
    </button>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import {
  dismissInstallPrompt,
  initInstallPrompt,
  installPromptAvailable,
  iosInstallHint,
  isInstallDismissed,
  promptInstall,
} from '@/services/pwa';

const SHOW_DELAY_MS = 2000;
const visible = ref(false);
const iosHint = computed(() => iosInstallHint.value);
let timer = null;

function clearTimer() {
  if (timer) clearTimeout(timer);
  timer = null;
}

function scheduleShow() {
  clearTimer();
  if (isInstallDismissed()) {
    visible.value = false;
    return;
  }
  if (!installPromptAvailable.value && !iosInstallHint.value) {
    visible.value = false;
    return;
  }
  timer = setTimeout(() => {
    if (!isInstallDismissed() && (installPromptAvailable.value || iosInstallHint.value)) {
      visible.value = true;
    }
  }, SHOW_DELAY_MS);
}

function dismiss() {
  clearTimer();
  visible.value = false;
  dismissInstallPrompt();
}

async function install() {
  const outcome = await promptInstall();
  if (outcome === 'accepted') {
    clearTimer();
    visible.value = false;
  } else {
    dismiss();
  }
}

onMounted(() => {
  initInstallPrompt();
  scheduleShow();
});

watch([installPromptAvailable, iosInstallHint], scheduleShow);

onUnmounted(clearTimer);
</script>
