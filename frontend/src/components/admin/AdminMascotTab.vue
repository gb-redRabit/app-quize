<script setup>
import { computed, ref, shallowRef, useTemplateRef } from 'vue';
import BaseButton from '@/components/base/BaseButton.vue';
import DwarfLawyerMascot from '@/components/mascot/DwarfLawyerMascot.vue';
import { DWARF_VARIANTS } from '@/components/mascot/dwarfModel';
import {
  DWARF_CATEGORIES,
  DWARF_CLIPS,
  DWARF_OVERLAY_PRESETS,
  DWARF_PRESET_SEQUENCES,
} from '@/components/mascot/dwarfAnimations';

const variants = DWARF_VARIANTS;
const variantKey = shallowRef('cognac');
const mascotRef = useTemplateRef('mascotRef');

const speed = shallowRef(1);
const categoryFilter = shallowRef('all');
const queueMode = shallowRef(false);
const loopCustomSequence = shallowRef(false);
const customSequence = ref(['walk-forward', 'hatWave', 'readCode', 'gavelVerdict']);

const liveState = shallowRef({
  clip: 'idle',
  overlay: null,
  queue: [],
  props: {},
  briefcaseDropped: false,
});

const activeVariant = computed(
  () => DWARF_VARIANTS[variantKey.value] || DWARF_VARIANTS.cognac
);

const speedOptions = [
  { value: 0.5, label: '0.5× (slow-mo)' },
  { value: 1, label: '1×' },
  { value: 1.5, label: '1.5×' },
];

const controlGroups = [
  {
    id: 'core',
    title: 'Podstawowe i emocje',
    actions: [
      { id: 'idle', label: 'Idle', color: 'gray' },
      { id: 'look', label: 'Patrzenie', color: 'gray' },
      { id: 'wave', label: 'Machnięcie', color: 'gray' },
      { id: 'celebrate', label: 'Celebracja', color: 'blue' },
      { id: 'motivate', label: 'Motywacja', color: 'gray' },
      { id: 'discourage', label: 'Zniechęcenie', color: 'gray' },
      { id: 'jump', label: 'Skok', color: 'gray' },
      { id: 'focus', label: 'Skupienie', color: 'gray' },
      { id: 'sleep', label: 'Drzemka', color: 'gray' },
      { id: 'wakeUp', label: 'Pobudka', color: 'gray' },
    ],
  },
  {
    id: 'lawyer',
    title: 'Nowe animacje prawnicze i interakcje',
    actions: [
      { id: 'monocleInspect', label: 'Monokl', color: 'blue' },
      { id: 'pocketWatch', label: 'Zegarek', color: 'blue' },
      { id: 'readCode', label: 'Kodeks', color: 'blue' },
      { id: 'gavelVerdict', label: 'Wyrok (młotek)', color: 'blue' },
      { id: 'objection', label: 'Sprzeciw!', color: 'blue' },
      { id: 'eureka', label: 'Olśnienie', color: 'blue' },
      { id: 'courtBow', label: 'Ukłon sądowy', color: 'blue' },
      { id: 'attentive', label: 'Słucham (menu)', color: 'gray' },
      { id: 'peekObjection', label: 'Wychył: Sprzeciw', color: 'gray' },
      { id: 'peekWatch', label: 'Wychył: Zegarek', color: 'gray' },
      { id: 'peekStreak', label: 'Wychył: Brawo', color: 'gray' },
    ],
  },
  {
    id: 'props',
    title: 'Rekwizyty — cylinder i teczka',
    actions: [
      { id: 'hatWave', label: 'Cylinder', color: 'gray' },
      { id: 'toss', label: 'Podrzut teczki', color: 'gray' },
      { id: 'tossCatch', label: 'Podrzut (złap)', color: 'gray' },
      { id: 'tossDrop', label: 'Upuść teczkę', color: 'gray' },
      { id: 'pickup', label: 'Podnieś teczkę', color: 'gray' },
      { id: 'reset', label: 'Reset', color: 'gray' },
    ],
  },
  {
    id: 'locomotion',
    title: 'Chód i tańce',
    actions: [
      { id: 'walk-forward', label: 'Chód przód', color: 'gray' },
      { id: 'walk-back', label: 'Chód tył', color: 'gray' },
      { id: 'walk-left', label: 'Chód lewo', color: 'gray' },
      { id: 'walk-right', label: 'Chód prawo', color: 'gray' },
      { id: 'dance-conga', label: 'Conga', color: 'gray' },
      { id: 'dance-mahna', label: 'Mahna Mahna', color: 'gray' },
      { id: 'dance-moonwalk', label: 'Moonwalk', color: 'gray' },
    ],
  },
];

const extraSystemCards = [
  {
    id: 'look',
    name: 'Patrzenie za kursorem (oczy + głowa + szyja)',
    category: 'core',
    status: 'działa',
    playable: true,
    queueable: false,
    description:
      'Trójstopniowe śledzenie kursora: źrenice z odblaskiem w białkach oczu, głowa oraz delikatny skręt szyi i tułowia. Płynnie wygasa podczas animacji wymagających skupienia na rekwizycie.',
    trigger: 'ruch kursora w oknie lub przycisk „Patrzenie”',
  },
  {
    id: 'pause',
    name: 'Reduced motion i synchronizacja ust',
    category: 'core',
    status: 'działa',
    playable: false,
    queueable: false,
    description:
      'Przy `prefers-reduced-motion` renderowana jest statyczna klatka zamiast pętli WebGL. Usta z językiem i wąsy poruszają się podczas wypowiadania dymku.',
    trigger: 'ustawienia systemowe',
  },
];

const allCatalogEntries = computed(() => {
  const clipEntries = Object.values(DWARF_CLIPS).map((clip) => ({
    id: clip.id,
    name: clip.name,
    shortLabel: clip.shortLabel || clip.id,
    category: clip.category || 'core',
    status: clip.status || 'działa',
    overlayReady: Boolean(clip.overlayReady),
    description: clip.description,
    trigger: clip.trigger,
    duration: clip.duration,
    playable: true,
    queueable: clip.id !== 'idle',
  }));
  return [...clipEntries, ...extraSystemCards];
});

const filteredAnimations = computed(() => {
  if (categoryFilter.value === 'all') return allCatalogEntries.value;
  return allCatalogEntries.value.filter((item) => item.category === categoryFilter.value);
});

const filterTabs = computed(() => [
  { id: 'all', label: `Wszystkie (${allCatalogEntries.value.length})` },
  ...DWARF_CATEGORIES.map((cat) => ({
    id: cat.id,
    label: `${cat.label} (${allCatalogEntries.value.filter((a) => a.category === cat.id).length})`,
  })),
]);

const activeClipLabel = computed(
  () => DWARF_CLIPS[liveState.value.clip]?.shortLabel || liveState.value.clip
);

const activeOverlayLabel = computed(() =>
  liveState.value.overlay
    ? DWARF_CLIPS[liveState.value.overlay]?.shortLabel || liveState.value.overlay
    : 'brak'
);

const liveQueueLabels = computed(() =>
  (liveState.value.queue || []).map((id) => DWARF_CLIPS[id]?.shortLabel || id)
);

const headingStyle = { color: 'var(--text-primary)' };
const mutedStyle = { color: 'var(--text-muted)' };
const accentPillStyle = {
  backgroundColor: 'var(--accent-soft)',
  color: 'var(--accent-text)',
};
const cardBoxStyle = {
  borderColor: 'var(--border-bento)',
  backgroundColor: 'var(--bg-subtle)',
};

function togglePillStyle(active) {
  return active
    ? {
        backgroundColor: 'var(--accent)',
        borderColor: 'var(--accent)',
        color: '#fff',
      }
    : {
        borderColor: 'var(--border-bento)',
        color: 'var(--text-muted)',
      };
}

function selectVariant(key) {
  variantKey.value = key;
}

function changeSpeed(nextSpeed) {
  speed.value = nextSpeed;
  mascotRef.value?.setSpeed(nextSpeed);
}

function onMascotStateChange(payload) {
  liveState.value = payload;
}

function clipShortLabel(id) {
  return DWARF_CLIPS[id]?.shortLabel || id;
}

function addToCustomSequence(id) {
  if (!DWARF_CLIPS[id] || id === 'idle') return;
  customSequence.value = [...customSequence.value, id];
}

function removeFromCustomSequence(index) {
  customSequence.value = customSequence.value.filter((_, idx) => idx !== index);
}

function clearCustomSequence() {
  customSequence.value = [];
}

function runCustomSequence() {
  if (!customSequence.value.length) return;
  mascotRef.value?.playSequence(customSequence.value, {
    loop: loopCustomSequence.value,
  });
}

function runPresetSequence(preset) {
  customSequence.value = [...preset.steps];
  mascotRef.value?.playSequence(preset.steps, {
    message: preset.message,
  });
}

function runOverlayPreset(preset) {
  mascotRef.value?.playOverlay(preset.base, preset.overlay, {
    message: preset.message,
  });
}

function play(action) {
  const mascot = mascotRef.value;
  if (!mascot) return;

  if (action === 'reset' || action === 'idle') {
    mascot.resetPose();
    return;
  }
  if (action === 'look') {
    mascot.lookDemo();
    return;
  }

  if (queueMode.value && DWARF_CLIPS[action]) {
    mascot.enqueueClip(action);
    return;
  }

  if (action === 'wave') mascot.wave();
  else if (action === 'celebrate') mascot.celebrate();
  else if (action === 'motivate') mascot.motivate();
  else if (action === 'discourage') mascot.discourage();
  else if (action === 'jump') mascot.jump();
  else if (action === 'focus') mascot.focus();
  else if (action.startsWith('walk-')) mascot.walk(action.slice(5));
  else if (action.startsWith('dance-')) mascot.dance(action.slice(6));
  else if (action === 'hatWave') mascot.hatWave();
  else if (action === 'toss') mascot.tossBriefcase();
  else if (action === 'tossCatch') mascot.tossBriefcase('catch');
  else if (action === 'tossDrop') mascot.dropBriefcase();
  else if (action === 'pickup') mascot.pickUpBriefcase();
  else if (DWARF_CLIPS[action]) mascot.playClip(action);
}
</script>

<template>
  <div class="space-y-5" data-testid="admin-mascot-tab">
    <section class="surface p-5 sm:p-6">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 class="text-xl font-semibold" :style="headingStyle">
            Krasnoludek-prawnik — studio modelu i animacji 3D
          </h2>
          <p class="mt-1 max-w-3xl text-sm" :style="mutedStyle">
            Rozbudowany rig 3D z artykułowanymi palcami, oczami, powiekami, brwiami, wąsami,
            warkoczem brody, połami fraka, krawatem oraz przepinanymi rekwizytami (cylinder,
            monokl na złotym łańcuszku, zegarek kieszonkowy, kodeks, młotek sędziowski i teczka).
          </p>
        </div>
        <span
          class="rounded-full px-3 py-1 text-[11px] font-semibold"
          :style="accentPillStyle"
        >
          {{ activeVariant.label }}
        </span>
      </div>

      <div class="mt-5 grid gap-6 xl:grid-cols-[400px,1fr]">
        <!-- Lewa kolumna: scena 3D + sterowanie -->
        <div class="space-y-4">
          <div class="flex flex-wrap gap-2">
            <button
              v-for="(variant, key) in variants"
              :key="key"
              type="button"
              class="rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors"
              :style="togglePillStyle(variantKey === key)"
              @click="selectVariant(key)"
            >
              {{ key.toUpperCase() }} · {{ variant.label }}
            </button>
          </div>

          <DwarfLawyerMascot
            :key="variantKey"
            ref="mascotRef"
            :variant="variantKey"
            :height="320"
            @state-change="onMascotStateChange"
          />

          <!-- Pasek stanu na żywo i prędkości -->
          <div class="rounded-xl border p-3 text-xs space-y-2" :style="cardBoxStyle">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span :style="mutedStyle">
                Stan:
                <strong :style="headingStyle">{{ activeClipLabel }}</strong>
                <template v-if="liveState.overlay">
                  + nakładka <strong :style="headingStyle">{{ activeOverlayLabel }}</strong>
                </template>
              </span>
              <span
                class="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                :style="accentPillStyle"
              >
                {{ liveState.briefcaseDropped ? 'Teczka na podłodze' : 'Teczka w dłoni' }}
              </span>
            </div>

            <div v-if="liveQueueLabels.length" class="text-[11px]" :style="mutedStyle">
              W kolejce: <strong :style="headingStyle">{{ liveQueueLabels.join(' → ') }}</strong>
            </div>

            <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div class="flex items-center gap-1.5">
                <span :style="mutedStyle">Tempo:</span>
                <button
                  v-for="opt in speedOptions"
                  :key="opt.value"
                  type="button"
                  class="rounded-md border px-2 py-0.5 text-[11px] font-semibold transition-colors"
                  :style="togglePillStyle(speed === opt.value)"
                  @click="changeSpeed(opt.value)"
                >
                  {{ opt.label }}
                </button>
              </div>

              <button
                type="button"
                data-testid="mascot-queue-toggle"
                class="rounded-md border px-2.5 py-0.5 text-[11px] font-semibold transition-colors"
                :style="togglePillStyle(queueMode)"
                @click="queueMode = !queueMode"
              >
                {{ queueMode ? 'Tryb: Kolejkuj' : 'Tryb: Odtwórz od razu' }}
              </button>
            </div>
          </div>

          <!-- Grupy przycisków animacji -->
          <div
            v-for="group in controlGroups"
            :key="group.id"
            class="rounded-xl border p-3 space-y-2"
            :style="cardBoxStyle"
          >
            <h3 class="text-xs font-semibold uppercase tracking-wide" :style="mutedStyle">
              {{ group.title }}
            </h3>
            <div class="grid grid-cols-2 gap-2">
              <BaseButton
                v-for="action in group.actions"
                :key="action.id"
                :color="action.color"
                size="sm"
                @click="play(action.id)"
              >
                {{ action.label }}
              </BaseButton>
            </div>
          </div>
        </div>

        <!-- Prawa kolumna: łączenie animacji + katalog -->
        <div class="space-y-5">
          <!-- Sekcja łączenia animacji (sekwencje + nakładki + kreator) -->
          <div class="rounded-xl border p-4 space-y-4" :style="cardBoxStyle">
            <div>
              <h3 class="text-base font-semibold" :style="headingStyle">
                Łączenie animacji — sekwencje i nakładki warstwowe
              </h3>
              <p class="mt-1 text-xs" :style="mutedStyle">
                Każda animacja ma płynne wejście i wyjście (crossfade) oraz deterministyczne
                odkładanie rekwizytów, dzięki czemu klipy można łączyć w wieloetapowe scenki lub
                nakładać gesty ręki na chód i taniec.
              </p>
            </div>

            <div>
              <h4 class="text-xs font-semibold uppercase tracking-wide" :style="mutedStyle">
                Gotowe scenki wieloetapowe (kolejka)
              </h4>
              <div class="mt-2 grid gap-2 sm:grid-cols-2">
                <button
                  v-for="seq in DWARF_PRESET_SEQUENCES"
                  :key="seq.id"
                  type="button"
                  :data-testid="`preset-seq-${seq.id}`"
                  class="rounded-xl border p-3 text-left transition-colors hover:opacity-95"
                  :style="togglePillStyle(false)"
                  @click="runPresetSequence(seq)"
                >
                  <div class="text-xs font-semibold" :style="headingStyle">
                    ▶ {{ seq.label }}
                  </div>
                  <div class="mt-1 text-[11px]" :style="mutedStyle">
                    {{ seq.description }}
                  </div>
                </button>
              </div>
            </div>

            <div>
              <h4 class="text-xs font-semibold uppercase tracking-wide" :style="mutedStyle">
                Jednoczesne nakładki warstwowe (dół + góra ciała)
              </h4>
              <div class="mt-2 flex flex-wrap gap-2">
                <BaseButton
                  v-for="ov in DWARF_OVERLAY_PRESETS"
                  :key="ov.id"
                  color="gray"
                  size="sm"
                  @click="runOverlayPreset(ov)"
                >
                  {{ ov.label }}
                </BaseButton>
              </div>
            </div>

            <!-- Kreator własnej sekwencji -->
            <div class="border-t pt-3 space-y-2.5" :style="{ borderColor: 'var(--border-bento)' }">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <h4 class="text-xs font-semibold uppercase tracking-wide" :style="mutedStyle">
                  Kreator własnej sekwencji ({{ customSequence.length }} kroków)
                </h4>
                <label class="flex items-center gap-1.5 text-xs cursor-pointer" :style="mutedStyle">
                  <input v-model="loopCustomSequence" type="checkbox" class="rounded" />
                  <span>Zapętl sekwencję</span>
                </label>
              </div>

              <div
                v-if="customSequence.length"
                class="flex flex-wrap items-center gap-1.5"
                data-testid="custom-sequence-steps"
              >
                <span
                  v-for="(stepId, idx) in customSequence"
                  :key="`${stepId}-${idx}`"
                  class="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold"
                  :style="accentPillStyle"
                >
                  <span>{{ idx + 1 }}. {{ clipShortLabel(stepId) }}</span>
                  <button
                    type="button"
                    class="ml-0.5 opacity-75 hover:opacity-100"
                    :aria-label="`Usuń krok ${clipShortLabel(stepId)}`"
                    @click="removeFromCustomSequence(idx)"
                  >
                    ×
                  </button>
                </span>
              </div>
              <p v-else class="text-xs italic" :style="mutedStyle">
                Dodaj kroki przyciskiem „+ Do sekwencji” przy dowolnej animacji poniżej.
              </p>

              <div class="flex flex-wrap gap-2">
                <BaseButton
                  color="blue"
                  size="sm"
                  data-testid="play-custom-sequence"
                  :disabled="!customSequence.length"
                  @click="runCustomSequence"
                >
                  Odtwórz sekwencję
                </BaseButton>
                <BaseButton
                  color="gray"
                  size="sm"
                  :disabled="!customSequence.length"
                  @click="clearCustomSequence"
                >
                  Wyczyść kroki
                </BaseButton>
              </div>
            </div>
          </div>

          <!-- Filtry katalogu animacji -->
          <div class="flex flex-wrap gap-2">
            <button
              v-for="tab in filterTabs"
              :key="tab.id"
              type="button"
              class="rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors"
              :style="togglePillStyle(categoryFilter === tab.id)"
              @click="categoryFilter = tab.id"
            >
              {{ tab.label }}
            </button>
          </div>

          <!-- Lista kart animacji -->
          <div class="space-y-3">
            <article
              v-for="animation in filteredAnimations"
              :key="animation.id"
              class="rounded-xl border p-3.5"
              :style="cardBoxStyle"
            >
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex flex-wrap items-center gap-2">
                  <h3 class="text-sm font-semibold" :style="headingStyle">
                    {{ animation.name }}
                  </h3>
                  <span
                    v-if="animation.duration"
                    class="text-[11px] font-mono"
                    :style="mutedStyle"
                  >
                    {{ animation.duration.toFixed(1) }}s
                  </span>
                </div>
                <div class="flex items-center gap-1.5">
                  <span
                    v-if="animation.overlayReady"
                    class="rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
                    :style="accentPillStyle"
                  >
                    nakładka
                  </span>
                  <span
                    class="rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
                    :style="accentPillStyle"
                  >
                    {{ animation.status }}
                  </span>
                </div>
              </div>

              <p class="mt-1.5 text-sm" :style="mutedStyle">
                {{ animation.description }}
              </p>

              <div class="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                <p class="text-xs" :style="mutedStyle">
                  <strong>Wyzwalacz:</strong> {{ animation.trigger }}
                </p>
                <div v-if="animation.playable" class="flex items-center gap-1.5">
                  <button
                    type="button"
                    class="rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors"
                    :style="togglePillStyle(liveState.clip === animation.id)"
                    @click="play(animation.id)"
                  >
                    ▶ Odtwórz
                  </button>
                  <button
                    v-if="animation.queueable"
                    type="button"
                    class="rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors"
                    :style="togglePillStyle(false)"
                    @click="addToCustomSequence(animation.id)"
                  >
                    + Do sekwencji
                  </button>
                </div>
              </div>
            </article>
          </div>
        </div>
      </div>
    </section>

    <section class="surface p-5 sm:p-6">
      <h3 class="text-base font-semibold" :style="headingStyle">
        Architektura modelu i wskazówki do testów
      </h3>
      <p class="mt-2 text-sm" :style="mutedStyle">
        Włącz tempo <strong>0.5× (slow-mo)</strong> powyżej, aby dokładnie obejrzeć przejęcia
        rekwizytów (np. zdjęcie cylindra z głowy do prawej dłoni, zdjęcie monokla na łańcuszku,
        wyjęcie zegarka kieszonkowego, otwieranie kodeksu czy podniesienie teczki z podłogi).
      </p>
      <ul class="mt-3 list-disc space-y-1 pl-5 text-sm" :style="mutedStyle">
        <li>
          <strong>Zero klonów i skoków:</strong> cylinder, monokl, teczka, zegarek, kodeks i młotek
          są pojedynczymi obiektami przepinanymi między socketami w klatkach styku IK.
        </li>
        <li>
          <strong>Dynamika wtórna:</strong> poły fraka, krawat ze spinką, warkocz brody oraz złote
          łańcuszki monokla i zegarka reagują fizycznie na każdy ruch tułowia i głowy.
        </li>
        <li>
          <strong>Kompozycja:</strong> dowolne klipy można łączyć kolejno (`playSequence`) albo
          warstwowo (`playOverlay`, np. chód z jednoczesnym machaniem lub sprzeciwem).
        </li>
      </ul>
    </section>
  </div>
</template>
