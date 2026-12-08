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
            <BaseButton color="gray" size="sm" @click="play('motivate')">
              Motywacja
            </BaseButton>
            <BaseButton color="gray" size="sm" @click="play('discourage')">
              Zniechęcenie
            </BaseButton>
            <BaseButton color="gray" size="sm" @click="play('jump')">
              Skok
            </BaseButton>
            <BaseButton color="gray" size="sm" @click="play('focus')">
              Skupienie
            </BaseButton>
            <BaseButton color="gray" size="sm" @click="play('walk-forward')">
              Chód przód
            </BaseButton>
            <BaseButton color="gray" size="sm" @click="play('walk-back')">
              Chód tył
            </BaseButton>
            <BaseButton color="gray" size="sm" @click="play('walk-left')">
              Chód lewo
            </BaseButton>
            <BaseButton color="gray" size="sm" @click="play('walk-right')">
              Chód prawo
            </BaseButton>
            <BaseButton color="gray" size="sm" @click="play('dance-conga')">
              Conga
            </BaseButton>
            <BaseButton color="gray" size="sm" @click="play('dance-mahna')">
              Mahna Mahna
            </BaseButton>
            <BaseButton color="gray" size="sm" @click="play('dance-moonwalk')">
              Moonwalk
            </BaseButton>
            <BaseButton color="gray" size="sm" @click="play('toss')">
              Podrzut teczki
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
        <li>Idle / patrzenie / machnięcie / celebracja / motywacja / zniechęcenie / skok / skupienie / chód / tańce — dostępne powyżej.</li>
        <li>Komunikaty pojawiają się w komiksowym dymku nad postacią.</li>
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
      'Prawa ręka unosi się na zewnątrz, a przedramię macha w naturalny sposób jak u człowieka. Lewa ręka z teczką pozostaje stabilna.',
    trigger: 'najechanie kursorem na kartę lub przycisk „Machnięcie”',
  },
  {
    id: 'celebrate',
    name: 'Celebracja',
    status: 'działa',
    description:
      'Obie ręce idą na zewnątrz i w górę (nie do głowy), podskok, gwiazdki wokół postaci i komiksowy dymek „Świetny wynik!”.',
    trigger: 'klik w maskotkę lub wynik quizu ≥ 60%',
    todo: 'ustalić wysokość podskoku i tempo gwiazdek',
  },
  {
    id: 'motivate',
    name: 'Motywacja',
    status: 'działa',
    description:
      'Osobna animacja dopingująca: łokcie zgięte, pięści uniesione i naprzemienny ruch „dasz radę!”. Komunikat „Nie poddawaj się!”.',
    trigger: 'wynik quizu < 60% lub przycisk „Motywacja”',
  },
  {
    id: 'discourage',
    name: 'Zniechęcenie',
    status: 'działa',
    description:
      'Głowa kiwa się na boki, prawa noga tupie o podłogę, a dymek pokazuje krótki komunikat. Bez agresywnej reakcji.',
    trigger: 'przycisk „Zniechęcenie” (podgląd)',
  },
  {
    id: 'jump',
    name: 'Skok',
    status: 'działa',
    description:
      'Postać odbija się od podłogi, nogi uginają się w kolanach, ręce idą lekko w górę. Po wylądowaniu wraca do idle.',
    trigger: 'przycisk „Skok”',
  },
  {
    id: 'focus',
    name: 'Skupienie',
    status: 'działa',
    description:
      'Postać przymyka oczy i pochyla się w stronę kamery, jakby czytała kodeks z bliska. Po chwili wraca do neutralnej pozycji.',
    trigger: 'przycisk „Skupienie”',
  },
  {
    id: 'walk',
    name: 'Chód — przód / tył / boki',
    status: 'działa',
    description:
      'Osobne cykle chodu z pracą nóg w kolanach i kontrruchem rąk. Wersje boczne przenoszą ciężar ciała na bok.',
    trigger: 'przyciski „Chód przód/tył/lewo/prawo”',
  },
  {
    id: 'dance',
    name: 'Tańce',
    status: 'działa',
    description:
      'Conga — naprzemienne wyrzuty nóg i rąk; Mahna Mahna — sprężyste podskoki i kręcenie głową; Moonwalk — odchylenie do tyłu i przesuwanie stóp.',
    trigger: 'przyciski Conga / Mahna Mahna / Moonwalk',
  },
  {
    id: 'toss',
    name: 'Podrzut teczki',
    status: 'działa',
    description:
      'Teczka wylatuje z dłoni po łuku. Zwykle wraca do ręki; czasem (ok. 25%) spada na podłogę. Wtedy kliknięcie maskotki podnosi ją z powrotem.',
    trigger: 'przycisk „Podrzut teczki” / klik w maskotkę po nieudanym złapaniu',
  },
  {
    id: 'pause',
    name: 'Pauza i reduced motion',
    status: 'działa',
    description:
      'Przycisk pauzy zatrzymuje pętlę. Przy `prefers-reduced-motion` albo `saveData` renderowana jest jedna statyczna klatka. Usta poruszają się, gdy wyświetla się dymek.',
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
  if (action === 'motivate') mascotRef.value?.motivate();
  if (action === 'discourage') mascotRef.value?.discourage();
  if (action === 'look') mascotRef.value?.lookDemo();
  if (action === 'jump') mascotRef.value?.jump();
  if (action === 'focus') mascotRef.value?.focus();
  if (action.startsWith('walk-')) mascotRef.value?.walk(action.slice(5));
  if (action.startsWith('dance-')) mascotRef.value?.dance(action.slice(6));
  if (action === 'toss') mascotRef.value?.tossBriefcase();
}
</script>
