<template>
  <div class="space-y-4">
    <section class="surface p-4 sm:p-6">
      <h2 class="text-base font-semibold text-gray-900 dark:text-gray-50">1. Wklej dane</h2>
      <label
        for="paste-import-text"
        class="mt-3 block text-sm font-medium text-gray-700 dark:text-gray-200"
      >
        Wklej dane z Excela lub Google Sheets
      </label>
      <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">
        Skopiuj zaznaczenie z nagłówkami (TSV) albo CSV. ID nie jest potrzebne — bazie nada własne.
        Pierwszy wiersz może zawierać nagłówki. Limit: 30 000 wierszy (offline do 32 MB).
      </p>
      <textarea
        id="paste-import-text"
        v-model="rawText"
        rows="5"
        class="mt-2 block w-full rounded-xl border border-gray-200 bg-white p-3 font-mono text-xs text-gray-800 focus:border-indigo-500 focus:ring-indigo-500 dark:border-gray-700 dark:bg-[var(--bg-bento)] dark:text-gray-100"
        placeholder="Pytanie	Odp A	Poprawna A	Odp B	Poprawna B	Odp C	Poprawna C	Kategoria	Opis"
      ></textarea>
      <div class="mt-2 flex flex-wrap gap-2">
        <BaseButton color="blue" size="sm" @click="loadTable">Wczytaj do tabeli</BaseButton>
        <BaseButton v-if="rows.length" color="gray" size="sm" @click="resetTable">
          Wyczyść tabelę
        </BaseButton>
        <BaseButton v-if="rows.length" color="gray" size="sm" @click="addRow">
          Dodaj pusty wiersz
        </BaseButton>
      </div>
    </section>

    <template v-if="rows.length">
      <section class="surface p-4 sm:p-6 space-y-4">
        <h2 class="text-base font-semibold text-gray-900 dark:text-gray-50">
          2. Sprawdź i zaimportuj
        </h2>
        <div
          class="rounded-xl border border-gray-200 bg-gray-50 p-3 dark:border-gray-700 dark:bg-gray-900/60"
        >
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-sm font-semibold text-gray-800 dark:text-gray-100">
              Wiersze: {{ rows.length }}
            </span>
            <span
              v-if="invalidCount > 0"
              class="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800 dark:bg-red-900/60 dark:text-red-200"
            >
              błędy: {{ invalidCount }}
            </span>
            <span class="mx-1 h-4 w-px bg-gray-300 dark:bg-gray-700" aria-hidden="true"></span>
            <span class="text-xs text-gray-600 dark:text-gray-300">Duplikaty według:</span>
            <label
              v-for="column in DUPLICATE_COLUMNS"
              :key="column.key"
              class="inline-flex items-center gap-1 text-xs text-gray-700 dark:text-gray-200"
            >
              <input
                v-model="duplicateColumns"
                type="checkbox"
                :value="column.key"
                class="h-3.5 w-3.5 rounded-sm"
              />
              {{ column.label }}
            </label>
            <BaseButton color="gray" size="sm" @click="searchDuplicates">
              Szukaj duplikatów
            </BaseButton>
            <label class="inline-flex items-center gap-1 text-xs text-gray-700 dark:text-gray-200">
              <input v-model="skipDuplicates" type="checkbox" class="h-3.5 w-3.5 rounded-sm" />
              Pomiń duplikaty
            </label>
          </div>

          <div
            v-if="duplicateGroups.length > 0"
            class="mt-2 flex flex-wrap items-center gap-3 text-xs"
          >
            <span class="text-gray-600 dark:text-gray-300">
              Znaleziono {{ duplicateGroups.length }}
              {{ pluralizePl(duplicateGroups.length, 'grupę', 'grupy', 'grup') }} duplikatów.
            </span>
            <span
              v-for="(group, index) in duplicateGroups"
              :key="index"
              class="inline-flex items-center gap-1"
            >
              <span
                class="h-2.5 w-2.5 rounded-full border"
                :class="colorClass(group.color)"
                aria-hidden="true"
              ></span>
              {{ group.ids.length }}
            </span>
          </div>
        </div>

        <div
          class="max-h-[52vh] overflow-auto rounded-xl border border-gray-200 dark:border-gray-700"
        >
          <table
            class="min-w-[1100px] border-collapse text-xs"
            @input="handleTableEdit"
            @change="handleTableEdit"
          >
            <thead class="sticky top-0 z-10 bg-gray-100 dark:bg-[var(--bg-subtle)]">
              <tr class="text-left">
                <th class="w-10 px-2 py-2">#</th>
                <th class="min-w-[260px] px-2 py-2">Pytanie</th>
                <th class="min-w-[140px] px-2 py-2">Odp. A</th>
                <th class="min-w-[140px] px-2 py-2">Odp. B</th>
                <th class="min-w-[140px] px-2 py-2">Odp. C</th>
                <th class="w-24 px-2 py-2">Poprawna</th>
                <th class="min-w-[140px] px-2 py-2">Kategoria</th>
                <th class="min-w-[180px] px-2 py-2">Opis</th>
                <th class="w-10 px-2 py-2"></th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="(row, localIndex) in visibleRows"
                :key="row.id"
                :data-row-id="row.id"
                class="border-t border-gray-200 align-top dark:border-gray-700"
                :class="rowColorClass(row)"
              >
                <td class="px-2 py-2 font-mono text-gray-500">
                  {{ pageStartIndex + localIndex + 1 }}
                </td>
                <td class="px-2 py-2">
                  <textarea
                    v-model="row.question"
                    rows="2"
                    :aria-label="`Treść pytania, wiersz ${pageStartIndex + localIndex + 1}`"
                    class="w-full rounded-lg border border-gray-200 bg-white p-1.5 dark:border-gray-700 dark:bg-[var(--bg-bento)] dark:text-gray-100"
                  ></textarea>
                  <p
                    v-if="rowErrors(row).question"
                    class="mt-1 text-[11px] text-red-600 dark:text-red-400"
                  >
                    {{ rowErrors(row).question }}
                  </p>
                </td>
                <td class="px-2 py-2">
                  <textarea
                    v-model="row.a"
                    rows="2"
                    :aria-label="`Odpowiedź A, wiersz ${pageStartIndex + localIndex + 1}`"
                    class="w-full rounded-lg border border-gray-200 bg-white p-1.5 dark:border-gray-700 dark:bg-[var(--bg-bento)] dark:text-gray-100"
                  ></textarea>
                </td>
                <td class="px-2 py-2">
                  <textarea
                    v-model="row.b"
                    rows="2"
                    :aria-label="`Odpowiedź B, wiersz ${pageStartIndex + localIndex + 1}`"
                    class="w-full rounded-lg border border-gray-200 bg-white p-1.5 dark:border-gray-700 dark:bg-[var(--bg-bento)] dark:text-gray-100"
                  ></textarea>
                </td>
                <td class="px-2 py-2">
                  <textarea
                    v-model="row.c"
                    rows="2"
                    :aria-label="`Odpowiedź C, wiersz ${pageStartIndex + localIndex + 1}`"
                    class="w-full rounded-lg border border-gray-200 bg-white p-1.5 dark:border-gray-700 dark:bg-[var(--bg-bento)] dark:text-gray-100"
                  ></textarea>
                </td>
                <td class="px-2 py-2">
                  <select
                    v-model="row.correct"
                    :aria-label="`Poprawna odpowiedź, wiersz ${pageStartIndex + localIndex + 1}`"
                    class="w-full rounded-lg border border-gray-200 bg-white p-1.5 dark:border-gray-700 dark:bg-[var(--bg-bento)] dark:text-gray-100"
                  >
                    <option value="">—</option>
                    <option value="a">A</option>
                    <option value="b">B</option>
                    <option value="c">C</option>
                  </select>
                </td>
                <td class="px-2 py-2">
                  <input
                    v-model="row.category"
                    list="paste-import-categories"
                    type="text"
                    :aria-label="`Kategoria, wiersz ${pageStartIndex + localIndex + 1}`"
                    class="w-full rounded-lg border border-gray-200 bg-white p-1.5 dark:border-gray-700 dark:bg-[var(--bg-bento)] dark:text-gray-100"
                  />
                </td>
                <td class="px-2 py-2">
                  <textarea
                    v-model="row.description"
                    rows="2"
                    :aria-label="`Opis, wiersz ${pageStartIndex + localIndex + 1}`"
                    class="w-full rounded-lg border border-gray-200 bg-white p-1.5 dark:border-gray-700 dark:bg-[var(--bg-bento)] dark:text-gray-100"
                  ></textarea>
                </td>
                <td class="px-2 py-2 text-center">
                  <button
                    type="button"
                    class="rounded-lg px-1.5 py-1 text-red-600 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-900/30"
                    :aria-label="`Usuń wiersz ${pageStartIndex + localIndex + 1}`"
                    @click="removeRow(row.id)"
                  >
                    ✕
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div
          v-if="totalPages > 1"
          class="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-600 dark:text-gray-300"
        >
          <span>
            Wiersze {{ pageStartIndex + 1 }}–{{ pageEndIndex }} z {{ rows.length }}
          </span>
          <div class="flex items-center gap-2">
            <BaseButton
              color="gray"
              size="sm"
              :disabled="currentPage <= 1"
              @click="currentPage -= 1"
            >
              Poprzednia
            </BaseButton>
            <span>Strona {{ currentPage }} z {{ totalPages }}</span>
            <BaseButton
              color="gray"
              size="sm"
              :disabled="currentPage >= totalPages"
              @click="currentPage += 1"
            >
              Następna
            </BaseButton>
          </div>
        </div>

        <p v-if="invalidCount > 0" class="text-xs text-red-600 dark:text-red-400">
          Uzupełnij pytanie, trzy odpowiedzi, kategorię i wskaż dokładnie jedną poprawną odpowiedź w
          każdym wierszu.
        </p>

        <div
          class="flex flex-wrap items-center justify-end gap-2 border-t border-gray-200 pt-4 dark:border-gray-700"
        >
          <BaseButton color="gray" :disabled="importing" @click="cancel">Anuluj</BaseButton>
          <BaseButton color="green" :loading="importing" :disabled="!canImport" @click="submit">
            Importuj {{ importCountLabel }}
          </BaseButton>
        </div>
      </section>
    </template>

    <section v-else class="surface p-4 sm:p-6">
      <p class="text-sm text-gray-500 dark:text-gray-400">
        Wklej dane i kliknij „Wczytaj do tabeli”.
      </p>
    </section>

    <datalist id="paste-import-categories">
      <option v-for="category in categories" :key="category" :value="category"></option>
    </datalist>
  </div>
</template>

<script setup>
import { computed, inject, ref, shallowRef, watch } from 'vue';
import { useStore } from 'vuex';
import apiClient from '@/api';
import BaseButton from '@/components/base/BaseButton.vue';
import { pluralizePl } from '@/utils/pluralize';
import {
  DUPLICATE_COLORS,
  DUPLICATE_COLUMNS,
  duplicateRowIds,
  markDuplicateGroups,
  parsePastedTable,
  rowsToApiPayload,
} from '@/utils/pasteImport';
import { queueRowsImport } from '@/services/offlineSync';
import { isNetworkError } from '@/utils/networkError';

const emit = defineEmits(['cancel', 'imported']);
const store = useStore();
const showAlert = inject('showAlert');
const showProgress = inject('showProgress');
const updateProgress = inject('updateProgress');
const hideProgress = inject('hideProgress');

const rawText = ref('');
// Przy 30k wierszy płytka reaktywność unika 30k głębokich proxy; edycja pola
// jest widoczna w DOM przez v-model, a walidację odświeża validationTick.
const rows = shallowRef([]);
const validationTick = ref(0);
const ROWS_PER_PAGE = 100;
const currentPage = ref(1);
const duplicateColumns = ref(['question']);
const duplicateGroups = ref([]);
const duplicateColors = ref({});
const skipDuplicates = ref(true);
const importing = ref(false);

const totalPages = computed(() => Math.max(1, Math.ceil(rows.value.length / ROWS_PER_PAGE)));
const pageStartIndex = computed(() => (currentPage.value - 1) * ROWS_PER_PAGE);
const pageEndIndex = computed(() =>
  Math.min(pageStartIndex.value + ROWS_PER_PAGE, rows.value.length)
);
const visibleRows = computed(() => {
  validationTick.value;
  return rows.value.slice(pageStartIndex.value, pageStartIndex.value + ROWS_PER_PAGE);
});
const rowById = computed(() => new Map(rows.value.map((row) => [row.id, row])));
const invalidCount = ref(0);
// Zbiór pomocniczy (niereaktywny) — przy 30k wierszy nie przeliczamy walidacji
// całej tabeli po edycji jednego pola.
let invalidRowIds = new Set();

const categories = computed(() =>
  (store.getters['questions/getCategories'] || []).slice().sort((a, b) => a.localeCompare(b))
);

const canImport = computed(
  () => rows.value.length > 0 && invalidCount.value === 0 && !importing.value
);
const importCountLabel = computed(() => {
  const count = rows.value.length;
  if (!count) return 'pytania';
  return pluralizePl(count, '1 pytanie', `${count} pytania`, `${count} pytań`);
});

function colorClass(index) {
  return DUPLICATE_COLORS[index % DUPLICATE_COLORS.length] || '';
}

function rowColorClass(row) {
  const color = duplicateColors.value[row.id];
  if (color === undefined) return '';
  return DUPLICATE_COLORS[color] || '';
}

function rowErrors(row) {
  const errors = {};
  if (!String(row.question || '').trim()) errors.question = 'Brak treści pytania.';
  for (const key of ['a', 'b', 'c']) {
    if (!String(row[key] || '').trim()) errors[key] = `Brak odpowiedzi ${key.toUpperCase()}.`;
  }
  if (!['a', 'b', 'c'].includes(row.correct)) errors.correct = 'Wskaż poprawną odpowiedź.';
  if (!String(row.category || '').trim()) errors.category = 'Brak kategorii.';
  return errors;
}

function setInvalidCount(nextSet) {
  invalidRowIds = nextSet;
  invalidCount.value = invalidRowIds.size;
}

function updateRowValidity(row) {
  if (!row) return;
  const wasInvalid = invalidRowIds.has(row.id);
  const isInvalid = Object.keys(rowErrors(row)).length > 0;
  if (isInvalid === wasInvalid) return;
  if (isInvalid) invalidRowIds.add(row.id);
  else invalidRowIds.delete(row.id);
  invalidCount.value = invalidRowIds.size;
}

function handleTableEdit(event) {
  clearDuplicateMarks();
  validationTick.value += 1;
  const rowId = event.target?.closest?.('tr[data-row-id]')?.dataset?.rowId;
  if (!rowId) return;
  updateRowValidity(rowById.value.get(rowId));
}

function resetTable() {
  rows.value = [];
  currentPage.value = 1;
  setInvalidCount(new Set());
  duplicateGroups.value = [];
  duplicateColors.value = {};
}

function cancel() {
  if (importing.value) return;
  emit('cancel');
}

function addRow() {
  const next = rows.value.length + 1;
  const row = {
    id: `new-${Date.now()}-${next}`,
    question: '',
    a: '',
    b: '',
    c: '',
    correct: '',
    category: '',
    description: '',
    note: '',
  };
  rows.value = [...rows.value, row];
  invalidRowIds.add(row.id);
  invalidCount.value = invalidRowIds.size;
  currentPage.value = totalPages.value;
  clearDuplicateMarks();
}

function removeRow(id) {
  rows.value = rows.value.filter((row) => row.id !== id);
  if (invalidRowIds.delete(id)) invalidCount.value = invalidRowIds.size;
  if (currentPage.value > totalPages.value) currentPage.value = totalPages.value;
  clearDuplicateMarks();
}

function loadTable() {
  if (!rawText.value.trim()) {
    showAlert?.('warning', 'Wklej najpierw dane z arkusza.');
    return;
  }
  let parsed;
  try {
    parsed = parsePastedTable(rawText.value);
  } catch (error) {
    showAlert?.('error', 'Nie udało się odczytać tabeli.');
    return;
  }
  if (!parsed.rows.length) {
    showAlert?.('warning', 'Nie znaleziono wierszy do importu.');
    return;
  }
  rows.value = parsed.rows;
  currentPage.value = 1;
  const invalid = new Set();
  for (const row of parsed.rows) {
    if (Object.keys(rowErrors(row)).length > 0) invalid.add(row.id);
  }
  setInvalidCount(invalid);
  duplicateGroups.value = [];
  duplicateColors.value = {};
  showAlert?.(
    'success',
    parsed.hasHeader
      ? `Wczytano ${parsed.rows.length} wierszy (nagłówki rozpoznane).`
      : `Wczytano ${parsed.rows.length} wierszy w domyślnej kolejności kolumn.`,
    4000
  );
}

function searchDuplicates() {
  if (!duplicateColumns.value.length) {
    showAlert?.('warning', 'Wybierz co najmniej jedną kolumnę do szukania duplikatów.');
    return;
  }
  const result = markDuplicateGroups(rows.value, duplicateColumns.value);
  duplicateGroups.value = result.groups;
  duplicateColors.value = result.colors;
  showAlert?.(
    result.groups.length ? 'info' : 'success',
    result.groups.length
      ? `Znaleziono ${result.groups.length} ${pluralizePl(result.groups.length, 'grupę', 'grupy', 'grup')} duplikatów.`
      : 'Nie znaleziono duplikatów w wybranych kolumnach.',
    4000
  );
}

function clearDuplicateMarks() {
  if (duplicateGroups.value.length === 0 && Object.keys(duplicateColors.value).length === 0) {
    return;
  }
  duplicateGroups.value = [];
  duplicateColors.value = {};
}

watch(
  duplicateColumns,
  () => {
    clearDuplicateMarks();
  },
  { deep: true }
);

async function queuePayload(payloadRows) {
  await queueRowsImport(payloadRows);
  hideProgress?.();
  showAlert?.(
    'warning',
    `Zapisano ${payloadRows.length} pytań w kolejce offline. Import wyśle się automatycznie po powrocie sieci.`,
    7000
  );
  emit('imported', { queued: true, added: 0 });
}

async function submit() {
  if (!canImport.value) return;
  importing.value = true;

  const result = markDuplicateGroups(rows.value, duplicateColumns.value);
  let filteredRows = rows.value;
  if (skipDuplicates.value && result.groups.length > 0) {
    const idsToSkip = duplicateRowIds(result.groups.map((group) => ({ ids: group.ids.slice(1) })));
    filteredRows = rows.value.filter((row) => !idsToSkip.has(String(row.id)));
  }

  if (filteredRows.length === 0) {
    importing.value = false;
    showAlert?.('warning', 'Po pominięciu duplikatów nie ma czego importować.');
    return;
  }

  const payloadRows = rowsToApiPayload(filteredRows);

  try {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      showProgress?.('info', 'Zapisywanie importu w kolejce offline…', null);
      await queuePayload(payloadRows);
      return;
    }

    showProgress?.('info', `Importowanie ${payloadRows.length} pytań…`, 0);
    const response = await apiClient.silentPost(
      '/questions/import/rows',
      { rows: payloadRows },
      {
        timeout: 300000,
        skipErrorPage: true,
        onUploadProgress: (event) => {
          const total = event?.total || 0;
          if (!event?.lengthComputable || !total) {
            updateProgress?.(null, 'Wysyłanie pytań…');
            return;
          }
          if (event.loaded >= total) {
            updateProgress?.(null, 'Serwer przetwarza pytania…');
            return;
          }
          const percent = Math.min(95, Math.round((event.loaded / total) * 100));
          updateProgress?.(percent, 'Wysyłanie pytań…');
        },
      }
    );
    hideProgress?.();
    const data = response.data || {};
    showAlert?.(
      'success',
      `Zaimportowano ${data.added ?? payloadRows.length} pytań do bazy.`,
      6000
    );
    emit('imported', data);
  } catch (error) {
    hideProgress?.();
    if (isNetworkError(error)) {
      // Sieć zerwała się w trakcie — zapisujemy całość do kolejki.
      try {
        showProgress?.('info', 'Zapisywanie importu w kolejce offline…', null);
        await queuePayload(payloadRows);
      } catch (queueError) {
        hideProgress?.();
        showAlert?.('error', queueError?.message || 'Nie udało się zapisać importu offline.', 8000);
      }
      return;
    }
    const details = error?.response?.data?.errors;
    const firstDetail =
      Array.isArray(details) && details.length
        ? ` Wiersz ${details[0].row}: ${details[0].message}`
        : '';
    showAlert?.(
      'error',
      `${error?.response?.data?.message || 'Nie udało się zaimportować pytań.'}${firstDetail}`,
      8000
    );
  } finally {
    importing.value = false;
  }
}
</script>
