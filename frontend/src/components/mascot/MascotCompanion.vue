<template>
  <div
    data-testid="mascot-companion"
    :data-stage-state="stageState"
    class="pointer-events-none fixed bottom-16 right-4 z-30 hidden flex-col items-end gap-2 lg:flex"
  >
    <transition
      appear
      enter-active-class="transition duration-500 ease-out"
      enter-from-class="translate-x-[120%] opacity-0"
      enter-to-class="translate-x-0 opacity-100"
      leave-active-class="transition duration-200 ease-in"
      leave-from-class="translate-x-0 opacity-100"
      leave-to-class="translate-x-[120%] opacity-0"
    >
      <div v-if="expanded" ref="stageRef" class="pointer-events-none relative w-[320px]">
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
            data-testid="mascot-menu"
            class="pointer-events-auto absolute bottom-full right-0 z-40 mb-2 w-60 rounded-2xl border p-2 shadow-xl"
            style="
              background-color: var(--bg-bento);
              border-color: var(--border-bento);
              color: var(--text-primary);
            "
            role="menu"
            aria-label="Interakcje z krasnoludkiem"
            @click.stop
          >
            <p class="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-wider" style="color: var(--text-muted)">
              Co robimy?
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
                style="color: var(--text-primary)"
                :aria-current="option.key === outfit ? 'true' : undefined"
                @click="selectOutfit(option.key)"
              >
                <span>{{ option.label }}</span>
                <span
                  v-if="option.key === outfit"
                  class="text-[9px] font-bold uppercase tracking-wider"
                  style="color: var(--text-muted)"
                >
                  na sobie
                </span>
              </button>
            </div>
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
          class="relative w-full transition-transform ease-in-out will-change-transform"
          :style="{
            transform: `translateX(${offsetPct}%)`,
            transitionDuration: `${moveMs}ms`,
          }"
        >
          <DwarfLawyerMascot
            :key="outfit"
            ref="mascotRef"
            :height="300"
            :variant="outfit"
            bubble-side="left"
            interactive-menu
            @interact="toggleMenu"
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
            @click.stop="toggleMenu"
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
      @click="show"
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
import { useRoute } from 'vue-router';
import { useStore } from 'vuex';
import apiClient from '@/api';
import { setUser } from '@/utils/authStorage';
import { isNetworkError } from '@/utils/networkError';
import { queueProfileUpdate } from '@/services/offlineSync';
import { DWARF_VARIANTS } from './dwarfModel';
import DwarfLawyerMascot from './DwarfLawyerMascot.vue';

const STORAGE_KEY = 'mascot-companion-open';
const ENTER_MS = 2400;
const EXIT_STEP_MS = 900;
const EXIT_MS = 1700;
const OFFSTAGE_PCT = 90;
const FOCUS_ROUTES = ['QuizView', 'ExamView'];
const DEFAULT_OUTFIT = 'cognac';

const route = useRoute();
const store = useStore();
const isFocusRoute = computed(() => FOCUS_ROUTES.includes(route.name));
const expanded = ref(readExpanded());
const menuOpen = ref(false);
const wardrobeOpen = ref(false);
const mascotRef = ref(null);
const stageRef = ref(null);
/** visible → leaving → away → entering → visible */
const stageState = ref(isFocusRoute.value ? 'away' : 'visible');
const offsetPct = ref(isFocusRoute.value ? OFFSTAGE_PCT : 0);
const moveMs = ref(0);
const outfits = Object.keys(DWARF_VARIANTS).map((key) => ({
  key,
  label: DWARF_VARIANTS[key].label,
}));
const outfit = ref(normalizeOutfit(store.state.user?.mascotOutfit));
const outfitLabel = computed(
  () => outfits.find((item) => item.key === outfit.value)?.label || ''
);
let routeTimer = 0;
let parkTimer = 0;
let returnTimer = 0;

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
];

function randomDance() {
  return ['conga', 'mahna', 'moonwalk'][Math.floor(Math.random() * 3)];
}

function normalizeOutfit(value) {
  return Object.prototype.hasOwnProperty.call(DWARF_VARIANTS, value) ? value : DEFAULT_OUTFIT;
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

function clearMoveTimers() {
  window.clearTimeout(parkTimer);
  window.clearTimeout(returnTimer);
}

function show() {
  expanded.value = true;
  menuOpen.value = false;
  persist();
  if (stageState.value === 'away') {
    offsetPct.value = 0;
    moveMs.value = 0;
    stageState.value = 'visible';
  }
  nextTick(() => greet());
}

function hide() {
  menuOpen.value = false;
  parkMascot({ hideAfter: true });
}

function toggleMenu() {
  if (stageState.value !== 'visible') return;
  menuOpen.value = !menuOpen.value;
  if (!menuOpen.value) wardrobeOpen.value = false;
}

function runAction(action) {
  menuOpen.value = false;
  wardrobeOpen.value = false;
  action.run(mascotRef.value);
}

/** Zapisz wybór stroju na koncie (optymistycznie lokalnie, potem API / kolejka offline). */
async function persistOutfit(key) {
  const currentUser = store.state.user || {};
  const updatedUser = { ...currentUser, mascotOutfit: key };
  store.commit('user/SET_USER', updatedUser);
  setUser(updatedUser);

  try {
    await apiClient.put('/users/update-profile', { mascotOutfit: key });
  } catch (error) {
    if (isNetworkError(error)) queueProfileUpdate({ mascotOutfit: key });
  }
}

/** Krasnoludek schodzi za ekran, przebiera się i wraca z gestem (np. zdejmuje cylinder). */
function selectOutfit(key) {
  const next = normalizeOutfit(key);
  wardrobeOpen.value = false;
  menuOpen.value = false;
  if (next === outfit.value) return;

  if (stageState.value !== 'visible') {
    outfit.value = next;
    persistOutfit(next);
    return;
  }

  parkMascot({
    onAway: () => {
      outfit.value = next;
      persistOutfit(next);
      comeBack('hatWave');
    },
  });
}

function greet() {
  const mascot = mascotRef.value;
  if (!mascot) return;
  window.setTimeout(() => mascotRef.value?.wave(), 900);
}

/** Wyjazd za prawą krawędź z animacją chodu; opcjonalnie chowa maskotkę po wyjściu. */
function parkMascot({ instant = false, hideAfter = false, onAway = null } = {}) {
  if (!expanded.value) return;
  if (stageState.value === 'away' || stageState.value === 'leaving') return;
  clearMoveTimers();
  menuOpen.value = false;
  wardrobeOpen.value = false;

  if (instant) {
    offsetPct.value = OFFSTAGE_PCT;
    moveMs.value = 0;
    stageState.value = 'away';
    return;
  }

  // Najpierw wyraźny chód w miejscu / krótki krok, dopiero potem wyjazd za krawędź.
  mascotRef.value?.hideBubble?.();
  mascotRef.value?.walk('right');
  moveMs.value = EXIT_STEP_MS;
  offsetPct.value = 18;
  stageState.value = 'leaving';
  parkTimer = window.setTimeout(() => {
    moveMs.value = EXIT_MS;
    offsetPct.value = OFFSTAGE_PCT;
    parkTimer = window.setTimeout(() => {
      stageState.value = 'away';
      if (onAway) {
        onAway();
      } else if (hideAfter) {
        expanded.value = false;
        persist();
      }
    }, EXIT_MS + 100);
  }, EXIT_STEP_MS);
}

/** Powrót zza krawędzi; po wjechaniu odtwarza reakcję (wave/celebrate/motivate). */
function comeBack(reaction = 'wave') {
  if (!expanded.value) return;
  clearMoveTimers();

  const slideIn = () => {
    moveMs.value = ENTER_MS;
    offsetPct.value = 0;
    window.setTimeout(() => mascotRef.value?.walk('left'), 300);
  };

  if (stageState.value === 'away') {
    offsetPct.value = OFFSTAGE_PCT;
    moveMs.value = 0;
    stageState.value = 'entering';
    nextTick(() => {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(slideIn);
      });
    });
  } else {
    stageState.value = 'entering';
    slideIn();
  }

  returnTimer = window.setTimeout(() => {
    stageState.value = 'visible';
    mascotRef.value?.[reaction]?.();
  }, ENTER_MS + 300);
}

function routeAction() {
  if (!expanded.value || stageState.value !== 'visible') return;
  const path = route.path;
  let method = 'wave';
  if (path === '/') method = 'wave';
  else if (path.startsWith('/history')) method = 'readCode';
  else if (path.startsWith('/category') || path.startsWith('/questions')) method = 'monocleInspect';
  else if (path.startsWith('/duplikaty')) method = 'gavelVerdict';
  else if (path.startsWith('/profile') || path.startsWith('/user')) method = 'courtBow';
  window.clearTimeout(routeTimer);
  routeTimer = window.setTimeout(() => {
    if (expanded.value && !menuOpen.value && stageState.value === 'visible') {
      mascotRef.value?.[method]?.();
    }
  }, 450);
}

function onQuizStarted() {
  if (!isFocusRoute.value) return;
  parkMascot();
}

function onQuizCompleted(event) {
  if (!isFocusRoute.value) return;
  const detail = event?.detail || {};
  const total = Number(detail.total) || 0;
  const score = Number(detail.score) || 0;
  const ratio = total > 0 ? score / total : 0;
  comeBack(ratio < 0.6 ? 'motivate' : 'celebrate');
}

function onDocumentPointerDown(event) {
  if (!menuOpen.value) return;
  if (stageRef.value?.contains(event.target)) return;
  menuOpen.value = false;
}

function onKeydown(event) {
  if (event.key === 'Escape' && menuOpen.value) {
    event.preventDefault();
    menuOpen.value = false;
  }
}

watch(
  () => route.name,
  () => {
    menuOpen.value = false;
    wardrobeOpen.value = false;
    if (isFocusRoute.value) {
      parkMascot();
      return;
    }
    if (stageState.value !== 'visible') {
      comeBack('wave');
      return;
    }
    routeAction();
  }
);

// Konto może się zsynchronizować po montażu (np. /users/me) — wtedy przejmij zapisany strój.
watch(
  () => store.state.user?.mascotOutfit,
  (value) => {
    if (!value) return;
    const next = normalizeOutfit(value);
    if (next !== outfit.value) outfit.value = next;
  }
);

onMounted(() => {
  document.addEventListener('pointerdown', onDocumentPointerDown);
  window.addEventListener('keydown', onKeydown);
  window.addEventListener('quiz-started', onQuizStarted);
  window.addEventListener('quiz-completed', onQuizCompleted);
  if (expanded.value && stageState.value === 'visible') nextTick(() => greet());
});

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointerDown);
  window.removeEventListener('keydown', onKeydown);
  window.removeEventListener('quiz-started', onQuizStarted);
  window.removeEventListener('quiz-completed', onQuizCompleted);
  window.clearTimeout(routeTimer);
  clearMoveTimers();
});
</script>
