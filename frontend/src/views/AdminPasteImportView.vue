<template>
  <div class="app-shell">
    <PageHeader
      eyebrow="Administracja"
      title="Wklej pytania z arkusza"
      subtitle="Skopiuj tabelę z Excela lub Google Sheets, sprawdź wiersze i zaimportuj je do bazy."
    >
      <template #actions>
        <BaseButton tag="router-link" :to="{ name: 'AdminView' }" color="gray" variant="outline">
          Wróć do panelu
        </BaseButton>
      </template>
    </PageHeader>

    <AdminPasteImportForm @cancel="goBack" @imported="handleImported" />
  </div>
</template>

<script setup>
import { defineAsyncComponent } from 'vue';
import { useRouter } from 'vue-router';
import { useStore } from 'vuex';
import BaseButton from '@/components/base/BaseButton.vue';
import PageHeader from '@/components/layout/PageHeader.vue';

const AdminPasteImportForm = defineAsyncComponent(
  () => import('@/components/admin/AdminPasteImportForm.vue')
);

const router = useRouter();
const store = useStore();

function goBack() {
  router.push({ name: 'AdminView' });
}

async function handleImported() {
  await store.dispatch('questions/fetchStats').catch(() => {});
  goBack();
}
</script>
