<template>
  <div class="space-y-4">
    <section class="surface p-5 sm:p-6">
      <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div class="min-w-0">
          <h2 class="text-xl font-semibold text-gray-900 dark:text-gray-100">Grupy kategorii</h2>
          <p class="mt-1 max-w-2xl text-sm text-gray-600 dark:text-gray-300">
            Decyduj, które zakładki pojawiają się na stronie głównej i w jakiej kolejności.
            „Wszystkie kategorie” jest zawsze pierwsza, a „Pozostałe” zbiera kategorie nieprzypisane
            do żadnej grupy.
          </p>
        </div>
        <div class="flex shrink-0 gap-2">
          <BaseButton color="gray" size="sm" :disabled="!hasChanges || saving" @click="resetDraft">
            Cofnij zmiany
          </BaseButton>
          <BaseButton
            color="blue"
            size="sm"
            :loading="saving"
            :disabled="!hasChanges"
            @click="save"
          >
            Zapisz grupy
          </BaseButton>
        </div>
      </div>
    </section>

    <div class="grid gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
      <section class="surface p-5">
        <h3 class="text-lg font-semibold text-gray-900 dark:text-gray-100">Grupy</h3>
        <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">
          Kolejność na liście = kolejność zakładek na Home.
        </p>

        <ul class="mt-4 space-y-2">
          <li
            v-for="(group, index) in draftGroups"
            :key="group.key"
            class="rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-[var(--bg-subtle)]"
          >
            <div class="flex items-center gap-2">
              <span
                class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gray-100 text-xs font-semibold text-gray-600 dark:bg-gray-700 dark:text-gray-200"
                aria-hidden="true"
              >
                {{ index + 1 }}
              </span>
              <input
                v-model="group.name"
                type="text"
                :disabled="group.isFallback"
                :aria-label="`Nazwa grupy ${group.name}`"
                class="min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-sm text-gray-900 disabled:bg-gray-100 disabled:text-gray-500 dark:border-gray-700 dark:bg-[var(--bg-bento)] dark:text-gray-100 dark:disabled:bg-[var(--bg-subtle)]"
              />
              <span
                v-if="group.isFallback"
                class="shrink-0 rounded-full bg-yellow-100 px-2 py-0.5 text-[10px] font-semibold text-yellow-800 dark:bg-yellow-900/60 dark:text-yellow-200"
              >
                stała
              </span>
            </div>
            <div class="mt-2 flex items-center justify-between gap-2">
              <span class="text-xs text-gray-500 dark:text-gray-400">
                {{ group.isFallback ? fallbackCategoryCount : group.categories.length }}
                {{
                  pluralizePl(
                    group.isFallback ? fallbackCategoryCount : group.categories.length,
                    'kategoria',
                    'kategorie',
                    'kategorii'
                  )
                }}
              </span>
              <div class="flex items-center gap-1">
                <button
                  type="button"
                  class="rounded-lg px-2 py-1 text-xs text-gray-600 hover:bg-gray-100 disabled:opacity-30 dark:text-gray-300 dark:hover:bg-gray-700"
                  :disabled="index === 0"
                  :aria-label="`Przenieś grupę ${group.name} w górę`"
                  @click="moveGroup(index, -1)"
                >
                  ↑
                </button>
                <button
                  type="button"
                  class="rounded-lg px-2 py-1 text-xs text-gray-600 hover:bg-gray-100 disabled:opacity-30 dark:text-gray-300 dark:hover:bg-gray-700"
                  :disabled="index === draftGroups.length - 1"
                  :aria-label="`Przenieś grupę ${group.name} w dół`"
                  @click="moveGroup(index, 1)"
                >
                  ↓
                </button>
                <button
                  v-if="!group.isFallback"
                  type="button"
                  class="rounded-lg px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-900/30"
                  :aria-label="`Usuń grupę ${group.name}`"
                  @click="removeGroup(group.key)"
                >
                  Usuń
                </button>
              </div>
            </div>
          </li>
        </ul>

        <div class="mt-4 flex gap-2">
          <input
            v-model="newGroupName"
            type="text"
            placeholder="Nazwa nowej grupy"
            aria-label="Nazwa nowej grupy"
            class="min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-sm text-gray-900 dark:border-gray-700 dark:bg-[var(--bg-bento)] dark:text-gray-100"
            @keyup.enter.prevent="addGroup"
          />
          <BaseButton color="green" size="sm" :disabled="!newGroupName.trim()" @click="addGroup">
            Dodaj
          </BaseButton>
        </div>
      </section>

      <section class="surface p-5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-lg font-semibold text-gray-900 dark:text-gray-100">
              Przypisanie kategorii
            </h3>
            <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">
              Wybierz grupę dla każdej kategorii. „Pozostałe” oznacza brak przypisania.
            </p>
          </div>
          <input
            v-model="search"
            type="search"
            placeholder="Szukaj kategorii…"
            aria-label="Szukaj kategorii w grupach"
            class="h-9 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-900 dark:border-gray-700 dark:bg-[var(--bg-bento)] dark:text-gray-100 sm:w-56"
          />
        </div>

        <p
          v-if="filteredCategories.length === 0"
          class="mt-6 text-sm text-gray-500 dark:text-gray-400"
        >
          Brak kategorii spełniających wyszukiwanie.
        </p>
        <ul v-else class="mt-4 max-h-[32rem] space-y-1 overflow-y-auto pr-1">
          <li
            v-for="category in filteredCategories"
            :key="category"
            class="flex flex-col gap-2 rounded-lg px-2 py-2 hover:bg-gray-50 dark:hover:bg-[var(--bg-subtle)] sm:flex-row sm:items-center"
          >
            <span class="min-w-0 flex-1 truncate text-sm text-gray-800 dark:text-gray-100">
              {{ category }}
              <span class="ml-1 text-xs text-gray-500 dark:text-gray-400">
                ({{ categoryCounts[category] || 0 }})
              </span>
            </span>
            <select
              :value="groupForCategory(category)"
              :aria-label="`Grupa dla kategorii ${category}`"
              class="h-9 w-full rounded-lg border border-gray-200 bg-white px-2 text-xs text-gray-700 dark:border-gray-700 dark:bg-[var(--bg-bento)] dark:text-gray-200 sm:w-52"
              @change="assignCategory(category, $event.target.value)"
            >
              <option v-for="group in assignableGroups" :key="group.key" :value="group.key">
                {{ group.name }}
              </option>
            </select>
          </li>
        </ul>
      </section>
    </div>

    <p class="text-xs text-gray-500 dark:text-gray-400">
      Zmiany są zapisywane dopiero po kliknięciu „Zapisz grupy”. Nowe kategorie pytań trafiają
      automatycznie do „Pozostałe”, dopóki nie przypiszesz ich ręcznie.
    </p>
  </div>
</template>

<script setup>
import { computed, inject, onMounted, ref } from 'vue';
import { useStore } from 'vuex';
import BaseButton from '@/components/base/BaseButton.vue';
import { pluralizePl } from '@/utils/pluralize';

const store = useStore();
const showAlert = inject('showAlert');

const draftGroups = ref([]);
const savedSnapshot = ref('[]');
const newGroupName = ref('');
const search = ref('');
const saving = ref(false);

const categories = computed(() =>
  (store.getters['questions/getCategories'] || []).slice().sort((a, b) => a.localeCompare(b))
);
const categoryCounts = computed(() => store.getters['questions/getCategoryCounts'] || {});
const assignableGroups = computed(() => {
  const custom = draftGroups.value.filter((group) => !group.isFallback);
  const fallback = draftGroups.value.find((group) => group.isFallback);
  return fallback ? [...custom, fallback] : custom;
});
const fallbackGroup = computed(() => draftGroups.value.find((group) => group.isFallback));
const fallbackCategoryCount = computed(() => {
  const assigned = new Set(
    draftGroups.value
      .filter((group) => !group.isFallback)
      .flatMap((group) => group.categories || [])
  );
  return categories.value.filter((category) => !assigned.has(category)).length;
});
const filteredCategories = computed(() => {
  const query = search.value.trim().toLowerCase();
  if (!query) return categories.value;
  return categories.value.filter((category) => category.toLowerCase().includes(query));
});
const hasChanges = computed(
  () => JSON.stringify(snapshotGroups(draftGroups.value)) !== savedSnapshot.value
);

function snapshotGroups(groups) {
  return (groups || []).map((group, index) => ({
    key: group.key,
    name: group.name,
    order: index,
    isFallback: Boolean(group.isFallback),
    categories: group.isFallback ? [] : [...(group.categories || [])],
  }));
}

function cloneGroups(groups) {
  return snapshotGroups(groups).map((group) => ({
    ...group,
    categories: [...(group.categories || [])],
  }));
}

async function loadGroups() {
  if (!(store.getters['questions/getCategories'] || []).length) {
    await store.dispatch('questions/fetchStats');
  }
  await store.dispatch('questions/fetchCategoryGroups', { force: true });
  const groups = cloneGroups(store.getters['questions/getCategoryGroups']);
  draftGroups.value = groups.length
    ? groups
    : [
        {
          key: 'pozostale',
          name: 'Pozostałe',
          order: 0,
          isFallback: true,
          categories: [],
        },
      ];
  savedSnapshot.value = JSON.stringify(snapshotGroups(draftGroups.value));
}

function groupForCategory(category) {
  const group = draftGroups.value.find((item) => (item.categories || []).includes(category));
  return group?.key || fallbackGroup.value?.key || 'pozostale';
}

function assignCategory(category, groupKey) {
  const target = draftGroups.value.find((group) => group.key === groupKey);
  if (!target) return;
  draftGroups.value = draftGroups.value.map((group) => {
    const categoriesWithout = (group.categories || []).filter((item) => item !== category);
    const isTarget = group.key === groupKey && !group.isFallback;
    return {
      ...group,
      categories: isTarget ? [...categoriesWithout, category] : categoriesWithout,
    };
  });
}

function moveGroup(index, delta) {
  const nextIndex = index + delta;
  if (nextIndex < 0 || nextIndex >= draftGroups.value.length) return;
  const next = [...draftGroups.value];
  [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
  draftGroups.value = next.map((group, order) => ({ ...group, order }));
}

function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

function addGroup() {
  const name = newGroupName.value.trim();
  if (!name) return;
  if (draftGroups.value.some((group) => group.name.toLowerCase() === name.toLowerCase())) {
    showAlert?.('warning', 'Grupa o tej nazwie już istnieje.');
    return;
  }

  const base = slugify(name) || `grupa-${Date.now().toString(36)}`;
  let key = base;
  let suffix = 2;
  while (draftGroups.value.some((group) => group.key === key)) {
    key = `${base}-${suffix}`;
    suffix += 1;
  }

  draftGroups.value = [
    ...draftGroups.value,
    {
      key,
      name,
      order: draftGroups.value.length,
      isFallback: false,
      categories: [],
    },
  ];
  newGroupName.value = '';
}

function removeGroup(key) {
  const group = draftGroups.value.find((item) => item.key === key);
  if (!group || group.isFallback) return;
  draftGroups.value = draftGroups.value
    .filter((item) => item.key !== key)
    .map((item, order) => ({ ...item, order }));
}

function resetDraft() {
  draftGroups.value = JSON.parse(savedSnapshot.value).map((group) => ({
    ...group,
    categories: [...(group.categories || [])],
  }));
}

async function save() {
  if (saving.value || !hasChanges.value) return;
  saving.value = true;
  try {
    const payload = snapshotGroups(draftGroups.value);
    const result = await store.dispatch('questions/saveCategoryGroups', payload);
    const saved = result?.groups ?? result;
    draftGroups.value = cloneGroups(saved);
    savedSnapshot.value = JSON.stringify(snapshotGroups(draftGroups.value));
    showAlert?.(
      result?.queued ? 'warning' : 'success',
      result?.queued
        ? 'Zapisano lokalnie — grupy wyślą się po powrocie sieci.'
        : 'Grupy kategorii zostały zapisane.'
    );
  } catch (error) {
    showAlert?.('error', error?.response?.data?.message || 'Nie udało się zapisać grup kategorii.');
  } finally {
    saving.value = false;
  }
}

onMounted(loadGroups);
</script>
