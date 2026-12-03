<template>
  <div class="space-y-4">
    <section class="surface p-5 sm:p-6">
      <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 class="text-xl font-semibold text-gray-900 dark:text-gray-100">Ustawienia admina</h2>
          <p class="mt-1 max-w-2xl text-sm text-gray-600 dark:text-gray-300">
            Preferencje pracy z pytaniami. Zapamiętywane lokalnie w tej przeglądarce.
          </p>
        </div>
        <BaseButton color="gray" size="sm" @click="resetPrefs">Przywróć domyślne</BaseButton>
      </div>

      <div class="mt-5 space-y-3">
        <label
          class="flex cursor-pointer items-start gap-3 rounded-xl border border-gray-200 bg-white p-4 transition-colors hover:border-indigo-300 dark:border-gray-700 dark:bg-[var(--bg-subtle)] dark:hover:border-indigo-700"
        >
          <input
            type="checkbox"
            class="mt-0.5 h-4 w-4 shrink-0 rounded-sm"
            :checked="prefs.autoEdit"
            @change="setPref('autoEdit', $event.target.checked)"
          />
          <span class="min-w-0">
            <span class="block font-medium text-gray-900 dark:text-gray-100">
              Edycja od razu po wybraniu pytania
            </span>
            <span class="mt-0.5 block text-sm text-gray-600 dark:text-gray-300">
              Kliknięcie pytania na liście otwiera edytor bez dodatkowego klikania ikony. Wyłączone:
              najpierw widok pytania, edycja po kliknięciu.
            </span>
          </span>
        </label>

        <label
          class="flex cursor-pointer items-start gap-3 rounded-xl border border-gray-200 bg-white p-4 transition-colors hover:border-green-300 dark:border-gray-700 dark:bg-[var(--bg-subtle)] dark:hover:border-green-700"
          :class="{ 'cursor-not-allowed opacity-60': !prefs.autoEdit }"
        >
          <input
            type="checkbox"
            class="mt-0.5 h-4 w-4 shrink-0 rounded-sm"
            :checked="prefs.autoMarkChecked"
            :disabled="!prefs.autoEdit"
            @change="setPref('autoMarkChecked', $event.target.checked)"
          />
          <span class="min-w-0">
            <span class="block font-medium text-gray-900 dark:text-gray-100">
              Automatycznie oznacz jako sprawdzone po przewinięciu do końca
            </span>
            <span class="mt-0.5 block text-sm text-gray-600 dark:text-gray-300">
              Gdy edytor jest otwarty, przewinięcie jego treści do końca ustawia „Sprawdzone” i
              odznacza „Złe” oraz „Nie wiem”, a następnie zapisuje pytanie. Działa tylko z włączoną
              auto-edycją.
            </span>
          </span>
        </label>
      </div>

      <p class="mt-4 text-xs text-gray-500 dark:text-gray-400">
        Ustawienia dotyczą tylko tej przeglądarki/urządzenia. Możesz je zmienić w każdej chwili;
        mają zastosowanie od następnego wybrania pytania.
      </p>
    </section>

    <section class="surface p-5 sm:p-6">
      <h3 class="text-lg font-semibold text-gray-900 dark:text-gray-100">
        Jak działa auto-oznaczanie?
      </h3>
      <ol class="mt-3 list-decimal space-y-2 pl-5 text-sm text-gray-700 dark:text-gray-300">
        <li>Włącz obie opcje powyżej.</li>
        <li>Otwórz kategorię pytań i kliknij pytanie — edytor otworzy się od razu.</li>
        <li>
          Przewiń edytor do dołu. Pytanie zostanie zapisane jako „Sprawdzone”, a „Złe” i „Nie wiem”
          zostaną odznaczone.
        </li>
      </ol>
      <p class="mt-3 text-xs text-gray-500 dark:text-gray-400">
        Auto-oznaczanie nie zadziała, jeśli edytor jest krótszy niż obszar przewijania — wtedy użyj
        checkboxów lub przycisku „Zapisz zmiany”.
      </p>
    </section>
  </div>
</template>

<script setup>
import BaseButton from '@/components/base/BaseButton.vue';
import { useAdminQuestionPrefs } from '@/composables/useAdminQuestionPrefs';

const { prefs, setPref, resetPrefs } = useAdminQuestionPrefs();
</script>
