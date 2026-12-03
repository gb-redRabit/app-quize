<template>
  <div class="app-shell flex min-h-[70vh] items-center justify-center py-10">
    <section class="surface w-full max-w-lg p-8 text-center" data-testid="not-found">
      <p class="text-xs font-semibold uppercase tracking-wider text-[var(--accent-text)]">
        Błąd 404
      </p>
      <div
        class="mx-auto mt-4 grid h-16 w-16 place-items-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-text)]"
        aria-hidden="true"
      >
        <svg class="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="M21 21l-4.35-4.35M17 10.5a6.5 6.5 0 11-13 0 6.5 6.5 0 0113 0z"
          />
        </svg>
      </div>

      <h1 class="mt-5 text-2xl font-semibold tracking-tight text-gray-900 dark:text-gray-50">
        Nie znaleziono strony
      </h1>
      <p class="mt-2 text-sm text-gray-600 dark:text-gray-300">
        Strona, której szukasz, nie istnieje lub została przeniesiona.
      </p>

      <div class="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
        <BaseButton color="blue" tag="router-link" :to="{ name: 'Home' }">
          Wróć na stronę główną
        </BaseButton>
        <BaseButton color="gray" variant="outline" @click="goBack">
          Wróć do poprzedniej strony
        </BaseButton>
      </div>
    </section>
  </div>
</template>

<script setup>
import { inject, defineAsyncComponent } from 'vue';
import { useRouter } from 'vue-router';

const BaseButton = defineAsyncComponent(() => import('@/components/base/BaseButton.vue'));
const router = useRouter();
const showAlert = inject('showAlert', null);

function goBack() {
  if (window.history.length > 1) {
    router.go(-1);
    return;
  }
  router.push('/');
  showAlert?.('info', 'Przekierowano na stronę główną');
}
</script>
