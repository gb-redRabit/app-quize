<template>
  <div class="space-y-4">
    <section class="surface p-5 sm:p-6">
      <div class="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div class="min-w-0">
          <h2 class="text-xl font-semibold text-gray-900 dark:text-gray-100">
            Kopia zapasowa bazy
          </h2>
          <p class="mt-1 max-w-2xl text-sm text-gray-600 dark:text-gray-300">
            Ręczna kopia wszystkich danych z bazy do pliku JSON. Pobierz ją przed większymi zmianami
            i przechowuj w bezpiecznym miejscu.
          </p>
        </div>
        <BaseButton
          color="blue"
          size="sm"
          class="shrink-0"
          :loading="downloading"
          @click="downloadBackup"
        >
          Pobierz kopię (JSON)
        </BaseButton>
      </div>

      <div
        class="mt-4 rounded-xl border border-yellow-200 bg-yellow-50 px-4 py-3 text-sm text-yellow-900 dark:border-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-100"
        role="status"
      >
        Atlas M0 nie wykonuje automatycznych kopii zapasowych. Ta kopia jest tworzona na żądanie i
        zawiera pełny zrzut danych.
      </div>

      <div class="mt-4 grid gap-3 sm:grid-cols-2">
        <div
          class="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800"
        >
          <p class="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
            Ostatnia kopia
          </p>
          <p class="mt-1 text-lg font-semibold text-gray-900 dark:text-gray-100">
            {{ lastBackupLabel }}
          </p>
          <p v-if="lastBackupSize > 0" class="text-xs text-gray-500 dark:text-gray-400">
            rozmiar: {{ formatQueueBytes(lastBackupSize) }}
          </p>
        </div>
        <div
          class="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800"
        >
          <p class="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
            Zawartość kopii
          </p>
          <p class="mt-1 text-sm text-gray-700 dark:text-gray-200">
            Pytania, użytkownicy (hasła jako hash), odpowiedzi, sesje quizów, statystyki i wersja
            bazy.
          </p>
        </div>
      </div>
    </section>

    <section class="surface p-5 sm:p-6">
      <h3 class="text-lg font-semibold text-gray-900 dark:text-gray-100">Jak przywrócić kopię?</h3>
      <ol class="mt-3 list-decimal space-y-2 pl-5 text-sm text-gray-700 dark:text-gray-300">
        <li>
          Pobierz plik JSON i przenieś go do katalogu
          <code class="rounded bg-gray-100 px-1 py-0.5 text-xs dark:bg-gray-700">backend/</code>.
        </li>
        <li>
          Najpierw sprawdź kopię bez zmiany bazy:
          <pre class="mt-2 overflow-x-auto rounded-lg bg-gray-50 p-3 text-xs dark:bg-gray-900">
node restoreBackup.js nazwa-pliku.json --dry-run</pre
          >
        </li>
        <li>
          Przywróć dane (nadpisuje kolekcje i wylogowuje wszystkich):
          <pre class="mt-2 overflow-x-auto rounded-lg bg-gray-50 p-3 text-xs dark:bg-gray-900">
node restoreBackup.js nazwa-pliku.json --yes</pre
          >
        </li>
      </ol>
      <p class="mt-3 text-xs text-gray-500 dark:text-gray-400">
        Przywracanie uruchamia się lokalnie z użyciem <code>MONGO_URI</code> z
        <code>backend/.env</code>. Nie jest dostępne przez panel admina, żeby nie można było
        przypadkowo nadpisać bazy z przeglądarki.
      </p>
    </section>

    <p class="text-xs text-gray-500 dark:text-gray-400">
      Uwaga: plik kopii zawiera dane osobowe oraz hashe haseł. Nie wysyłaj go publicznymi kanałami i
      usuwaj stare kopie, których już nie potrzebujesz.
    </p>
  </div>
</template>

<script setup>
import { computed, inject, ref } from 'vue';
import apiClient from '@/api';
import BaseButton from '@/components/base/BaseButton.vue';
import { formatQueueBytes, formatQueueTimestamp } from '@/utils/offlineQueueDisplay';

const LAST_BACKUP_AT_KEY = 'quiz-last-backup-at';
const LAST_BACKUP_SIZE_KEY = 'quiz-last-backup-size';

const showAlert = inject('showAlert');
const showProgress = inject('showProgress');
const updateProgress = inject('updateProgress');
const hideProgress = inject('hideProgress');

const downloading = ref(false);
const lastBackupAt = ref(readStoredNumber(LAST_BACKUP_AT_KEY));
const lastBackupSize = ref(readStoredNumber(LAST_BACKUP_SIZE_KEY));

const lastBackupLabel = computed(() =>
  lastBackupAt.value > 0 ? formatQueueTimestamp(lastBackupAt.value) : 'jeszcze nie pobrano'
);

function readStoredNumber(key) {
  try {
    const value = Number(localStorage.getItem(key));
    return Number.isFinite(value) && value > 0 ? value : 0;
  } catch (error) {
    return 0;
  }
}

function storeNumber(key, value) {
  try {
    localStorage.setItem(key, String(value));
  } catch (error) {
    // Brak miejsca / tryb prywatny — sama kopia i tak została pobrana.
  }
}

function filenameFromHeaders(headers = {}) {
  const disposition = headers['content-disposition'] || '';
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  if (match) return match[1];
  return `quiz-backup-${new Date().toISOString().slice(0, 10)}.json`;
}

async function downloadBackup() {
  if (downloading.value) return;

  downloading.value = true;
  showProgress?.('info', 'Tworzenie kopii bazy…', null);

  try {
    const response = await apiClient.silentGet('/backup/export', {
      responseType: 'blob',
      noCache: true,
      timeout: 120000,
      onDownloadProgress: (event) => {
        const total = event?.total || 0;
        if (!event?.lengthComputable || !total) {
          updateProgress?.(null, 'Pobieranie kopii…');
          return;
        }
        const percent = Math.round((event.loaded / total) * 100);
        updateProgress?.(percent, 'Pobieranie kopii…');
      },
    });

    const blob = new Blob([response.data], { type: 'application/json' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filenameFromHeaders(response.headers));
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);

    const now = Date.now();
    lastBackupAt.value = now;
    lastBackupSize.value = blob.size;
    storeNumber(LAST_BACKUP_AT_KEY, now);
    storeNumber(LAST_BACKUP_SIZE_KEY, blob.size);

    hideProgress?.();
    showAlert?.('success', 'Kopia bazy została pobrana.', 5000);
  } catch (error) {
    hideProgress?.();
    const message =
      error?.response?.status === 401
        ? 'Sesja wygasła — zaloguj się ponownie, aby pobrać kopię.'
        : !error?.response
          ? 'Brak połączenia z serwerem — kopię można pobrać tylko online.'
          : 'Nie udało się pobrać kopii bazy. Spróbuj ponownie.';
    showAlert?.('error', message, 5000);
  } finally {
    downloading.value = false;
  }
}
</script>
