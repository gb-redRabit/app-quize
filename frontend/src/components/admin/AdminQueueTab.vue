<template>
  <div class="space-y-4">
    <section class="surface p-5 sm:p-6">
      <div class="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div class="min-w-0">
          <h2 class="text-xl font-semibold text-gray-900 dark:text-gray-100">
            Kolejka synchronizacji
          </h2>
          <p class="mt-1 max-w-2xl text-sm text-gray-600 dark:text-gray-300">
            Operacje wykonane bez połączenia z internetem. Zostaną wysłane do bazy automatycznie po
            powrocie sieci — w kolejności od najstarszej. Kolejka jest lokalna dla tej przeglądarki
            i urządzenia.
          </p>
        </div>
        <div class="flex shrink-0 flex-wrap gap-2">
          <BaseButton color="gray" size="sm" @click="refreshQueue">Odśwież</BaseButton>
          <BaseButton
            color="blue"
            size="sm"
            :loading="flushing"
            :disabled="!canSend"
            @click="sendNow"
          >
            Wyślij teraz
          </BaseButton>
        </div>
      </div>

      <div class="mt-4 flex flex-wrap items-center gap-2">
        <span
          class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium"
          :class="
            isOnline
              ? 'bg-green-100 text-green-800 dark:bg-green-900/60 dark:text-green-200'
              : 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/60 dark:text-yellow-200'
          "
        >
          <span
            class="h-2 w-2 rounded-full"
            :class="isOnline ? 'bg-green-500' : 'bg-yellow-500'"
            aria-hidden="true"
          ></span>
          {{ isOnline ? 'Połączono z siecią' : 'Tryb offline' }}
        </span>
        <span class="text-xs text-gray-500 dark:text-gray-400">
          Automatyczna wysyłka: przy starcie aplikacji i po powrocie internetu.
        </span>
      </div>

      <div class="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <div
          class="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-[var(--bg-subtle)]"
        >
          <p class="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
            Do wysłania
          </p>
          <p class="mt-1 text-2xl font-bold text-gray-900 dark:text-gray-100">
            {{ summary.total }}
          </p>
          <p class="text-xs text-gray-500 dark:text-gray-400">
            {{ pluralizePl(summary.total, 'operacja', 'operacje', 'operacji') }}
          </p>
        </div>
        <div
          class="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-[var(--bg-subtle)]"
        >
          <p class="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
            Rozmiar kolejki
          </p>
          <p class="mt-1 text-2xl font-bold text-gray-900 dark:text-gray-100">
            {{ formatQueueBytes(summary.bytes) }}
          </p>
          <p class="text-xs text-gray-500 dark:text-gray-400">
            limit bezpieczeństwa: {{ queueLimitLabel }}
          </p>
        </div>
        <div
          class="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-[var(--bg-subtle)] sm:col-span-2 xl:col-span-1"
        >
          <p class="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
            Status
          </p>
          <p class="mt-1 text-2xl font-bold text-gray-900 dark:text-gray-100">
            {{ isOnline ? 'Online' : 'Offline' }}
          </p>
          <p class="text-xs text-gray-500 dark:text-gray-400">
            {{
              isOnline
                ? 'Możesz wysłać kolejkę teraz.'
                : 'Dane pozostaną na urządzeniu do czasu połączenia.'
            }}
          </p>
        </div>
      </div>

      <div
        v-if="!isOnline"
        class="mt-4 rounded-xl border border-yellow-200 bg-yellow-50 px-4 py-3 text-sm text-yellow-900 dark:border-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-100"
        role="status"
      >
        Jesteś offline. Nowe operacje trafiają do kolejki i nie znikną po zamknięciu aplikacji.
      </div>
      <div
        v-else-if="summary.total > 0"
        class="mt-4 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-900 dark:border-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-100"
      >
        Połączenie jest aktywne. Możesz wysłać kolejkę przyciskiem „Wyślij teraz”.
      </div>
    </section>

    <section v-if="summary.total === 0" class="surface p-8 text-center">
      <div
        class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-green-100 text-green-700 dark:bg-green-900/60 dark:text-green-200"
      >
        <svg
          class="h-6 w-6"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          aria-hidden="true"
        >
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="m5 13 4 4L19 7"
          />
        </svg>
      </div>
      <h3 class="mt-3 text-lg font-semibold text-gray-900 dark:text-gray-100">
        Kolejka jest pusta
      </h3>
      <p class="mt-1 text-sm text-gray-600 dark:text-gray-300">
        Wszystkie dane zostały już wysłane do bazy.
      </p>
    </section>

    <section v-else class="surface p-4 sm:p-6">
      <div class="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
        <h3 class="text-lg font-semibold text-gray-900 dark:text-gray-100">
          Operacje oczekujące ({{ summary.total }})
        </h3>
        <p class="text-xs text-gray-500 dark:text-gray-400">
          Najstarsze na górze — w tej kolejności będą wysyłane.
        </p>
      </div>

      <div v-if="typeCounts.length > 0" class="mt-3 flex flex-wrap gap-2">
        <span
          v-for="itemType in typeCounts"
          :key="itemType.type"
          class="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium"
          :class="badgeClass(itemType.tone)"
        >
          {{ itemType.label }}: {{ itemType.count }}
        </span>
      </div>

      <ol class="mt-4 space-y-3">
        <li
          v-for="item in visibleEntries"
          :key="item.key"
          class="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-[var(--bg-subtle)]"
        >
          <div class="flex items-start gap-3">
            <span
              class="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gray-100 text-xs font-semibold text-gray-600 dark:bg-gray-700 dark:text-gray-200"
              aria-hidden="true"
            >
              {{ item.index + 1 }}
            </span>
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <span
                  class="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium"
                  :class="badgeClass(item.tone)"
                >
                  {{ item.label }}
                </span>
                <span class="text-xs text-gray-500 dark:text-gray-400">
                  dodano: {{ formatQueueTimestamp(item.queuedAt) }}
                </span>
              </div>
              <p class="mt-1 break-words font-medium text-gray-900 dark:text-gray-100">
                {{ item.title }}
              </p>
              <p
                v-if="item.detail"
                class="mt-0.5 break-words text-sm text-gray-600 dark:text-gray-300"
              >
                {{ item.detail }}
              </p>

              <button
                type="button"
                class="mt-2 text-xs font-medium text-indigo-700 hover:underline dark:text-indigo-300"
                :aria-expanded="isRawExpanded(item.key)"
                @click="toggleRaw(item.key)"
              >
                {{ isRawExpanded(item.key) ? 'Ukryj dane techniczne' : 'Pokaż dane techniczne' }}
              </button>
              <pre
                v-if="isRawExpanded(item.key)"
                class="mt-2 max-h-64 overflow-auto rounded-lg bg-gray-50 p-3 text-xs text-gray-700 dark:bg-[var(--bg-bento)] dark:text-gray-200"
                aria-label="Dane techniczne operacji"
                >{{ rawJson(item) }}</pre
              >
            </div>
          </div>
        </li>
      </ol>

      <div v-if="hiddenCount > 0" class="mt-4 text-center">
        <BaseButton color="gray" size="sm" @click="showMore">
          Pokaż więcej ({{ hiddenCount }})
        </BaseButton>
      </div>
    </section>

    <p class="text-xs text-gray-500 dark:text-gray-400">
      Operacje odrzucone przez serwer (błędy 4xx) są usuwane automatycznie. Błędy sieci i serwera
      pozostają w kolejce do następnej próby.
    </p>
  </div>
</template>

<script setup>
import { computed, inject, onBeforeUnmount, onMounted, ref } from 'vue';
import BaseButton from '@/components/base/BaseButton.vue';
import { flushOfflineQueue } from '@/services/offlineSync';
import { getQueue, queueSize, MAX_BYTES } from '@/utils/offlineQueue';
import {
  describeQueueOperation,
  formatQueueBytes,
  formatQueueTimestamp,
  getQueueSummary,
  getQueueTypeMeta,
} from '@/utils/offlineQueueDisplay';
import { pluralizePl } from '@/utils/pluralize';

const PAGE_SIZE = 50;
const TONE_CLASSES = {
  blue: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/60 dark:text-indigo-200',
  green: 'bg-green-100 text-green-800 dark:bg-green-900/60 dark:text-green-200',
  yellow: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/60 dark:text-yellow-200',
  red: 'bg-red-100 text-red-800 dark:bg-red-900/60 dark:text-red-200',
  purple: 'bg-purple-100 text-purple-800 dark:bg-purple-900/60 dark:text-purple-200',
  gray: 'bg-gray-100 text-gray-700 dark:bg-[var(--bg-subtle)] dark:text-gray-200',
};

const showAlert = inject('showAlert');
const showProgress = inject('showProgress');
const hideProgress = inject('hideProgress');

const queue = ref([]);
const isOnline = ref(typeof navigator === 'undefined' ? true : navigator.onLine);
const flushing = ref(false);
const visibleCount = ref(PAGE_SIZE);
const expandedRaw = ref(new Set());

const summary = computed(() => getQueueSummary(queue.value));
const queueLimitLabel = formatQueueBytes(MAX_BYTES);

const entries = computed(() =>
  queue.value.map((operation, index) => ({
    ...describeQueueOperation(operation),
    index,
    key: `${index}-${operation?.type || 'unknown'}-${operation?.queuedAt || 0}`,
    raw: operation,
  }))
);

const visibleEntries = computed(() => entries.value.slice(0, visibleCount.value));
const hiddenCount = computed(() => Math.max(0, entries.value.length - visibleEntries.value.length));
const typeCounts = computed(() =>
  Object.entries(summary.value.byType).map(([type, count]) => ({
    type,
    count,
    ...getQueueTypeMeta(type),
  }))
);
const canSend = computed(() => isOnline.value && summary.value.total > 0 && !flushing.value);

function badgeClass(tone) {
  return TONE_CLASSES[tone] || TONE_CLASSES.gray;
}

function refreshQueue() {
  queue.value = getQueue();
  isOnline.value = typeof navigator === 'undefined' ? true : navigator.onLine;
}

function showMore() {
  visibleCount.value += PAGE_SIZE;
}

function isRawExpanded(key) {
  return expandedRaw.value.has(key);
}

function toggleRaw(key) {
  const next = new Set(expandedRaw.value);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  expandedRaw.value = next;
}

function rawJson(item) {
  try {
    return JSON.stringify(item.raw, null, 2);
  } catch (error) {
    return '{}';
  }
}

async function sendNow() {
  if (!canSend.value) return;

  flushing.value = true;
  showProgress?.('info', 'Wysyłanie kolejki offline…', null);

  try {
    const result = await flushOfflineQueue();
    hideProgress?.();

    if (result?.skipped) {
      const message =
        result.reason === 'unauthenticated'
          ? 'Zaloguj się ponownie, aby wysłać kolejkę.'
          : 'Brak połączenia z siecią — kolejka zostanie wysłana później.';
      showAlert?.('warning', message, 5000);
      return;
    }

    const sent = result?.sent ?? 0;
    if (sent > 0) {
      const left = queueSize();
      const suffix =
        left > 0
          ? ` Pozostało ${left} ${pluralizePl(left, 'operacja', 'operacje', 'operacji')}.`
          : '';
      showAlert?.(
        'success',
        `Wysłano ${sent} ${pluralizePl(sent, 'operację', 'operacje', 'operacji')}.${suffix}`,
        5000
      );
    } else {
      showAlert?.('info', 'Brak operacji do wysłania.');
    }
  } catch (error) {
    hideProgress?.();
    showAlert?.('error', 'Nie udało się wysłać kolejki. Spróbuj ponownie.', 5000);
  } finally {
    flushing.value = false;
    refreshQueue();
  }
}

onMounted(() => {
  refreshQueue();
  window.addEventListener('offline-queue-changed', refreshQueue);
  window.addEventListener('online', refreshQueue);
  window.addEventListener('offline', refreshQueue);
});

onBeforeUnmount(() => {
  window.removeEventListener('offline-queue-changed', refreshQueue);
  window.removeEventListener('online', refreshQueue);
  window.removeEventListener('offline', refreshQueue);
});
</script>
