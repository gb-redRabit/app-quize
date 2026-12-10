<template>
  <!-- Mobile: mini towarzysz nad dolną nawigacją -->
  <div
    v-if="isMobile && mobileVisible"
    class="pointer-events-none fixed bottom-24 right-3 z-40 lg:hidden"
  >
    <button
      type="button"
      data-testid="mascot-mini-button"
      class="pointer-events-auto block h-[150px] w-[150px]"
      aria-label="Otwórz menu krasnoludka"
      :aria-expanded="mobileMenuOpen"
      @click="openMobileMenu"
    >
      <DwarfLawyerMascot
        :key="`mini-${outfit}-${appearance.quality}-${seasonalHat}-${bowTie}`"
        ref="mascotRef"
        :height="150"
        :variant="outfit"
        :greet-on-mount="false"
        :quality="appearance.quality === 'static' ? 'static' : 'eco'"
        :mute-bubbles="bubblesMuted"
        :seasonal-hat="seasonalHat"
        :bow-tie="bowTie"
        :sound-enabled="settings.sound"
        bubble-side="top"
      />
    </button>
  </div>

  <!-- Mobile: arkusz interakcji -->
  <div
    v-if="isMobile && mobileMenuOpen"
    class="fixed inset-0 z-50 lg:hidden"
    data-testid="mascot-mobile-menu"
  >
    <div class="absolute inset-0 bg-black/40" @click="closeMobileMenu"></div>
    <div
      ref="mobileSheetRef"
      class="absolute inset-x-0 bottom-0 max-h-[82vh] overflow-y-auto rounded-t-3xl border-t p-4 shadow-2xl"
      style="background-color: var(--bg-bento); border-color: var(--border-bento); color: var(--text-primary)"
      role="dialog"
      aria-modal="true"
      aria-label="Interakcje z krasnoludkiem"
      @keydown="onMenuKeydown"
    >
      <div class="mx-auto mb-3 h-1 w-10 rounded-full" style="background-color: var(--border-bento)"></div>
      <div class="flex items-center justify-between gap-3">
        <div>
          <p class="text-sm font-bold">{{ mascotName }}</p>
          <p class="text-[11px]" style="color: var(--text-muted)">{{ outfitLabel }}</p>
        </div>
        <button
          type="button"
          class="grid h-9 w-9 place-items-center rounded-full border text-sm"
          style="border-color: var(--border-bento)"
          aria-label="Zamknij menu krasnoludka"
          @click="closeMobileMenu"
        >
          ✕
        </button>
      </div>

      <div class="mt-3 grid grid-cols-3 gap-1.5">
        <button
          v-for="action in actions"
          :key="`mobile-${action.id}`"
          type="button"
          class="rounded-xl border px-2 py-2 text-[11px] font-semibold"
          style="border-color: var(--border-bento); color: var(--text-primary)"
          @click="runMobileAction(action)"
        >
          {{ action.label }}
        </button>
      </div>

      <div class="mt-4">
        <p class="text-[10px] font-bold uppercase tracking-wider" style="color: var(--text-muted)">
          Przebierz
        </p>
        <div class="mt-1.5 grid grid-cols-2 gap-1.5">
          <button
            v-for="option in outfits.filter((item) => item.unlocked)"
            :key="`mobile-outfit-${option.key}`"
            type="button"
            class="rounded-xl border px-2 py-2 text-left text-[11px] font-semibold"
            :style="
              option.key === outfit
                ? 'border-color: var(--accent); background-color: var(--accent-soft); color: var(--accent-text)'
                : 'border-color: var(--border-bento); color: var(--text-primary)'
            "
            @click="selectMobileOutfit(option.key)"
          >
            {{ option.label }}
          </button>
        </div>
      </div>

      <div class="mt-4 grid grid-cols-2 gap-1.5">
        <button
          type="button"
          role="menuitemcheckbox"
          :aria-checked="quietOn"
          class="rounded-xl border px-2 py-2 text-[11px] font-semibold"
          style="border-color: var(--border-bento); color: var(--text-primary)"
          @click="toggleQuiet"
        >
          {{ quietOn ? 'Włącz odzywanie się' : 'Tryb ciszy' }}
        </button>
        <button
          type="button"
          data-testid="mascot-mobile-settings"
          class="rounded-xl border px-2 py-2 text-[11px] font-semibold"
          style="border-color: var(--border-bento); color: var(--text-primary)"
          @click="goToMascotSettings"
        >
          Ustawienia krasnoludka
        </button>
        <button
          type="button"
          class="rounded-xl border px-2 py-2 text-[11px] font-semibold"
          style="border-color: var(--border-bento); color: var(--text-primary)"
          @click="mobileMenuOpen = false; openTour(0)"
        >
          Samouczek
        </button>
      </div>

      <button
        type="button"
        class="mt-2 w-full rounded-xl px-2 py-2 text-[11px] font-bold text-red-600 dark:text-red-300"
        @click="hideMobile"
      >
        Schowaj krasnoludka
      </button>
    </div>
  </div>

  <!-- Samouczek: karta przewodnika -->
  <div
    v-if="tourOpen"
    data-testid="mascot-tour"
    class="fixed bottom-24 left-3 right-3 z-50 rounded-2xl border p-4 shadow-2xl sm:left-4 sm:right-auto sm:w-80"
    style="background-color: var(--bg-bento); border-color: var(--border-bento); color: var(--text-primary)"
    role="dialog"
    aria-modal="false"
    aria-labelledby="mascot-tour-title"
  >
    <div class="flex items-center justify-between gap-3">
      <p class="text-[10px] font-bold uppercase tracking-wider" style="color: var(--text-muted)">
        Krok {{ tourStep + 1 }} z {{ TOUR_STEPS.length }}
      </p>
      <button
        type="button"
        class="text-[11px] font-semibold underline-offset-2 hover:underline"
        style="color: var(--text-muted)"
        data-testid="mascot-tour-skip"
        @click="finishTour"
      >
        Pomiń
      </button>
    </div>
    <h3 id="mascot-tour-title" class="mt-1 text-sm font-bold">
      {{ TOUR_STEPS[tourStep].title }}
    </h3>
    <p class="mt-1 text-[12px] leading-relaxed" style="color: var(--text-muted)">
      {{ TOUR_STEPS[tourStep].text }}
    </p>
    <button
      v-if="TOUR_STEPS[tourStep].action"
      type="button"
      data-testid="mascot-tour-action"
      class="mt-2 rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-white"
      style="background-color: var(--accent)"
      @click="runTourAction"
    >
      {{ TOUR_STEPS[tourStep].action.label }}
    </button>
    <div class="mt-3 flex items-center justify-between gap-2">
      <button
        type="button"
        class="rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold"
        style="border-color: var(--border-bento)"
        :disabled="tourStep === 0"
        :class="tourStep === 0 ? 'opacity-50' : ''"
        @click="prevTourStep"
      >
        Wstecz
      </button>
      <button
        type="button"
        data-testid="mascot-tour-next"
        class="rounded-lg px-3 py-1.5 text-[11px] font-bold text-white"
        style="background-color: var(--accent)"
        @click="nextTourStep"
      >
        {{ tourStep >= TOUR_STEPS.length - 1 ? 'Zakończ' : 'Dalej' }}
      </button>
    </div>
  </div>

  <div
    v-if="!isMobile"
    data-testid="mascot-companion"
    :data-stage-state="stageState"
    :data-position="appearance.position"
    :data-size="appearance.size"
    :data-quality="appearance.quality"
    :class="rootClass"
  >
    <transition
      leave-active-class="transition duration-200 ease-linear"
      leave-from-class="translate-x-0 opacity-100"
      :leave-to-class="edgeOffClass"
    >
      <div v-if="expanded" ref="stageRef" class="pointer-events-none relative" :style="{ width: `${mascotWidth}px` }">
        <transition
          enter-active-class="transition duration-150 ease-out"
          enter-from-class="translate-y-2 scale-95 opacity-0"
          enter-to-class="translate-y-0 scale-100 opacity-100"
          leave-active-class="transition duration-100 ease-in"
          leave-from-class="translate-y-0 scale-100 opacity-100"
          leave-to-class="translate-y-2 scale-95 opacity-0"
        >
          <div
            v-if="menuOpen && stageState === 'visible'"
            ref="menuRef"
            data-testid="mascot-menu"
            class="pointer-events-auto absolute bottom-full z-40 mb-2 w-60 overflow-y-auto rounded-2xl border p-2 shadow-xl"
            :class="appearance.position === 'left' ? 'left-0' : 'right-0'"
            :style="{ maxHeight: menuMaxHeight }"
            style="
              background-color: var(--bg-bento);
              border-color: var(--border-bento);
              color: var(--text-primary);
            "
            role="menu"
            aria-label="Interakcje z krasnoludkiem"
            @click.stop
            @keydown="onMenuKeydown"
          >
            <p class="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-wider" style="color: var(--text-muted)">
              {{ mascotName }} — co robimy?
            </p>
            <div class="grid grid-cols-2 gap-1">
              <button
                v-for="action in actions"
                :key="action.id"
                type="button"
                role="menuitem"
                class="rounded-lg px-2 py-2 text-left text-[11px] font-semibold transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                style="color: var(--text-primary)"
                @click="runAction(action)"
              >
                {{ action.label }}
              </button>
            </div>
            <button
              type="button"
              role="menuitem"
              data-testid="mascot-outfit-toggle"
              class="mt-1 flex w-full items-center justify-between rounded-lg px-2 py-2 text-[11px] font-semibold transition-colors hover:bg-black/5 dark:hover:bg-white/10"
              style="color: var(--text-primary)"
              aria-haspopup="true"
              :aria-expanded="wardrobeOpen"
              @click="wardrobeOpen = !wardrobeOpen"
            >
              <span>Przebierz</span>
              <span class="text-[9px] font-bold uppercase tracking-wider" style="color: var(--text-muted)">
                {{ outfitLabel }}
              </span>
            </button>
            <div v-if="wardrobeOpen" class="mt-1 grid gap-1" data-testid="mascot-outfits">
              <button
                v-for="option in outfits"
                :key="option.key"
                type="button"
                role="menuitem"
                :data-testid="`mascot-outfit-${option.key}`"
                class="flex items-center justify-between rounded-lg px-2 py-2 text-left text-[11px] font-semibold transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                :class="!option.unlocked ? 'opacity-65' : ''"
                style="color: var(--text-primary)"
                :aria-current="option.key === outfit ? 'true' : undefined"
                @click="selectOutfit(option.key)"
              >
                <span class="flex items-center gap-1.5 min-w-0 truncate">
                  <span
                    class="inline-block h-2.5 w-2.5 shrink-0 rounded-full border border-black/20"
                    :style="{ backgroundColor: option.swatchJacket }"
                  />
                  <span class="truncate">{{ option.label }}</span>
                </span>
                <span
                  v-if="option.key === outfit"
                  class="shrink-0 text-[9px] font-bold uppercase tracking-wider"
                  style="color: var(--text-muted)"
                >
                  na sobie
                </span>
                <span
                  v-else-if="!option.unlocked"
                  class="shrink-0 text-[9px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-300"
                >
                  zablok.
                </span>
                <span
                  v-else-if="option.tier === 'prestige'"
                  class="shrink-0 text-[9px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-300"
                >
                  ★
                </span>
              </button>
            </div>
            <button
              type="button"
              role="menuitem"
              data-testid="mascot-next-step"
              class="mt-1 flex w-full items-center justify-between rounded-lg px-2 py-2 text-[11px] font-semibold transition-colors hover:bg-black/5 dark:hover:bg-white/10"
              style="color: var(--text-primary)"
              @click="runNextStep"
            >
              <span>Co dalej?</span>
              <span class="text-[9px] font-bold uppercase tracking-wider" style="color: var(--text-muted)">
                podpowiedź
              </span>
            </button>
            <button
              type="button"
              role="menuitem"
              data-testid="mascot-tour-start"
              class="flex w-full items-center justify-between rounded-lg px-2 py-2 text-[11px] font-semibold transition-colors hover:bg-black/5 dark:hover:bg-white/10"
              style="color: var(--text-primary)"
              @click="openTour(0); closeMenu()"
            >
              <span>Samouczek</span>
              <span class="text-[9px] font-bold uppercase tracking-wider" style="color: var(--text-muted)">
                przewodnik
              </span>
            </button>
            <button
              type="button"
              role="menuitemcheckbox"
              data-testid="mascot-quiet"
              class="flex w-full items-center justify-between rounded-lg px-2 py-2 text-[11px] font-semibold transition-colors hover:bg-black/5 dark:hover:bg-white/10"
              style="color: var(--text-primary)"
              :aria-checked="quietOn"
              @click="toggleQuiet"
            >
              <span>{{ quietOn ? 'Włącz odzywanie się' : 'Tryb ciszy' }}</span>
              <span
                v-if="quietOn"
                class="text-[9px] font-bold uppercase tracking-wider"
                style="color: var(--text-muted)"
              >
                cisza
              </span>
            </button>
            <button
              type="button"
              role="menuitem"
              class="mt-1 flex w-full items-center justify-center rounded-lg px-2 py-2 text-[11px] font-bold text-red-600 transition-colors hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-900/20"
              @click="hide"
            >
              Schowaj krasnoludka
            </button>
          </div>
        </transition>

        <!-- Slider sceny: wyjeżdża za prawą krawędź na czas quizu/egzaminu i wraca z wynikiem. -->
        <div
          v-if="stageState !== 'away'"
          ref="sliderRef"
          class="relative w-full transition-transform ease-linear will-change-transform"
          :style="{
            transform: `translateX(${offsetPct}%)`,
            transitionDuration: `${moveMs}ms`,
          }"
        >
          <DwarfLawyerMascot
            :key="`${outfit}-${appearance.quality}-${seasonalHat}-${bowTie}`"
            ref="mascotRef"
            :height="mascotHeight"
            :variant="outfit"
            :greet-on-mount="!greeted && settings.reactions.greeting && !quietNow()"
            :greet-message="`Czołem! Jestem ${mascotName}.`"
            :mute-bubbles="bubblesMuted"
            :quality="appearance.quality"
            :seasonal-hat="seasonalHat"
            :bow-tie="bowTie"
            :sound-enabled="settings.sound"
            :bubble-side="appearance.position === 'left' ? 'right' : 'left'"
            interactive-menu
            @ready="onMascotReady"
            @interact="toggleMenu"
            @bubble-action="onBubbleAction"
          />

          <!-- Niewidoczny obszar na sylwetce: klik w samego krasnoludka otwiera menu,
               a reszta przezroczystej sceny przepuszcza kliknięcia do strony. -->
          <button
            v-if="stageState === 'visible'"
            type="button"
            data-testid="mascot-click-target"
            class="pointer-events-auto absolute bottom-[6%] left-1/2 h-[62%] w-[46%] -translate-x-1/2 cursor-pointer rounded-[45%] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4"
            style="outline-color: var(--accent)"
            aria-label="Otwórz menu krasnoludka"
            :aria-expanded="menuOpen"
            @pointerenter="onMascotHover"
            @click.stop="onMascotTargetClick"
          />
        </div>
      </div>
    </transition>

    <button
      v-if="!expanded && !isFocusRoute"
      type="button"
      data-testid="mascot-toggle"
      class="pointer-events-auto flex h-11 items-center gap-2 rounded-full border px-4 text-xs font-semibold shadow-lg transition-colors"
      style="
        background-color: var(--bg-bento);
        border-color: var(--border-bento);
        color: var(--text-primary);
      "
      aria-expanded="false"
      aria-label="Krasnoludek — pokaż maskotkę"
      @click="showFromUi"
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        class="h-4 w-4"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        aria-hidden="true"
      >
        <path stroke-linecap="round" stroke-linejoin="round" d="M5 10h14M7 10V7a5 5 0 0110 0v3M4 10h16l-1.2 10H5.2L4 10z" />
      </svg>
      <span>Krasnoludek</span>
    </button>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useStore } from 'vuex';
import { queueSize } from '@/utils/offlineQueue';
import { readSavedQuizProgress } from '@/utils/quizProgress';
import { dayKey, getDailyProgress, getWeakestCategory } from '@/utils/mascotProgress';
import apiClient from '@/api';
import { useMascotSettings } from '@/composables/useMascotSettings';
import {
  evaluateOutfitUnlocks,
  normalizeMascotOutfit,
  saveMascotOutfit,
} from './mascotOutfits';
import { STAGE_WALK_DURATION } from './dwarfTiming';
import DwarfLawyerMascot from './DwarfLawyerMascot.vue';

const STORAGE_KEY = 'mascot-companion-open';
const TOUR_KEY = 'mascot-tour-done';
const DAILY_KEY = 'mascot-daily-paragraph';
// Ruch sceniczny trwa dokładnie tyle, ile pełne cykle klipu chodu (2 × 0.96 s).
const STAGE_WALK_MS = Math.round(STAGE_WALK_DURATION * 1000);
const WALK_CYCLES_MS = STAGE_WALK_MS * 2;
const ENTER_MS = WALK_CYCLES_MS;
const OFFSTAGE_PCT = 90;
const PEEK_VISIBLE_PCT = 38;
const PEEK_IN_MS = 480;
const PEEK_OUT_MS = 560;
const PEEK_HOLD_MS = 2750;
const FOCUS_ROUTES = ['QuizView', 'ExamView'];

const OBJECTION_LINES = [
  'SPRZECIW, Wysoki Sądzie! To pytanie jest podchwytliwe!',
  'SPRZECIW! Zerknij jeszcze raz w przesłanki tego przepisu!',
  'SPRZECIW! Tu krył się mały kruczek prawny!',
];

const route = useRoute();
const router = useRouter();
const store = useStore();
const { settings, save: saveMascotSettings } = useMascotSettings();
/** Postęp quizu tylko bieżącego konta (wspólne urządzenie). */
const readSavedProgress = () =>
  readSavedQuizProgress(Date.now(), store.state.user.user?._id);
const isFocusRoute = computed(() => FOCUS_ROUTES.includes(route.name));
const appearance = computed(() => settings.value.appearance);
const mascotName = computed(() => settings.value.name || 'Mecenas');
const seasonalHat = computed(
  () => settings.value.seasonal && new Date().getMonth() === 11
);
const bowTie = computed(() => settings.value.accessories?.bowTie === true);
const mascotSize = computed(() => {
  const size = appearance.value.size;
  if (size === 'sm') return { width: 260, height: 240 };
  if (size === 'lg') return { width: 380, height: 360 };
  return { width: 320, height: 300 };
});
const mascotWidth = computed(() => mascotSize.value.width);
const mascotHeight = computed(() => mascotSize.value.height);
const menuMaxHeight = computed(
  () => `calc(100vh - ${64 + mascotHeight.value + 28}px)`
);
const edgeOffClass = computed(
  () =>
    `opacity-0 ${
      appearance.value.position === 'left' ? '-translate-x-[90%]' : 'translate-x-[90%]'
    }`
);
const rootClass = computed(() => [
  'pointer-events-none fixed bottom-16 z-30 hidden flex-col gap-2 lg:flex',
  appearance.value.position === 'left' ? 'left-4 items-start' : 'right-4 items-end',
]);
const directionSign = computed(() => (appearance.value.position === 'left' ? -1 : 1));
const offstagePct = computed(() => directionSign.value * OFFSTAGE_PCT);
const peekPct = computed(() => directionSign.value * PEEK_VISIBLE_PCT);
const expanded = ref(readExpanded() && settings.value.visible !== false);
const menuOpen = ref(false);
const wardrobeOpen = ref(false);
const mobileMenuOpen = ref(false);
const isMobile = ref(
  typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(max-width: 1023px)').matches
    : false
);
const mascotRef = ref(null);
const stageRef = ref(null);
const sliderRef = ref(null);
const menuRef = ref(null);
const mobileSheetRef = ref(null);
let mobileMediaQuery = null;
/** visible → leaving → away → peeking → entering → visible */
const stageState = ref(isFocusRoute.value || !expanded.value ? 'away' : 'entering');
// Wejście zawsze startuje zza krawędzi; ruch rusza dopiero, gdy model i animator są gotowe.
const offsetPct = ref(offstagePct.value);
const moveMs = ref(0);
const mascotReady = ref(false);
let stageMoveId = 0;
let pendingReaction = null;
const quietOn = computed(() => settings.value.verbosity === 'silent');
const bubblesMuted = computed(() =>
  ['gestures', 'silent'].includes(settings.value.verbosity)
);
const mobileVisible = computed(
  () =>
    isMobile.value &&
    expanded.value &&
    settings.value.mobile &&
    !isFocusRoute.value
);
const greeted = ref(false);
const currentUser = computed(() => store.getters['user/getUser'] || {});
const outfits = computed(() => {
  const counts = store.getters['questions/getCategoryCounts'] || {};
  const totalQuestions = Object.values(counts).reduce((sum, n) => sum + (Number(n) || 0), 0);
  return evaluateOutfitUnlocks({
    hquestion: store.getters['user/getHquestion'] || [],
    history: store.getters['user/getUserHistory'] || [],
    totalQuestions,
    isAdmin: currentUser.value?.rola === 'admin',
  });
});
const outfit = ref(normalizeMascotOutfit(currentUser.value?.mascotOutfit));
const outfitLabel = computed(
  () => outfits.value.find((item) => item.key === outfit.value)?.label || ''
);
const dailyGoal = computed(() => {
  const value = Number(currentUser.value?.settings?.dailyGoal);
  return Number.isFinite(value) && value >= 5 ? Math.min(200, value) : 20;
});
const dailyProgress = computed(() =>
  getDailyProgress(store.getters['user/getUserHistory'] || [], new Date())
);
const tourOpen = ref(false);
const tourStep = ref(0);
const TOUR_STEPS = [
  {
    title: 'Cześć!',
    text: 'Jestem Twoim przewodnikiem po aplikacji. W kilku krokach pokażę, jak zacząć. Możesz pominąć w każdej chwili.',
  },
  {
    title: 'Pulpit i kategorie',
    text: 'Na pulpicie wybierasz kategorię — tam czekają pytania, quizy i egzaminy.',
    action: { label: 'Pokaż kategorie', run: () => scrollToCategories() },
  },
  {
    title: 'Quiz i egzamin',
    text: 'Kliknij Quiz, aby przećwiczyć pytania, albo Egzamin, aby sprawdzić się na czas.',
  },
  {
    title: 'Historia i statystyki',
    text: 'W Historii zobaczysz wyniki, a w Profilu statystyki i ustawienia krasnoludka.',
    action: { label: 'Otwórz profil', run: () => router.push('/user') },
  },
  {
    title: 'Gotowe!',
    text: 'To wszystko — powodzenia w nauce! W każdej chwili możesz wrócić do samouczka z menu krasnoludka.',
  },
];
let routeTimer = 0;
let moveTimer = 0;
let readyFallbackTimer = 0;
let hintTimer = 0;
let idleNapTimer = 0;
let sleepRenderTimer = 0;
let peekInTimer = 0;
let peekBackTimer = 0;
let examBriefTimer = 0;
let dailyParagraphTimer = 0;
let tourTimer = 0;
let lastHintAt = 0;
let lastDailyParagraphAt = 0;
let pendingSummaryIds = [];
let lastRouteAnimAt = 0;
let lastQuestionMarkAt = 0;
let lastActivityTrackAt = 0;
let lastWrongPeekAt = 0;
let objectionLineIdx = 0;
let correctStreak = 0;
let isSleeping = false;
let knownUnlockedKeys = new Set();
let queuedSnapshot = queueSize();
let questionsChangedTimer = 0;

const actions = [
  { id: 'wave', label: 'Pomachaj', run: (m) => m.wave() },
  { id: 'celebrate', label: 'Celebracja', run: (m) => m.celebrate() },
  { id: 'dance', label: 'Zatańcz', run: (m) => m.dance(randomDance()) },
  { id: 'focus', label: 'Skupienie', run: (m) => m.focus() },
  { id: 'monocle', label: 'Monokl', run: (m) => m.monocleInspect() },
  { id: 'hat', label: 'Cylinder', run: (m) => m.hatWave() },
  { id: 'toss', label: 'Podrzuć teczkę', run: (m) => m.tossBriefcase() },
  { id: 'objection', label: 'Sprzeciw!', run: (m) => m.objection() },
  { id: 'read', label: 'Czytaj kodeks', run: (m) => m.readCode() },
  { id: 'watch', label: 'Zegarek', run: (m) => m.pocketWatch() },
  { id: 'verdict', label: 'Wyrok!', run: (m) => m.gavelVerdict() },
  { id: 'eureka', label: 'Olśnienie', run: (m) => m.eureka() },
];

function randomDance() {
  return ['conga', 'mahna', 'moonwalk'][Math.floor(Math.random() * 3)];
}

function normalizeOutfit(value) {
  return normalizeMascotOutfit(value);
}

function readExpanded() {
  try {
    return localStorage.getItem(STORAGE_KEY) !== '0';
  } catch {
    return true;
  }
}

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, expanded.value ? '1' : '0');
  } catch {
    // localStorage może być zablokowany — stan zostaje w pamięci.
  }
}

function quietNow() {
  return settings.value.verbosity === 'silent';
}

function toggleQuiet() {
  menuOpen.value = false;
  const next = quietNow() ? 'normal' : 'silent';
  saveMascotSettings({ verbosity: next });
  if (next === 'silent') {
    mascotRef.value?.hideBubble?.();
    window.clearTimeout(hintTimer);
  } else {
    scheduleHint(2000);
  }
}

function plural(count, one, few, many) {
  if (count === 1) return one;
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

function getWrongIds() {
  const answers = store.getters['user/getHquestion'] || [];
  const ids = new Set();
  for (const item of answers) {
    if (item && item.correct === false && item.id != null) ids.add(String(item.id));
  }
  return [...ids];
}

/** Szybka powtórka wybranych pytań bez dodatkowego zapytania o całą pulę. */
function startQuizByIds(rawIds) {
  const ids = [...new Set((rawIds || []).map(String).filter(Boolean))].slice(0, 20);
  if (!ids.length) return;
  mascotRef.value?.hideBubble?.();
  router.push({
    name: 'QuizView',
    query: {
      length: ids.length,
      categories: 'all',
      onlyNotDone: 'true',
      ids: ids.join(','),
      r: Math.random().toString(36).slice(2, 8),
    },
  });
}

function startWrongQuiz() {
  startQuizByIds(getWrongIds());
}

function startCategoryQuiz(category) {
  if (!category) return;
  router.push({
    name: 'QuizView',
    query: {
      categories: category,
      length: 20,
      onlyNotDone: 'true',
      r: Math.random().toString(36).slice(2, 8),
    },
  });
}

function onBubbleAction(id) {
  mascotRef.value?.hideBubble?.();
  if (id === 'resume-quiz') {
    const saved = readSavedProgress();
    if (saved?.url) window.location.assign(saved.url);
  } else if (id === 'repeat-wrong') {
    startWrongQuiz();
  } else if (id === 'next-step') {
    runNextStep();
  } else if (id === 'repeat-quiz-wrong') {
    startQuizByIds(pendingSummaryIds);
  } else if (id === 'sync-queue') {
    window.dispatchEvent(new Event('online'));
  } else if (id === 'open-categories') {
    router.push('/questions');
  } else if (typeof id === 'string' && id.startsWith('train-cat:')) {
    startCategoryQuiz(id.slice('train-cat:'.length));
  } else if (typeof id === 'string' && id.startsWith('wear-outfit:')) {
    selectOutfit(id.slice('wear-outfit:'.length));
  }
}

function buildContextHint() {
  if (route.path === '/') {
    const saved = readSavedProgress();
    if (saved) {
      return {
        text: `Mamy otwarte akta (${saved.label}, pyt. ${saved.index + 1}/${saved.total}) — wznawiamy?`,
        action: { id: 'resume-quiz', label: 'Wznów sesję' },
        gesture: 'pocketWatch',
      };
    }
  }
  const progress = dailyProgress.value;
  const hour = new Date().getHours();
  if (!progress.activeToday && progress.streak > 0 && hour >= 18) {
    return {
      text: `Seria ${progress.streak} ${plural(progress.streak, 'dzień', 'dni', 'dni')} — dziś jeszcze nic. Zdążymy przed północą!`,
      action: { id: 'next-step', label: 'Zacznij' },
      gesture: 'pocketWatch',
    };
  }
  const wrong = getWrongIds();
  if (wrong.length > 0) {
    return {
      text: `Mam ${wrong.length} ${plural(wrong.length, 'pytanie', 'pytania', 'pytań')} do powtórki.`,
      action: { id: 'repeat-wrong', label: 'Powtórz błędy' },
    };
  }
  const queued = queueSize();
  if (queued > 0) {
    return {
      text: `Czeka ${queued} ${plural(queued, 'zmiana', 'zmiany', 'zmian')} na wysłanie.`,
      action: { id: 'sync-queue', label: 'Spróbuj wysłać' },
    };
  }
  if (route.path === '/' && progress.answered > 0 && progress.answered < dailyGoal.value) {
    const left = dailyGoal.value - progress.answered;
    return {
      text: `Dziś ${progress.answered}/${dailyGoal.value} pytań. Do celu zostało ${left}.`,
      action: { id: 'next-step', label: 'Kontynuuj' },
    };
  }
  return null;
}

function showContextHint() {
  if (isMobile.value) return;
  if (
    !expanded.value ||
    stageState.value !== 'visible' ||
    menuOpen.value ||
    isSleeping ||
    quietNow()
  ) {
    return;
  }
  if (Date.now() - lastHintAt < 8000) return;
  if (Date.now() - lastDailyParagraphAt < 14000) return;
  if (!settings.value.reactions.hints) return;
  if (!['chatty', 'normal'].includes(settings.value.verbosity)) return;
  const hint = buildContextHint();
  if (!hint) return;
  lastHintAt = Date.now();
  if (hint.gesture) {
    mascotRef.value?.playClip?.(hint.gesture, { silent: true, force: false });
  }
  mascotRef.value?.say(hint.text, { durationMs: 9000, action: hint.action });
}

function scheduleHint(delay = 2500) {
  window.clearTimeout(hintTimer);
  hintTimer = window.setTimeout(showContextHint, delay);
}

function readDailyParagraph() {
  try {
    return JSON.parse(localStorage.getItem(DAILY_KEY) || 'null');
  } catch {
    return null;
  }
}

function markDailyParagraph(id) {
  try {
    localStorage.setItem(DAILY_KEY, JSON.stringify({ date: dayKey(new Date()), id }));
  } catch {
    // localStorage może być zablokowany.
  }
}

/** Raz dziennie: „paragraf dnia” jako fiszka — pytanie i poprawna odpowiedź w dymku. */
async function maybeShowDailyParagraph() {
  if (isMobile.value || !expanded.value || stageState.value !== 'visible' || quietNow()) return;
  if (isFocusRoute.value || menuOpen.value) return;
  const today = dayKey(new Date());
  const saved = readDailyParagraph();
  if (saved?.date === today) return;

  let id = getWrongIds()[0] || null;
  if (!id) {
    for (const entry of store.getters['user/getUserHistory'] || []) {
      const list = entry?.list;
      if (Array.isArray(list) && list.length) {
        id = list[0]?.id_questions;
        break;
      }
    }
  }

  try {
    const config = { silent: true, skipErrorPage: true };
    let question = null;
    if (id != null) {
      const res = await apiClient.get('/questions', { ...config, params: { ids: String(id) } });
      question = res.data?.questions?.[0] || res.data?.[0] || null;
    } else {
      const res = await apiClient.get('/questions', { ...config, params: { page: 1, limit: 1 } });
      question = res.data?.questions?.[0] || res.data?.[0] || null;
      if (question) id = question.ID;
    }
    if (!question || id == null) return;
    markDailyParagraph(id);
    lastDailyParagraphAt = Date.now();
    const questionText = String(question.question || '').slice(0, 140);
    const answerKeys = ['answer_a', 'answer_b', 'answer_c', 'answer_d'];
    const correctKey = answerKeys.find((key) => {
      const answer = question[key];
      return Boolean(answer && (answer.isCorret === true || answer.isCorrect === true));
    });
    const answerText = correctKey
      ? String(question[correctKey]?.answer || '').slice(0, 80)
      : '';
    const message = answerText
      ? `Paragraf dnia (#${id})\n${questionText}\nOdpowiedź: ${answerText}`
      : `Paragraf dnia (#${id})\n${questionText}`;
    mascotRef.value?.say(message, { durationMs: 15000 });
  } catch {
    // Offline lub błąd API — dzisiejszy paragraf po prostu się nie pojawi.
  }
}

function scheduleDailyParagraph(delay = 6000) {
  window.clearTimeout(dailyParagraphTimer);
  dailyParagraphTimer = window.setTimeout(maybeShowDailyParagraph, delay);
}

/** Podsumowanie quizu: najsłabsza kategoria i szybka powtórka błędnych ID. */
function buildQuizSummary(detail = {}) {
  pendingSummaryIds = Array.isArray(detail.wrongIds) ? detail.wrongIds : [];
  const weakest = getWeakestCategory(detail.byCategory || {});
  if (!weakest) return null;
  if (pendingSummaryIds.length === 0) {
    return { text: 'Wszystko poprawne — czysta karta!', action: null };
  }
  return {
    text: `Najsłabsza kategoria: ${weakest.category} (${weakest.correct}/${weakest.total}).`,
    action: { id: 'repeat-quiz-wrong', label: 'Powtórz te pytania' },
  };
}

/** Krótka odprawa przed egzaminem, potem zejście za krawędź. */
function startExamBriefing() {
  if (!expanded.value || isMobile.value || stageState.value !== 'visible') {
    parkMascot();
    return;
  }
  const minutes =
    Number(route.query.time) || Number(currentUser.value?.settings?.examLength) || 60;
  const idsCount =
    typeof route.query.ids === 'string'
      ? route.query.ids.split(',').filter(Boolean).length
      : Number(route.query.length) || 0;
  mascotRef.value?.pocketWatch?.();
  mascotRef.value?.say(
    `Masz ${minutes} min${idsCount ? ` na ${idsCount} pytań` : ''}. Powodzenia, mecenasie!`,
    { durationMs: 2600 }
  );
  window.clearTimeout(examBriefTimer);
  examBriefTimer = window.setTimeout(() => parkMascot(), 2300);
}

function scrollToCategories() {
  const heading = [...document.querySelectorAll('h2, h3')].find(
    (node) => node.textContent?.trim() === 'Kategorie'
  );
  heading?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function openTour(step = 0) {
  window.clearTimeout(tourTimer);
  tourStep.value = Math.max(0, Math.min(TOUR_STEPS.length - 1, step));
  tourOpen.value = true;
}

function nextTourStep() {
  if (tourStep.value >= TOUR_STEPS.length - 1) {
    finishTour();
    return;
  }
  tourStep.value += 1;
}

function prevTourStep() {
  tourStep.value = Math.max(0, tourStep.value - 1);
}

function finishTour() {
  tourOpen.value = false;
  try {
    localStorage.setItem(TOUR_KEY, '1');
  } catch {
    // localStorage może być zablokowany.
  }
}

function runTourAction() {
  TOUR_STEPS[tourStep.value]?.action?.run?.();
}

function scheduleTourAutoStart() {
  window.clearTimeout(tourTimer);
  try {
    if (localStorage.getItem(TOUR_KEY)) return;
  } catch {
    return;
  }
  if ((store.getters['user/getUserHistory'] || []).length > 0) return;
  tourTimer = window.setTimeout(() => {
    if (expanded.value && !isFocusRoute.value) openTour(0);
  }, 4500);
}

/** „Co dalej?” — rekomendacja na podstawie lokalnych danych użytkownika. */
function runNextStep() {
  menuOpen.value = false;
  wardrobeOpen.value = false;
  mascotRef.value?.setAttentive?.(false);
  const saved = readSavedProgress();
  if (saved?.url) {
    window.location.assign(saved.url);
    return;
  }
  if (getWrongIds().length > 0) {
    startWrongQuiz();
    return;
  }
  if (queueSize() > 0) {
    mascotRef.value?.say('Próbuję wysłać zaległe zmiany…', { durationMs: 3000 });
    window.dispatchEvent(new Event('online'));
    return;
  }
  if ((store.getters['user/getUserHistory'] || []).length === 0) {
    router.push('/questions');
    return;
  }
  router.push('/user');
}

/** Krótki wychył zza krawędzi na czas quizu/egzaminu (np. „Sprzeciw!” lub zegarek). */
function peek(reaction, customMessage) {
  if (isMobile.value) return;
  if (!expanded.value || !isFocusRoute.value) return;
  if (stageState.value !== 'away' || quietNow() || !settings.value.reactions.peeks) return;
  clearMoveTimers();
  offsetPct.value = offstagePct.value;
  moveMs.value = 0;
  stageState.value = 'peeking';
  nextTick(() => {
    // Uruchom dedykowaną pozę wychylenia od razu podczas wysuwania zza krawędzi.
    mascotRef.value?.[reaction]?.(customMessage);
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        moveMs.value = PEEK_IN_MS;
        offsetPct.value = peekPct.value;
      });
    });
  });
  peekBackTimer = window.setTimeout(() => {
    mascotRef.value?.hideBubble?.();
    moveMs.value = PEEK_OUT_MS;
    offsetPct.value = offstagePct.value;
    peekBackTimer = window.setTimeout(() => {
      if (stageState.value === 'peeking') stageState.value = 'away';
    }, PEEK_OUT_MS + 80);
  }, PEEK_HOLD_MS);
}

function invalidateStageMove() {
  stageMoveId += 1;
  window.clearTimeout(moveTimer);
  return stageMoveId;
}

function clearMoveTimers() {
  window.clearTimeout(moveTimer);
  window.clearTimeout(hintTimer);
  window.clearTimeout(peekInTimer);
  window.clearTimeout(peekBackTimer);
  window.clearTimeout(sleepRenderTimer);
  window.clearTimeout(examBriefTimer);
  window.clearTimeout(dailyParagraphTimer);
  window.clearTimeout(tourTimer);
}

function show() {
  expanded.value = true;
  menuOpen.value = false;
  persist();
  if (isFocusRoute.value) {
    stageState.value = 'away';
    offsetPct.value = offstagePct.value;
    moveMs.value = 0;
    return;
  }
  if (stageState.value === 'visible') {
    landGreeting();
    scheduleHint(4500);
    return;
  }
  if (stageState.value === 'entering') return;
  stageState.value = 'entering';
  offsetPct.value = offstagePct.value;
  moveMs.value = 0;
  nextTick(() => {
    if (mascotReady.value) beginEntrance();
    scheduleHint(4500);
  });
}

/** Pokazanie z pigułki / komendy — zapisuje też widoczność na koncie. */
function showFromUi() {
  show();
  saveMascotSettings({ visible: true });
}

function hide() {
  menuOpen.value = false;
  window.clearTimeout(hintTimer);
  parkMascot({ hideAfter: true });
}

function closeMenu() {
  if (!menuOpen.value) return;
  menuOpen.value = false;
  wardrobeOpen.value = false;
  mascotRef.value?.setAttentive?.(false);
}

function openMobileMenu() {
  if (!mobileVisible.value) return;
  mobileMenuOpen.value = true;
  mascotRef.value?.hideBubble?.();
  nextTick(() => {
    mobileSheetRef.value
      ?.querySelector('button[data-autofocus], button')
      ?.focus?.();
  });
}

function closeMobileMenu() {
  mobileMenuOpen.value = false;
}

function runMobileAction(action) {
  mobileMenuOpen.value = false;
  action.run(mascotRef.value);
}

function selectMobileOutfit(key) {
  const next = normalizeOutfit(key);
  const option = outfits.value.find((item) => item.key === next);
  mobileMenuOpen.value = false;
  if (!option?.unlocked || next === outfit.value) return;
  outfit.value = next;
  persistOutfit(next);
}

function goToMascotSettings() {
  mobileMenuOpen.value = false;
  router.push({ path: '/user', query: { tab: 'mascot' } });
}

function hideMobile() {
  mobileMenuOpen.value = false;
  expanded.value = false;
  persist();
  saveMascotSettings({ visible: false });
}

/** Strzałki / Home / End w otwartym menu (desktop i mobile). */
function onMenuKeydown(event) {
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  const items = [
    ...new Set(
      event.currentTarget.querySelectorAll(
        'button:not([disabled]), [role="menuitem"], [role="menuitemcheckbox"]'
      )
    ),
  ].filter((element) => typeof element.focus === 'function');
  if (items.length === 0) return;
  event.preventDefault();
  const current = items.indexOf(document.activeElement);
  let next = 0;
  if (event.key === 'ArrowDown') next = (current + 1) % items.length;
  else if (event.key === 'ArrowUp') next = (current - 1 + items.length) % items.length;
  else if (event.key === 'End') next = items.length - 1;
  items[next].focus();
}

function onMascotHover() {
  if (stageState.value !== 'visible' || menuOpen.value || quietNow()) return;
  mascotRef.value?.hoverGreet?.();
}

function onMascotTargetClick() {
  if (stageState.value !== 'visible') return;
  // Gdy teczka leży na podłodze, kliknięcie krasnoludka najpierw ją podnosi,
  // ale menu i tak otwieramy — inaczej użytkownik nie widzi pozostałych akcji.
  if (mascotRef.value?.isBriefcaseDropped?.()) {
    mascotRef.value.pickUpBriefcase();
  }
  toggleMenu();
}

function toggleMenu() {
  if (stageState.value !== 'visible') return;
  const next = !menuOpen.value;
  menuOpen.value = next;
  if (next) {
    window.clearTimeout(hintTimer);
    mascotRef.value?.hideBubble?.();
    mascotRef.value?.setAttentive?.(true);
    nextTick(() => {
      menuRef.value?.querySelector('[role^="menuitem"]')?.focus?.();
    });
  } else {
    wardrobeOpen.value = false;
    mascotRef.value?.setAttentive?.(false);
    scheduleHint(3000);
  }
}

function runAction(action) {
  menuOpen.value = false;
  wardrobeOpen.value = false;
  mascotRef.value?.setAttentive?.(false);
  action.run(mascotRef.value);
}

/** Zapisz wybór stroju na koncie (optymistycznie lokalnie, potem API / kolejka offline). */
async function persistOutfit(key) {
  await saveMascotOutfit(store, key);
}

/** Krasnoludek schodzi za ekran, przebiera się i wraca z gestem (np. zdejmuje cylinder). */
function selectOutfit(key, { skipPersist = false } = {}) {
  const next = normalizeOutfit(key);
  const option = outfits.value.find((item) => item.key === next);
  wardrobeOpen.value = false;
  menuOpen.value = false;

  if (option && !option.unlocked) {
    mascotRef.value?.setAttentive?.(false);
    mascotRef.value?.playClip?.('motivate', { silent: true });
    mascotRef.value?.say(
      `Strój „${option.label}” wymaga postępów: ${option.progressText}.`,
      { durationMs: 5500 }
    );
    return;
  }

  if (next === outfit.value) {
    mascotRef.value?.setAttentive?.(false);
    return;
  }

  // Zapisz wybór od razu na koncie, a samą podmianę modelu wykonaj za kulisami.
  if (!skipPersist) persistOutfit(next);

  if (stageState.value !== 'visible') {
    outfit.value = next;
    return;
  }

  parkMascot({
    onAway: () => {
      outfit.value = next;
      comeBack('hatWave');
    },
  });
}

/** Końcówka wejścia: zwrot przodem i machnięcie (albo spokojny idle w trybie ciszy). */
function landGreeting() {
  if (quietNow() || !settings.value.reactions.greeting) {
    mascotRef.value?.resetPose?.();
    return;
  }
  mascotRef.value?.playClip('wave', { silent: true });
}

/** Aktualna (wyrenderowana) pozycja slidera w % — CSS bywa w połowie przejścia. */
function renderedOffsetPct() {
  const slider = sliderRef.value;
  if (!slider) return offsetPct.value;
  try {
    if (typeof DOMMatrixReadOnly !== 'function') return offsetPct.value;
    const matrix = new DOMMatrixReadOnly(getComputedStyle(slider).transform);
    const width = slider.offsetWidth || 1;
    return (matrix.m41 / width) * 100;
  } catch {
    return offsetPct.value;
  }
}

/**
 * Jeden ruch sceniczny. Zamraża slider w aktualnej klatce (żeby czas przejścia
 * dotyczył realnego dystansu), startuje chód i animuje do `targetPct`.
 * Token unieważnia spóźnione klatki przy szybkim przełączaniu tras.
 */
function startStageMove({ direction, targetPct, onArrive }) {
  if (isMobile.value || !expanded.value) return;
  const token = invalidateStageMove();
  const slider = sliderRef.value;
  const startPct = slider ? renderedOffsetPct() : offsetPct.value;
  const distance = Math.abs(targetPct - startPct);

  if (distance < 0.5) {
    offsetPct.value = targetPct;
    moveMs.value = 0;
    onArrive?.();
    return;
  }

  const magnitude = Math.abs(offstagePct.value) || 1;
  const travelMs = Math.max(240, Math.round(ENTER_MS * (distance / magnitude)));

  offsetPct.value = startPct;
  moveMs.value = 0;
  if (slider) void slider.offsetWidth;
  window.requestAnimationFrame(() => {
    if (token !== stageMoveId) return;
    mascotRef.value?.startStageWalk?.(direction, { immediate: true });
    moveMs.value = travelMs;
    offsetPct.value = targetPct;
    moveTimer = window.setTimeout(() => {
      if (token !== stageMoveId) return;
      onArrive?.();
    }, travelMs + 40);
  });
}

/**
 * Wejście zza krawędzi. Chód i przesunięcie startują w tej samej klatce,
 * więc krasnoludek nie membła nogami w miejscu.
 */
function beginEntrance() {
  if (isMobile.value || !expanded.value) return;
  if (stageState.value !== 'entering') return;
  const reaction = pendingReaction;
  pendingReaction = null;
  startStageMove({
    direction: appearance.value.position === 'left' ? 'right' : 'left',
    targetPct: 0,
    onArrive: () => {
      if (stageState.value !== 'entering') return;
      stageState.value = 'visible';
      if (reaction) mascotRef.value?.[reaction]?.();
      else landGreeting();
      // Reakcja mogła nie podmienić marszu (np. brak metody) — dokończ go tutaj.
      mascotRef.value?.stopLocomotion?.();
    },
  });
}

/** Model 3D i animator są gotowe — dopiero teraz warto ruszyć wjazd. */
function onMascotReady() {
  mascotReady.value = true;
  window.clearTimeout(readyFallbackTimer);
  beginEntrance();
}

/** Wyjazd za krawędź z animacją chodu; opcjonalnie chowa maskotkę po wyjściu. */
function parkMascot({ hideAfter = false, onAway = null } = {}) {
  if (!expanded.value) return;
  if (stageState.value === 'away' || stageState.value === 'leaving') return;
  if (isMobile.value) {
    if (hideAfter) {
      expanded.value = false;
      persist();
      saveMascotSettings({ visible: false });
    }
    return;
  }
  clearMoveTimers();
  pendingReaction = null;
  menuOpen.value = false;
  wardrobeOpen.value = false;
  mascotRef.value?.hideBubble?.();
  stageState.value = 'leaving';
  startStageMove({
    direction: appearance.value.position === 'left' ? 'left' : 'right',
    targetPct: offstagePct.value,
    onArrive: () => {
      stageState.value = 'away';
      if (onAway) {
        onAway();
      } else if (hideAfter) {
        expanded.value = false;
        persist();
        saveMascotSettings({ visible: false });
      } else {
        // Po wyjściu nie zostawiamy pętli chodu — model wraca do spoczynku.
        mascotRef.value?.resetPose?.();
      }
    },
  });
}

/** Powrót zza krawędzi; idzie od pierwszej klatki i dokładnie po zatrzymaniu odtwarza reakcję. */
function comeBack(reaction = 'wave') {
  if (!expanded.value) return;
  if (isMobile.value) {
    stageState.value = 'visible';
    return;
  }

  const fromAway = stageState.value === 'away';
  const startPct = fromAway ? offstagePct.value : renderedOffsetPct();

  // Już jesteśmy na miejscu — nie odtwarzamy chodu w miejscu, tylko reakcję.
  if (Math.abs(startPct) < 1) {
    invalidateStageMove();
    stageState.value = 'visible';
    if (quietNow()) mascotRef.value?.resetPose?.();
    else mascotRef.value?.[reaction]?.();
    return;
  }

  clearMoveTimers();
  pendingReaction = reaction;
  stageState.value = 'entering';
  if (fromAway) {
    offsetPct.value = offstagePct.value;
    moveMs.value = 0;
  }
  if (mascotReady.value) beginEntrance();
}

function routeAction() {
  if (
    !expanded.value ||
    stageState.value !== 'visible' ||
    quietNow() ||
    !settings.value.reactions.routeActions
  ) {
    return;
  }
  // Delikatna, niema pantomima kontekstowa (bez nachalnych dymków przy każdym kliknięciu w nawigację).
  if (Date.now() - lastRouteAnimAt < 3500) return;
  const path = route.path;
  let clipId = 'wave';
  if (path === '/') clipId = 'wave';
  else if (path.startsWith('/history')) clipId = 'readCode';
  else if (path.startsWith('/category') || path.startsWith('/questions')) clipId = 'monocleInspect';
  else if (path.startsWith('/duplikaty')) clipId = 'gavelVerdict';
  else if (path.startsWith('/profile') || path.startsWith('/user')) clipId = 'courtBow';
  window.clearTimeout(routeTimer);
  routeTimer = window.setTimeout(() => {
    if (
      expanded.value &&
      !menuOpen.value &&
      stageState.value === 'visible' &&
      !mascotRef.value?.isBriefcaseDropped?.()
    ) {
      lastRouteAnimAt = Date.now();
      mascotRef.value?.playClip(clipId, { silent: true, force: false });
    }
  }, 420);
}

function onQuizStarted() {
  correctStreak = 0;
  lastWrongPeekAt = 0;
  if (!isFocusRoute.value) return;
  window.clearTimeout(hintTimer);
  parkMascot();
}

function onQuizCompleted(event) {
  correctStreak = 0;
  isSleeping = false;
  scheduleIdleNap();
  if (!isFocusRoute.value) return;
  const detail = event?.detail || {};
  const total = Number(detail.total) || 0;
  const score = Number(detail.score) || 0;
  const ratio = total > 0 ? score / total : 0;
  const summary = buildQuizSummary(detail);
  comeBack(ratio < 0.6 ? 'motivate' : 'celebrate');

  // Sprawdź, czy właśnie odblokował się nowy prestiżowy strój.
  window.setTimeout(() => {
    const newlyUnlocked = outfits.value.find(
      (item) => item.unlocked && !knownUnlockedKeys.has(item.key)
    );
    if (newlyUnlocked) {
      knownUnlockedKeys = new Set(
        outfits.value.filter((item) => item.unlocked).map((item) => item.key)
      );
      if (expanded.value && stageState.value === 'visible' && !quietNow()) {
        mascotRef.value?.say(`Nowy strój odblokowany: ${newlyUnlocked.label}!`, {
          durationMs: 8500,
          action: { id: `wear-outfit:${newlyUnlocked.key}`, label: 'Przymierz teraz' },
        });
      }
      return;
    }

    const progress = getDailyProgress(store.getters['user/getUserHistory'] || [], new Date());
    const today = dayKey(new Date());
    let milestone = null;
    if (progress.answered >= dailyGoal.value && [3, 7, 30].includes(progress.streak)) {
      const key = `mascot-streak-${progress.streak}`;
      let shown = null;
      try {
        shown = JSON.parse(localStorage.getItem(key) || 'null');
      } catch {
        shown = null;
      }
      if (shown?.date !== today) {
        try {
          localStorage.setItem(key, JSON.stringify({ date: today }));
        } catch {
          // localStorage może być zablokowany.
        }
        milestone = `Seria ${progress.streak} dni nauki! Tak trzymaj.`;
      }
    }

    if ((summary || milestone) && expanded.value && stageState.value === 'visible' && !quietNow()) {
      const text = [milestone, summary?.text].filter(Boolean).join(' ');
      mascotRef.value?.say(text, {
        durationMs: 9500,
        action: summary?.action || null,
      });
      scheduleHint(11000);
      return;
    }
    scheduleHint(4500);
  }, ENTER_MS + 3200);
}

function onQuizAnswer(event) {
  const isCorrect = event?.detail?.correct;
  if (isCorrect === true) {
    correctStreak += 1;
    if (correctStreak >= 4 && correctStreak % 4 === 0) {
      peek('peekStreak', `Seria ${correctStreak} trafień z rzędu! Mecenas bije brawo!`);
    }
    return;
  }
  if (isCorrect !== false) return;
  correctStreak = 0;
  const now = Date.now();
  if (now - lastWrongPeekAt < 8500) return;
  lastWrongPeekAt = now;
  const line = OBJECTION_LINES[objectionLineIdx % OBJECTION_LINES.length];
  objectionLineIdx += 1;
  peek('peekObjection', line);
}

function onExamTimeWarning() {
  peek('peekWatch');
}

function onOfflineQueueChanged(event) {
  const size = Number(event?.detail?.size);
  const next = Number.isFinite(size) ? size : queueSize();
  const previous = queuedSnapshot;
  queuedSnapshot = next;
  if (!expanded.value || stageState.value !== 'visible' || quietNow()) return;
  window.clearTimeout(hintTimer);
  if (next > 0 && previous === 0) {
    mascotRef.value?.say(`Zapisane lokalnie (${next}). Wyślę po powrocie sieci.`, {
      durationMs: 6000,
      action: { id: 'sync-queue', label: 'Spróbuj teraz' },
    });
  } else if (next === 0 && previous > 0) {
    mascotRef.value?.say('Wszystko zsynchronizowane.', { durationMs: 3000 });
  }
}

function onOfflineConflicts() {
  if (!expanded.value || stageState.value !== 'visible' || quietNow()) return;
  mascotRef.value?.objection();
}

function onUserDataRefreshed() {
  scheduleHint(2200);
}

function onQuestionsChanged() {
  if (!['/questions', '/category', '/duplikaty'].some((path) => route.path.startsWith(path))) {
    return;
  }
  if (!expanded.value || stageState.value !== 'visible' || quietNow()) return;
  if (settings.value.verbosity !== 'chatty') return;
  window.clearTimeout(questionsChangedTimer);
  questionsChangedTimer = window.setTimeout(() => {
    if (stageState.value === 'visible' && !quietNow()) {
      mascotRef.value?.say('Baza zaktualizowana.', { durationMs: 2500 });
    }
  }, 1500);
}

/** Reakcja na oznaczenie pytania („Nie wiem”, „Sprawdzone”, „Złe”) lub zapis edycji w bazie. */
function onQuestionMarked(event) {
  if (!expanded.value || stageState.value !== 'visible' || menuOpen.value || quietNow()) return;
  if (settings.value.verbosity !== 'chatty') return;
  const now = Date.now();
  if (now - lastQuestionMarkAt < 4500) return;
  lastQuestionMarkAt = now;
  const { id, kind } = event?.detail || {};
  const tag = id != null ? ` #${id}` : '';
  if (kind === 'unknown') {
    mascotRef.value?.playClip?.('eureka', { silent: true });
    mascotRef.value?.say(`Trudny paragraf${tag} dopisany do akt powtórkowych!`, {
      durationMs: 3600,
    });
  } else if (kind === 'bad') {
    mascotRef.value?.playClip?.('objection', { silent: true });
    mascotRef.value?.say(`Oznaczono podejrzany przepis${tag}!`, { durationMs: 3400 });
  } else if (kind === 'flagged') {
    mascotRef.value?.playClip?.('monocleInspect', { silent: true });
    mascotRef.value?.say(`Paragraf${tag} zweryfikowany i sprawdzony.`, { durationMs: 3200 });
  } else {
    mascotRef.value?.playClip?.('readCode', { silent: true });
    mascotRef.value?.say(`Zapisano zmiany w aktach pytania${tag}.`, { durationMs: 3000 });
  }
}

/** Komentarz i podpowiedź po otwarciu szczegółów sesji w Historii. */
function onHistoryInspected(event) {
  if (!expanded.value || stageState.value !== 'visible' || menuOpen.value || quietNow()) return;
  if (settings.value.verbosity !== 'chatty') return;
  const entry = event?.detail?.entry;
  if (!entry) return;
  const correct = Number(entry.correct) || 0;
  const wrong = Number(entry.wrong) || 0;
  const total = correct + wrong;
  if (total <= 0) return;
  const pct = Math.round((correct / total) * 100);

  const all = (store.getters['user/getUserHistory'] || []).filter(
    (h) => h && ((Number(h.correct) || 0) + (Number(h.wrong) || 0) > 0)
  );
  const avg = all.length
    ? Math.round(
        all.reduce((acc, h) => {
          const t = (Number(h.correct) || 0) + (Number(h.wrong) || 0);
          return acc + ((Number(h.correct) || 0) / t) * 100;
        }, 0) / all.length
      )
    : pct;

  if (pct >= 85 || (all.length >= 2 && pct >= avg + 8)) {
    mascotRef.value?.playClip?.('courtBow', { silent: true });
    mascotRef.value?.say(
      `Świetne akta (${pct}%${all.length >= 2 ? ` przy średniej ${avg}%` : ''}) — godne mecenasa!`,
      { durationMs: 5500 }
    );
    return;
  }

  const category = entry.category && entry.category !== 'all' ? entry.category : '';
  if (category) {
    mascotRef.value?.playClip?.('readCode', { silent: true });
    mascotRef.value?.say(`W kategorii „${category}” było ${pct}%. Dogrywka?`, {
      durationMs: 7500,
      action: { id: `train-cat:${category}`, label: 'Trenuj tę kategorię' },
    });
  } else if (getWrongIds().length > 0) {
    mascotRef.value?.playClip?.('motivate', { silent: true });
    mascotRef.value?.say(`Wynik ${pct}% — powtórzmy błędne pytania z akt!`, {
      durationMs: 7000,
      action: { id: 'repeat-wrong', label: 'Powtórz błędy' },
    });
  }
}

/** Reakcja na otwarcie / zamknięcie Palety Poleceń (Ctrl+K). */
function onCommandPaletteToggled(event) {
  if (!expanded.value || stageState.value !== 'visible' || quietNow()) return;
  if (settings.value.verbosity !== 'chatty') return;
  const open = Boolean(event?.detail?.open);
  if (open) {
    closeMenu();
    mascotRef.value?.hideBubble?.();
    mascotRef.value?.playClip?.('focus', { silent: true, force: false });
  }
}

/** Zdalne komendy (np. z Palety Poleceń Ctrl+K lub Garderoby w UserPanel). */
function onMascotCommand(event) {
  const { action, outfit: targetOutfit } = event?.detail || {};
  if (action === 'toggle-visibility') {
    if (expanded.value) hide();
    else showFromUi();
    return;
  }
  if (action === 'toggle-quiet') {
    toggleQuiet();
    return;
  }
  if (action === 'start-tour') {
    openTour(0);
    return;
  }
  if (action === 'preview') {
    if (!expanded.value) show();
    nextTick(() => {
      mascotRef.value?.hatWave?.();
    });
    return;
  }
  if (action === 'repeat-wrong') {
    startWrongQuiz();
    return;
  }
  if (action === 'next-step') {
    if (!expanded.value) show();
    runNextStep();
    return;
  }
  if (action === 'wear-outfit' && targetOutfit) {
    selectOutfit(targetOutfit, { skipPersist: true });
    return;
  }
  if (action === 'cycle-outfit') {
    const unlockedList = outfits.value.filter((item) => item.unlocked);
    if (unlockedList.length < 2) return;
    const idx = unlockedList.findIndex((item) => item.key === outfit.value);
    const nextItem = unlockedList[(idx + 1) % unlockedList.length];
    if (!expanded.value) show();
    nextTick(() => selectOutfit(nextItem.key));
  }
}

/** Mikro-drzemka po skonfigurowanym czasie bezczynności i pobudka przy pierwszym ruchu użytkownika. */
function scheduleIdleNap() {
  window.clearTimeout(idleNapTimer);
  if (
    !expanded.value ||
    isFocusRoute.value ||
    isMobile.value ||
    quietNow() ||
    !settings.value.reactions.idleSleep
  ) {
    return;
  }
  const napMs = Math.max(1, Number(settings.value.sleepAfter) || 2) * 60 * 1000;
  idleNapTimer = window.setTimeout(() => {
    if (
      document.hidden ||
      !expanded.value ||
      stageState.value !== 'visible' ||
      menuOpen.value ||
      isSleeping
    ) {
      scheduleIdleNap();
      return;
    }
    isSleeping = true;
    mascotRef.value?.hideBubble?.();
    mascotRef.value?.sleep?.();
    // Po animacji zasypiania zatrzymaj pętlę WebGL, dopóki użytkownik nie wróci.
    window.clearTimeout(sleepRenderTimer);
    sleepRenderTimer = window.setTimeout(() => {
      if (isSleeping) mascotRef.value?.pauseRendering?.();
    }, 4500);
  }, napMs);
}

function onUserActivity() {
  const now = Date.now();
  if (isSleeping) {
    isSleeping = false;
    lastActivityTrackAt = now;
    if (expanded.value && stageState.value === 'visible') {
      mascotRef.value?.resumeRendering?.();
      mascotRef.value?.wakeUp?.({ silent: quietNow() });
    }
    scheduleIdleNap();
    return;
  }
  if (now - lastActivityTrackAt < 2000) return;
  lastActivityTrackAt = now;
  scheduleIdleNap();
}

function onDocumentPointerDown(event) {
  if (!menuOpen.value) return;
  if (stageRef.value?.contains(event.target)) return;
  closeMenu();
}

function onMobileChange(event) {
  isMobile.value = event.matches;
  closeMenu();
  closeMobileMenu();
  stageState.value = isFocusRoute.value ? 'away' : 'visible';
  offsetPct.value = 0;
}

function onKeydown(event) {
  if (event.key === 'Escape') {
    if (menuOpen.value) {
      event.preventDefault();
      closeMenu();
      return;
    }
    if (mobileMenuOpen.value) {
      event.preventDefault();
      closeMobileMenu();
      return;
    }
  }

  if (event.defaultPrevented) return;
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (String(event.key).toLowerCase() !== 'm') return;
  const target = event.target;
  if (
    target &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  ) {
    return;
  }
  if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
  if (isFocusRoute.value) return;
  event.preventDefault();
  if (isMobile.value) {
    if (!mobileVisible.value) return;
    if (mobileMenuOpen.value) closeMobileMenu();
    else openMobileMenu();
    return;
  }
  if (!expanded.value) showFromUi();
  toggleMenu();
}

watch(
  () => route.name,
  () => {
    closeMenu();
    closeMobileMenu();
    window.clearTimeout(hintTimer);
    if (isFocusRoute.value) {
      correctStreak = 0;
      lastWrongPeekAt = 0;
      if (route.name === 'ExamView' && !isMobile.value && stageState.value === 'visible') {
        startExamBriefing();
      } else {
        parkMascot();
      }
      return;
    }
    if (stageState.value !== 'visible') {
      comeBack('wave');
    } else {
      routeAction();
    }
    scheduleHint(4500);
    scheduleDailyParagraph(7000);
  }
);

// Konto może się zsynchronizować po montażu (np. /users/me) — wtedy przejmij zapisany strój.
watch(
  () => currentUser.value?.mascotOutfit,
  (value) => {
    if (!value) return;
    const next = normalizeOutfit(value);
    if (next !== outfit.value && stageState.value !== 'leaving' && stageState.value !== 'entering') {
      outfit.value = next;
    }
  }
);

watch(
  () => store.state.ui?.theme,
  (value, previous) => {
    if (!previous || value === previous) return;
    if (!expanded.value || stageState.value !== 'visible' || quietNow()) return;
    if (settings.value.verbosity !== 'chatty') return;
    mascotRef.value?.say(
      value === 'dark' ? 'Ciemne światło? Do sądu.' : 'Więcej światła — lepiej widać błędy.',
      { durationMs: 2600 }
    );
  }
);

// Dziecko 3D znika przy `away` oraz przy zmianie stroju/jakości — kolejny ruch
// czeka na nowe `ready`, inaczej chód ruszyłby przed desynchronizacją z modelem.
watch(stageState, (value) => {
  if (value === 'away') mascotReady.value = false;
});

watch(
  () => `${outfit.value}|${appearance.value.quality}|${seasonalHat.value}|${bowTie.value}`,
  () => {
    mascotReady.value = false;
  }
);

// Widoczność z zakładki ustawień / innych urządzeń (SSE) działa od razu.
watch(
  () => settings.value.visible,
  (visible, previous) => {
    if (visible === previous) return;
    if (!visible && expanded.value) {
      closeMenu();
      closeMobileMenu();
      window.clearTimeout(hintTimer);
      invalidateStageMove();
      expanded.value = false;
      stageState.value = 'away';
      offsetPct.value = offstagePct.value;
      moveMs.value = 0;
      persist();
    } else if (visible && !expanded.value) {
      show();
    }
  }
);

watch(
  () => [settings.value.reactions.idleSleep, settings.value.sleepAfter],
  () => {
    if (isSleeping) return;
    scheduleIdleNap();
  }
);

// Zmiana strony ekranu, gdy krasnoludek jest schowany — ustaw go po właściwej stronie.
watch(
  () => appearance.value.position,
  () => {
    if (stageState.value === 'away') offsetPct.value = offstagePct.value;
  }
);

onMounted(() => {
  greeted.value = true;
  if (typeof window !== 'undefined' && window.matchMedia) {
    mobileMediaQuery = window.matchMedia('(max-width: 1023px)');
    isMobile.value = mobileMediaQuery.matches;
    mobileMediaQuery.addEventListener('change', onMobileChange);
  }
  knownUnlockedKeys = new Set(
    outfits.value.filter((item) => item.unlocked).map((item) => item.key)
  );
  document.addEventListener('pointerdown', onDocumentPointerDown);
  window.addEventListener('keydown', onKeydown);
  window.addEventListener('pointermove', onUserActivity, { passive: true });
  window.addEventListener('keydown', onUserActivity, { passive: true });
  window.addEventListener('scroll', onUserActivity, { passive: true });
  window.addEventListener('quiz-started', onQuizStarted);
  window.addEventListener('quiz-completed', onQuizCompleted);
  window.addEventListener('quiz-answer', onQuizAnswer);
  window.addEventListener('exam-time-warning', onExamTimeWarning);
  window.addEventListener('offline-queue-changed', onOfflineQueueChanged);
  window.addEventListener('offline-conflicts', onOfflineConflicts);
  window.addEventListener('user-data-refreshed', onUserDataRefreshed);
  window.addEventListener('questions-changed', onQuestionsChanged);
  window.addEventListener('mascot-question-marked', onQuestionMarked);
  window.addEventListener('mascot-history-inspected', onHistoryInspected);
  window.addEventListener('command-palette-toggled', onCommandPaletteToggled);
  window.addEventListener('mascot-command', onMascotCommand);
  scheduleIdleNap();
  scheduleTourAutoStart();
  if (expanded.value && stageState.value === 'entering') {
    // Bezpiecznik: gdyby zdarzenie `ready` nie dotarło, po chwili i tak wjeżdżamy.
    readyFallbackTimer = window.setTimeout(() => beginEntrance(), 3500);
    scheduleHint(5000);
    scheduleDailyParagraph(7500);
  }
});

onBeforeUnmount(() => {
  mobileMediaQuery?.removeEventListener('change', onMobileChange);
  window.clearTimeout(examBriefTimer);
  invalidateStageMove();
  window.clearTimeout(readyFallbackTimer);
  window.clearTimeout(dailyParagraphTimer);
  window.clearTimeout(tourTimer);
  document.removeEventListener('pointerdown', onDocumentPointerDown);
  window.removeEventListener('keydown', onKeydown);
  window.removeEventListener('pointermove', onUserActivity);
  window.removeEventListener('keydown', onUserActivity);
  window.removeEventListener('scroll', onUserActivity);
  window.removeEventListener('quiz-started', onQuizStarted);
  window.removeEventListener('quiz-completed', onQuizCompleted);
  window.removeEventListener('quiz-answer', onQuizAnswer);
  window.removeEventListener('exam-time-warning', onExamTimeWarning);
  window.removeEventListener('offline-queue-changed', onOfflineQueueChanged);
  window.removeEventListener('offline-conflicts', onOfflineConflicts);
  window.removeEventListener('user-data-refreshed', onUserDataRefreshed);
  window.removeEventListener('questions-changed', onQuestionsChanged);
  window.removeEventListener('mascot-question-marked', onQuestionMarked);
  window.removeEventListener('mascot-history-inspected', onHistoryInspected);
  window.removeEventListener('command-palette-toggled', onCommandPaletteToggled);
  window.removeEventListener('mascot-command', onMascotCommand);
  window.clearTimeout(routeTimer);
  window.clearTimeout(questionsChangedTimer);
  window.clearTimeout(idleNapTimer);
  clearMoveTimers();
});
</script>
