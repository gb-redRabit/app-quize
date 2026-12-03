<template>
  <div class="space-y-4">
    <section class="surface p-5 sm:p-6">
      <div class="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div class="min-w-0">
          <h2 class="text-xl font-semibold text-gray-900 dark:text-gray-100">
            Kopia zapasowa bazy
          </h2>
          <p class="mt-1 max-w-2xl text-sm text-gray-600 dark:text-gray-300">
            Ręczna kopia wszystkich danych z bazy do pliku JSON oraz przywracanie bazy z wcześniej
            pobranej kopii.
          </p>
        </div>
        <div class="flex shrink-0 flex-wrap gap-2">
          <BaseButton color="blue" size="sm" :loading="downloading" @click="downloadBackup">
            Pobierz kopię (JSON)
          </BaseButton>
          <BaseButton
            color="red"
            variant="outline"
            size="sm"
            :disabled="restoring"
            @click="fileInput?.click()"
          >
            Wgraj kopię (JSON)
          </BaseButton>
          <input
            ref="fileInput"
            type="file"
            accept=".json,application/json"
            class="hidden"
            @change="onBackupFileSelected"
          />
        </div>
      </div>

      <div
        class="mt-4 rounded-xl border border-yellow-200 bg-yellow-50 px-4 py-3 text-sm text-yellow-900 dark:border-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-100"
        role="status"
      >
        Atlas M0 nie wykonuje automatycznych kopii zapasowych. Kopia jest tworzona na żądanie;
        wgranie kopii nadpisze obecne dane w bazie.
      </div>

      <div class="mt-4 grid gap-3 sm:grid-cols-2">
        <div
          class="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-[var(--bg-subtle)]"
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
          class="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-[var(--bg-subtle)]"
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
      <h3 class="text-lg font-semibold text-gray-900 dark:text-gray-100">Przywracanie z pliku</h3>
      <ol class="mt-3 list-decimal space-y-2 pl-5 text-sm text-gray-700 dark:text-gray-300">
        <li>Kliknij <b>„Wgraj kopię (JSON)”</b> i wybierz wcześniej pobrany plik.</li>
        <li>Sprawdź podsumowanie, wpisz hasło administratora i frazę <b>PRZYWRÓĆ</b>.</li>
        <li>Po przywróceniu nastąpi wylogowanie — zaloguj się ponownie.</li>
      </ol>
      <p class="mt-3 text-xs text-gray-500 dark:text-gray-400">
        Przywracanie nadpisuje pytania, użytkowników, odpowiedzi i sesje quizów. Kopie większe niż
        25 MB przywróć skryptem
        <code class="rounded bg-gray-100 px-1 py-0.5 dark:bg-gray-700"
          >backend/restoreBackup.js</code
        >.
      </p>
    </section>

    <p class="text-xs text-gray-500 dark:text-gray-400">
      Uwaga: plik kopii zawiera dane osobowe oraz hashe haseł. Nie wysyłaj go publicznymi kanałami i
      usuwaj stare kopie, których już nie potrzebujesz.
    </p>

    <BaseModal
      :show="showRestoreModal"
      autofocus-selector="#restore-password"
      @close="closeRestoreModal"
    >
      <template #icon>
        <div
          class="mx-auto flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-red-100 dark:bg-red-800 sm:mx-0 sm:h-10 sm:w-10"
        >
          <svg
            class="h-6 w-6 text-red-600 dark:text-red-200"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            aria-hidden="true"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"
            />
          </svg>
        </div>
      </template>
      <template #header>Przywróć bazę z kopii</template>

      <div
        class="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-900/30 dark:text-red-100"
        role="alert"
      >
        Ta operacja usunie obecne dane i zastąpi je zawartością kopii. Wszyscy użytkownicy zostaną
        wylogowani.
      </div>

      <dl class="mt-4 grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt class="text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400">Plik</dt>
          <dd class="mt-0.5 break-all font-medium text-gray-900 dark:text-gray-100">
            {{ pendingBackup?.fileName }}
          </dd>
        </div>
        <div>
          <dt class="text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400">
            Data kopii
          </dt>
          <dd class="mt-0.5 text-gray-800 dark:text-gray-200">
            {{ pendingBackupCreatedAt }}
          </dd>
        </div>
      </dl>

      <div class="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        <div
          v-for="item in pendingBackupCounts"
          :key="item.label"
          class="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 dark:border-gray-700 dark:bg-[var(--bg-bento)]"
        >
          <p class="text-xs text-gray-500 dark:text-gray-400">{{ item.label }}</p>
          <p class="font-semibold text-gray-900 dark:text-gray-100">{{ item.value }}</p>
        </div>
      </div>

      <div class="mt-4 space-y-3">
        <div>
          <label
            for="restore-password"
            class="block text-sm font-medium text-gray-700 dark:text-gray-200"
          >
            Hasło administratora
          </label>
          <input
            id="restore-password"
            v-model="restorePassword"
            type="password"
            autocomplete="current-password"
            class="mt-1 block w-full rounded-lg border border-gray-200 bg-white p-2 text-gray-900 shadow-xs focus:border-red-500 focus:ring-red-500 dark:border-gray-700 dark:bg-gray-700 dark:text-gray-100"
          />
        </div>
        <div>
          <label
            for="restore-confirm"
            class="block text-sm font-medium text-gray-700 dark:text-gray-200"
          >
            Wpisz <b>{{ RESTORE_CONFIRM_PHRASE }}</b
            >, aby potwierdzić
          </label>
          <input
            id="restore-confirm"
            v-model="restoreConfirm"
            type="text"
            autocomplete="off"
            autocapitalize="characters"
            spellcheck="false"
            class="mt-1 block w-full rounded-lg border border-gray-200 bg-white p-2 text-gray-900 shadow-xs focus:border-red-500 focus:ring-red-500 dark:border-gray-700 dark:bg-gray-700 dark:text-gray-100"
            :placeholder="RESTORE_CONFIRM_PHRASE"
          />
        </div>
      </div>

      <template #footer>
        <BaseButton color="gray" @click="closeRestoreModal">Anuluj</BaseButton>
        <BaseButton
          color="red"
          :disabled="!restoreValid"
          :loading="restoring"
          @click="confirmRestore"
        >
          Przywróć bazę
        </BaseButton>
      </template>
    </BaseModal>
  </div>
</template>

<script setup>
import { computed, inject, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useStore } from 'vuex';
import apiClient from '@/api';
import BaseButton from '@/components/base/BaseButton.vue';
import BaseModal from '@/components/base/BaseModal.vue';
import { clearQueue } from '@/utils/offlineQueue';
import { clearQuestions } from '@/utils/questionsCache';
import { formatQueueBytes, formatQueueTimestamp } from '@/utils/offlineQueueDisplay';

const LAST_BACKUP_AT_KEY = 'quiz-last-backup-at';
const LAST_BACKUP_SIZE_KEY = 'quiz-last-backup-size';
const MAX_RESTORE_BYTES = 25 * 1024 * 1024;
const RESTORE_CONFIRM_PHRASE = 'PRZYWRÓĆ';
const REQUIRED_COLLECTIONS = ['questions', 'users', 'answer_events', 'quiz_sessions'];

const router = useRouter();
const store = useStore();
const showAlert = inject('showAlert');
const showProgress = inject('showProgress');
const updateProgress = inject('updateProgress');
const hideProgress = inject('hideProgress');

const fileInput = ref(null);
const downloading = ref(false);
const restoring = ref(false);
const showRestoreModal = ref(false);
const pendingBackup = ref(null);
const restorePassword = ref('');
const restoreConfirm = ref('');
const lastBackupAt = ref(readStoredNumber(LAST_BACKUP_AT_KEY));
const lastBackupSize = ref(readStoredNumber(LAST_BACKUP_SIZE_KEY));

const lastBackupLabel = computed(() =>
  lastBackupAt.value > 0 ? formatQueueTimestamp(lastBackupAt.value) : 'jeszcze nie pobrano'
);

const pendingBackupCreatedAt = computed(() =>
  pendingBackup.value?.createdAt
    ? formatQueueTimestamp(new Date(pendingBackup.value.createdAt).getTime())
    : 'brak daty'
);

const pendingBackupCounts = computed(() => {
  const counts = pendingBackup.value?.counts || {};
  return [
    { label: 'Pytania', value: counts.questions || 0 },
    { label: 'Użytkownicy', value: counts.users || 0 },
    { label: 'Odpowiedzi', value: counts.answer_events || 0 },
    { label: 'Sesje quizów', value: counts.quiz_sessions || 0 },
  ];
});

const restoreValid = computed(
  () =>
    Boolean(pendingBackup.value) &&
    restorePassword.value.length > 0 &&
    normalizePhrase(restoreConfirm.value) === normalizePhrase(RESTORE_CONFIRM_PHRASE) &&
    !restoring.value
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

function normalizePhrase(value) {
  return String(value || '')
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function filenameFromHeaders(headers = {}) {
  const disposition = headers['content-disposition'] || '';
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  if (match) return match[1];
  return `quiz-backup-${new Date().toISOString().slice(0, 10)}.json`;
}

function parseBackupFile(text) {
  let payload;
  try {
    payload = JSON.parse(String(text || '').replace(/^\uFEFF/, ''));
  } catch (error) {
    throw new Error('Plik nie jest poprawnym JSON-em.');
  }
  if (payload?.format !== 'quiz-app-backup') {
    throw new Error('To nie jest kopia aplikacji Quiz App.');
  }
  if (payload.formatVersion !== 1) {
    throw new Error('Nieobsługiwana wersja pliku kopii.');
  }
  if (!payload.collections || typeof payload.collections !== 'object') {
    throw new Error('Plik kopii nie zawiera danych kolekcji.');
  }
  for (const name of REQUIRED_COLLECTIONS) {
    if (!Array.isArray(payload.collections[name])) {
      throw new Error(`Brak kolekcji w kopii: ${name}.`);
    }
  }
  return payload;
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

async function onBackupFileSelected(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;

  if (file.size > MAX_RESTORE_BYTES) {
    showAlert?.(
      'error',
      'Plik kopii jest za duży (maksymalnie 25 MB). Użyj skryptu backend/restoreBackup.js.',
      7000
    );
    return;
  }

  try {
    const payload = parseBackupFile(await file.text());
    pendingBackup.value = {
      file,
      fileName: file.name,
      createdAt: payload.createdAt,
      counts: {
        questions: payload.collections.questions.length,
        users: payload.collections.users.length,
        answer_events: payload.collections.answer_events.length,
        quiz_sessions: payload.collections.quiz_sessions.length,
      },
    };
    restorePassword.value = '';
    restoreConfirm.value = '';
    showRestoreModal.value = true;
  } catch (error) {
    showAlert?.('error', error?.message || 'Nie można odczytać pliku kopii.', 7000);
  }
}

function closeRestoreModal() {
  if (restoring.value) return;
  showRestoreModal.value = false;
  restorePassword.value = '';
  restoreConfirm.value = '';
  pendingBackup.value = null;
}

async function confirmRestore() {
  if (!restoreValid.value || !pendingBackup.value || restoring.value) return;

  restoring.value = true;
  showProgress?.('warning', 'Przywracanie bazy z kopii…', null);

  const formData = new FormData();
  formData.append('file', pendingBackup.value.file);
  formData.append('password', restorePassword.value);
  formData.append('confirm', normalizePhrase(restoreConfirm.value));

  try {
    const response = await apiClient.silentPost('/backup/restore', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      skipErrorPage: true,
      timeout: 120000,
    });

    hideProgress?.();
    showRestoreModal.value = false;
    pendingBackup.value = null;
    const restored = response?.data?.restored || {};
    showAlert?.(
      'success',
      `Baza przywrócona (pytania: ${restored.questions ?? 0}, użytkownicy: ${
        restored.users ?? 0
      }). Zaloguj się ponownie.`,
      10000
    );

    clearQueue();
    await Promise.allSettled([clearQuestions(), store.dispatch('user/logout')]);
    router.push({ name: 'Login' });
  } catch (error) {
    hideProgress?.();
    const message =
      error?.response?.status === 401
        ? 'Sesja wygasła — zaloguj się ponownie przed przywróceniem kopii.'
        : error?.response?.data?.message ||
          (!error?.response
            ? 'Brak połączenia z serwerem — przywracanie wymaga internetu.'
            : 'Nie udało się przywrócić bazy. Spróbuj ponownie.');
    showAlert?.('error', message, 7000);
  } finally {
    restoring.value = false;
    restorePassword.value = '';
    restoreConfirm.value = '';
  }
}
</script>
