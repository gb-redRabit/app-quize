<template>
  <div class="space-y-5" data-testid="admin-mascot-tab">
    <section class="surface p-5 sm:p-6">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 class="text-xl font-semibold" style="color: var(--text-primary)">
            Krasnoludek-prawnik
          </h2>
          <p class="mt-1 max-w-2xl text-sm" style="color: var(--text-muted)">
            Podgląd modelu 3D i wszystkich obecnie zaimplementowanych animacji. Animacje są
            proceduralne — jeden model, różne stany ruchu.
          </p>
        </div>
        <span
          class="rounded-full px-3 py-1 text-[11px] font-semibold"
          style="background-color: var(--accent-soft); color: var(--accent-text)"
        >
          {{ activeVariant.label }}
        </span>
      </div>

      <div class="mt-5 grid gap-6 xl:grid-cols-[360px,1fr]">
        <div>
          <div class="mb-3 flex flex-wrap gap-2">
            <button
              v-for="(variant, key) in variants"
              :key="key"
              type="button"
              class="rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors"
              :style="
                variantKey === key
                  ? 'background-color: var(--accent); border-color: var(--accent); color: #fff'
                  : 'border-color: var(--border-bento); color: var(--text-muted)'
              "
              @click="variantKey = key"
            >
              {{ key.toUpperCase() }} · {{ variant.label }}
            </button>
          </div>

          <DwarfLawyerMascot
            :key="variantKey"
            ref="mascotRef"
            :variant="variantKey"
            :height="280"
          />

          <div class="mt-3 grid grid-cols-2 gap-2">
            <BaseButton color="gray" size="sm" @click="play('idle')">
              Idle
            </BaseButton>
            <BaseButton color="gray" size="sm" @click="play('look')">
              Patrzenie
            </BaseButton>
            <BaseButton color="gray" size="sm" @click="play('wave')">
              Machnięcie
            </BaseButton>
            <BaseButton color="blue" size="sm" @click="play('celebrate')">
              Celebracja
            </BaseButton>
            <BaseButton color="gray" size="sm" @click="play('encourage')">
              Zniechęcenie
            </BaseButton>
            <BaseButton color="gray" size="sm" @click="play('reset')">
              Reset
            </BaseButton>
          </div>
        </div>

        <div class="space-y-3">
          <article
            v-for="animation in animations"
            :key="animation.id"
            class="rounded-xl border p-3.5"
            style="border-color: var(--border-bento); background-color: var(--bg-subtle)"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h3 class="text-sm font-semibold" style="color: var(--text-primary)">
                {{ animation.name }}
              </h3>
              <span
                class="rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
                style="background-color: var(--accent-soft); color: var(--accent-text)"
              >
                {{ animation.status }}
              </span>
            </div>
            <p class="mt-1.5 text-sm" style="color: var(--text-muted)">
              {{ animation.description }}
            </p>
            <p class="mt-1.5 text-xs" style="color: var(--text-muted)">
              <strong>Wyzwalacz:</strong> {{ animation.trigger }}
            </p>
            <p
              v-if="animation.todo"
              class="mt-1.5 text-xs font-medium"
              style="color: var(--accent-text)"
            >
              Do dopracowania: {{ animation.todo }}
            </p>
          </article>
        </div>
      </div>
    </section>

    <section class="surface p-5 sm:p-6">
      <h3 class="text-base font-semibold" style="color: var(--text-primary)">
        Jak zgłaszać poprawki
      </h3>
      <p class="mt-2 text-sm" style="color: var(--text-muted)">
        Wystarczy napisać nazwę animacji i co poprawić, np. „Celebracja — za niski podskok”
        albo „Patrzenie — głowa za mocno skręca w prawo”. Na tej podstawie zmienię parametry
        ruchu, a nie cały model.
      </p>
      <ul class="mt-3 list-disc space-y-1 pl-5 text-sm" style="color: var(--text-muted)">
        <li>Idle / patrzenie / machnięcie / celebracja / zniechęcenie — dostępne powyżej.</li>
        <li>Pauza i statyczna klatka przy `prefers-reduced-motion` są częścią komponentu.</li>
        <li>Model jest wspólny dla wszystkich wariantów kolorystycznych A/B/C.</li>
      </ul>
    </section>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import BaseButton from '@/components/base/BaseButton.vue';
import DwarfLawyerMascot from '@/components/mascot/DwarfLawyerMascot.vue';
import { DWARF_VARIANTS } from '@/components/mascot/dwarfModel';

const variants = DWARF_VARIANTS;
const variantKey = ref('cognac');
const mascotRef = ref(null);
const activeVariant = computed(
  () => DWARF_VARIANTS[variantKey.value] || DWARF_VARIANTS.cognac
);

const animations = [
  {
    id: 'idle',
    name: 'Idle — oddech i mruganie',
    status: 'działa',
    description:
      'Delikatne unoszenie klatki, bujanie głowy, okresowe mruganie i drobny ruch teczki. Postać ma sprawiać wrażenie żywej, ale nie rozpraszać.',
    trigger: 'automatycznie po rozwinięciu maskotki',
  },
  {
    id: 'look',
    name: 'Patrzenie za kursorem',
    status: 'działa',
    description:
      'Głowa i tułów obracają się w stronę kursora w całym oknie. Ruch jest ograniczony i wygładzony, po zjechaniu kursorem wraca do neutralnej pozycji.',
    trigger: 'ruch kursora',
    todo: 'sprawdzić zakres skrętu i tempo powrotu',
  },
  {
    id: 'wave',
    name: 'Machnięcie',
    status: 'działa',
    description:
      'Prawa ręka unosi się i delikatnie macha. Lewa ręka z teczką pozostaje stabilna.',
    trigger: 'najechanie kursorem na kartę lub przycisk „Machnięcie”',
  },
  {
    id: 'celebrate',
    name: 'Celebracja',
    status: 'działa',
    description:
      'Obie ręce w górę, podskok i komunikat „Świetny wynik!”. Postać przez chwilę „cieszy się” wynikiem.',
    trigger: 'klik w maskotkę lub wynik quizu ≥ 60%',
    todo: 'ustalić wysokość podskoku i tempo',
  },
  {
    id: 'encourage',
    name: 'Zniechęcenie / motywacja',
    status: 'działa',
    description:
      'Głowa kiwa się na boki, a komunikat zachęca do kolejnej próby. Brak agresywnej negatywnej reakcji.',
    trigger: 'wynik quizu < 60% lub przycisk „Zniechęcenie”',
  },
  {
    id: 'pause',
    name: 'Pauza i reduced motion',
    status: 'działa',
    description:
      'Przycisk pauzy zatrzymuje pętlę. Przy `prefers-reduced-motion` albo `saveData` renderowana jest jedna statyczna klatka.',
    trigger: 'przycisk pauzy / ustawienia systemowe',
  },
];

function play(action) {
  if (action === 'reset' || action === 'idle') {
    mascotRef.value?.resetPose();
    return;
  }
  if (action === 'wave') mascotRef.value?.wave();
  if (action === 'celebrate') mascotRef.value?.celebrate();
  if (action === 'encourage') mascotRef.value?.encourage();
  if (action === 'look') mascotRef.value?.lookDemo();
}
</script>
