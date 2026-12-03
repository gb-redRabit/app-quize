<template>
  <div class="app-shell flex min-h-[70vh] items-center justify-center py-10">
    <section class="surface w-full max-w-lg p-8 text-center" data-testid="server-error">
      <p class="text-xs font-semibold uppercase tracking-wider text-red-700 dark:text-red-300">
        Błąd 500
      </p>
      <div
        class="mx-auto mt-4 grid h-16 w-16 place-items-center rounded-2xl bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300"
        aria-hidden="true"
      >
        <svg class="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"
          />
        </svg>
      </div>

      <h1 class="mt-5 text-2xl font-semibold tracking-tight text-gray-900 dark:text-gray-50">
        Błąd serwera
      </h1>
      <p class="mt-2 text-sm text-gray-600 dark:text-gray-300">
        Coś poszło nie tak po stronie serwera. Spróbuj ponownie za chwilę lub wróć na
        stronę główną.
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
