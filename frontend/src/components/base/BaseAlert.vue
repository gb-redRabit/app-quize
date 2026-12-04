<template>
  <transition name="alert-fade">
    <div
      v-if="visible"
      class="alert-toast pointer-events-none fixed bottom-4 right-4 z-[60] p-4 rounded-lg shadow-lg max-w-md"
      :role="progressMode ? 'status' : 'alert'"
      aria-live="polite"
      :aria-busy="progressMode ? 'true' : undefined"
      :class="alertTypeClass"
    >
      <div class="flex items-center">
        <div class="shrink-0 mr-3">
          <!-- Success Icon -->
          <svg
            v-if="type === 'success'"
            xmlns="http://www.w3.org/2000/svg"
            class="h-5 w-5 text-green-700 dark:text-green-300"
            viewBox="0 0 20 20"
            fill="currentColor"
          >
            <path
              fill-rule="evenodd"
              d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
              clip-rule="evenodd"
            />
          </svg>

          <!-- Error Icon -->
          <svg
            v-else-if="type === 'error'"
            xmlns="http://www.w3.org/2000/svg"
            class="h-5 w-5 text-red-700 dark:text-red-300"
            viewBox="0 0 20 20"
            fill="currentColor"
          >
            <path
              fill-rule="evenodd"
              d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
              clip-rule="evenodd"
            />
          </svg>

          <!-- Warning Icon -->
          <svg
            v-else-if="type === 'warning'"
            xmlns="http://www.w3.org/2000/svg"
            class="h-5 w-5 text-yellow-700 dark:text-yellow-300"
            viewBox="0 0 20 20"
            fill="currentColor"
          >
            <path
              fill-rule="evenodd"
              d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z"
              clip-rule="evenodd"
            />
          </svg>

          <!-- Info Icon -->
          <svg
            v-else
            xmlns="http://www.w3.org/2000/svg"
            class="h-5 w-5 text-indigo-700 dark:text-indigo-300"
            viewBox="0 0 20 20"
            fill="currentColor"
          >
            <path
              fill-rule="evenodd"
              d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z"
              clip-rule="evenodd"
            />
          </svg>
        </div>

        <div class="flex-grow">
          <p class="text-sm">{{ message }}</p>
        </div>

        <button type="button"
          @click="hide"
          class="pointer-events-auto ml-3 shrink-0 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
          aria-label="Zamknij powiadomienie"
        >
          <svg
            class="h-4 w-4"
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M6 18L18 6M6 6l12 12"
            />
          </svg>
        </button>
      </div>

      <div
        v-if="progressMode"
        class="absolute bottom-0 left-0 right-0 h-1 overflow-hidden rounded-b-lg bg-gray-200/70 dark:bg-gray-700/70"
        role="progressbar"
        aria-label="Postęp operacji"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-valuenow="operationValue === null ? undefined : operationValue"
        :aria-valuetext="operationValue === null ? 'Przetwarzanie' : `${operationValue}%`"
      >
        <div
          v-if="operationValue === null"
          class="progress-indeterminate h-full w-1/3 bg-indigo-500"
        ></div>
        <div
          v-else
          class="h-full bg-indigo-500 transition-all duration-200"
          :style="{ width: `${operationValue}%` }"
        ></div>
      </div>

      <div
        v-else-if="duration > 0"
        class="absolute bottom-0 left-0 h-1 transition-all"
        :class="progressBarClass"
        :style="{ width: `${progressWidth}%` }"
      ></div>
    </div>
  </transition>

  <transition name="modal-fade">
    <div v-if="isConfirmVisible" class="fixed inset-0 z-50 flex items-center justify-center">
      <div class="absolute inset-0 bg-black/50" @click="cancelConfirm"></div>
      <div
        class="relative z-10 bg-white dark:bg-[var(--bg-subtle)] rounded-lg shadow-lg p-6 max-w-md w-full mx-4"
      >
        <h3 class="text-lg font-medium mb-4 text-gray-800 dark:text-white">{{ confirmMessage }}</h3>
        <div class="flex justify-end space-x-3">
          <button type="button"
            @click="cancelConfirm"
            class="px-4 py-2 rounded-lg bg-gray-200 text-gray-800 hover:bg-gray-300 dark:bg-gray-700 dark:text-white dark:hover:bg-gray-600"
          >
            Anuluj
          </button>
          <button type="button"
            @click="confirmAction"
            class="px-4 py-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 dark:bg-indigo-700 dark:hover:bg-indigo-800"
          >
            Potwierdź
          </button>
        </div>
      </div>
    </div>
  </transition>
</template>

<script setup>
import { ref, computed, onBeforeUnmount } from 'vue';

// Emits (deklaracja; komponent używa `$emit` w szablonie)
defineEmits(['close']);

// Reactive state
const visible = ref(false);
const type = ref('info');
const message = ref('');
const duration = ref(5000);
const progressWidth = ref(100);
const progressMode = ref(false);
const operationValue = ref(null);
const timeoutId = ref(null);
const intervalId = ref(null);

// Confirm dialog state
const isConfirmVisible = ref(false);
const confirmMessage = ref('');
const onConfirm = ref(null);
const onCancel = ref(null);

// Computed properties
const alertTypeClass = computed(() => {
  switch (type.value) {
    case 'success':
      return 'bg-green-50 text-green-800 border border-green-200 dark:bg-green-900 dark:text-green-200 dark:border-green-700';
    case 'error':
      return 'bg-red-50 text-red-800 border border-red-200 dark:bg-red-900 dark:text-red-200 dark:border-red-700';
    case 'warning':
      return 'bg-yellow-50 text-yellow-800 border border-yellow-200 dark:bg-yellow-900 dark:text-yellow-200 dark:border-yellow-700';
    default:
      return 'bg-indigo-50 text-indigo-800 border border-indigo-200 dark:bg-indigo-900 dark:text-indigo-200 dark:border-indigo-700';
  }
});

const progressBarClass = computed(() => {
  switch (type.value) {
    case 'success':
      return 'bg-green-500/70';
    case 'error':
      return 'bg-red-500/70';
    case 'warning':
      return 'bg-yellow-500/80';
    default:
      return 'bg-indigo-500/70';
  }
});

function normalizeProgressValue(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return null;
  return Math.min(100, Math.max(0, Math.round(Number(value))));
}

// Methods
function show(alertType = 'info', alertMessage, alertDuration = 3000) {
  clearTimers();

  progressMode.value = false;
  operationValue.value = null;
  type.value = alertType;
  message.value = alertMessage;
  duration.value = alertDuration ?? 3000;
  progressWidth.value = 100;
  visible.value = true;

  if (duration.value > 0) {
    timeoutId.value = setTimeout(() => {
      hide();
    }, duration.value);

    const updateInterval = 30;
    const totalSteps = duration.value / updateInterval;
    const step = 100 / totalSteps;

    intervalId.value = setInterval(() => {
      progressWidth.value -= step;
      if (progressWidth.value <= 0) {
        progressWidth.value = 0;
        clearInterval(intervalId.value);
      }
    }, updateInterval);
  }
}

/**
 * Pokazuje sticky toast z paskiem postępu operacji.
 * @param {string} alertType - Typ alertu (success, error, warning, info)
 * @param {string} progressMessage - Opis aktualnego etapu
 * @param {number|null} value - Postęp 0-100 lub null dla trybu nieokreślonego
 */
function showProgress(alertType = 'info', progressMessage = 'Przetwarzanie…', value = null) {
  clearTimers();

  progressMode.value = true;
  type.value = alertType;
  message.value = progressMessage;
  duration.value = 0;
  progressWidth.value = 100;
  operationValue.value = normalizeProgressValue(value);
  visible.value = true;
}

/**
 * Aktualizuje trwający pasek postępu. Gdy użytkownik zamknął toast,
 * kolejne aktualizacje nic nie robią (operacja działa dalej w tle).
 */
function updateProgress(value, progressMessage) {
  if (!progressMode.value || !visible.value) return;

  operationValue.value = normalizeProgressValue(value);
  if (progressMessage) message.value = progressMessage;
}

function hideProgress() {
  // Nie chowaj nowszego, zwykłego toastu, który mógł pojawić się po zakończeniu
  // operacji (np. sukces jest pokazywany przed wywołaniem `hideProgress`).
  if (!progressMode.value) return;
  progressMode.value = false;
  operationValue.value = null;
  hide();
}

function hide() {
  visible.value = false;
  progressMode.value = false;
  operationValue.value = null;
  clearTimers();
}

function clearTimers() {
  if (timeoutId.value) {
    clearTimeout(timeoutId.value);
    timeoutId.value = null;
  }

  if (intervalId.value) {
    clearInterval(intervalId.value);
    intervalId.value = null;
  }
}

// Confirm dialog methods
function showConfirm(message, confirmCallback, cancelCallback) {
  confirmMessage.value = message;
  onConfirm.value = confirmCallback;
  onCancel.value = cancelCallback;
  isConfirmVisible.value = true;
}

function confirmAction() {
  isConfirmVisible.value = false;
  if (typeof onConfirm.value === 'function') {
    onConfirm.value();
  }
}

function cancelConfirm() {
  isConfirmVisible.value = false;
  if (typeof onCancel.value === 'function') {
    onCancel.value();
  }
}

// Cleanup on component unmount
onBeforeUnmount(() => {
  clearTimers();
});

// Expose public methods for external use
defineExpose({
  show,
  hide,
  showConfirm,
  showProgress,
  updateProgress,
  hideProgress,
});
</script>

<style scoped>
/* Animacje, których nie można zrealizować w pełni przez Tailwind */
.alert-fade-enter-active,
.alert-fade-leave-active {
  transition:
    opacity 0.3s,
    transform 0.3s;
}

.alert-fade-enter-from,
.alert-fade-leave-to {
  opacity: 0;
  transform: translateY(-20px);
}

.alert-toast {
  bottom: calc(0.75rem + env(safe-area-inset-bottom));
}

.progress-indeterminate {
  animation: progress-slide 1.2s ease-in-out infinite;
}

@keyframes progress-slide {
  0% {
    transform: translateX(-100%);
  }
  100% {
    transform: translateX(400%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .progress-indeterminate {
    animation: none;
    width: 100% !important;
    opacity: 0.5;
  }
}
@media (max-width: 1023px) {
  .alert-toast {
    bottom: calc(4.5rem + env(safe-area-inset-bottom));
    left: 0.75rem;
    right: 0.75rem;
    max-width: none;
  }
}

.modal-fade-enter-active,
.modal-fade-leave-active {
  transition: opacity 0.3s;
}

.modal-fade-enter-from,
.modal-fade-leave-to {
  opacity: 0;
}
</style>
