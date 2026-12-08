<template>
  <div
    data-testid="mascot-companion"
    :data-stage-state="stageState"
    class="pointer-events-none fixed bottom-16 right-4 z-30 hidden flex-col items-end gap-2 lg:flex"
  >
    <transition
      appear
      enter-active-class="transition duration-500 ease-linear"
      enter-from-class="translate-x-[120%] opacity-0"
      enter-to-class="translate-x-0 opacity-100"
      leave-active-class="transition duration-200 ease-linear"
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
            class="pointer-events-auto absolute bottom-full right-0 z-40 mb-2 max-h-[min(70vh,34rem)] w-60 overflow-y-auto rounded-2xl border p-2 shadow-xl"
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
              role="menuitemcheckbox"
              data-testid="mascot-quiet"
              class="flex w-full items-center justify-between rounded-lg px-2 py-2 text-[11px] font-semibold transition-colors hover:bg-black/5 dark:hover:bg-white/10"
              style="color: var(--text-primary)"
              :aria-checked="quietOn"
              @click="toggleQuiet"
            >
              <span>{{ quietOn ? 'Włącz odzywanie się' : 'Cisza na godzinę' }}</span>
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
          class="relative w-full transition-transform ease-linear will-change-transform"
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
            :greet-on-mount="!greeted"
            bubble-side="left"
            interactive-menu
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
import { useRoute, useRouter } from 'vue-router';
import { useStore } from 'vuex';
import apiClient from '@/api';
import { setUser } from '@/utils/authStorage';
import { isNetworkError } from '@/utils/networkError';
import { queueProfileUpdate } from '@/services/offlineSync';
import { queueSize } from '@/utils/offlineQueue';
import { DWARF_VARIANTS } from './dwarfModel';
import DwarfLawyerMascot from './DwarfLawyerMascot.vue';

const STORAGE_KEY = 'mascot-companion-open';
const QUIET_KEY = 'mascot-quiet-until';
const ENTER_MS = 2400;
const EXIT_MS = 2600;
const OFFSTAGE_PCT = 90;
const PEEK_VISIBLE_PCT = 52;
const PEEK_IN_MS = 650;
const PEEK_OUT_MS = 750;
const PEEK_HOLD_MS = 2600;
const FOCUS_ROUTES = ['QuizView', 'ExamView'];
const DEFAULT_OUTFIT = 'cognac';

const route = useRoute();
const router = useRouter();
const store = useStore();
const isFocusRoute = computed(() => FOCUS_ROUTES.includes(route.name));
const expanded = ref(readExpanded());
const menuOpen = ref(false);
const wardrobeOpen = ref(false);
const mascotRef = ref(null);
const stageRef = ref(null);
/** visible → leaving → away → peeking → entering → visible */
const stageState = ref(isFocusRoute.value ? 'away' : 'visible');
const offsetPct = ref(isFocusRoute.value ? OFFSTAGE_PCT : 0);
const moveMs = ref(0);
const quietUntil = ref(readQuietUntil());
const quietOn = ref(Date.now() < quietUntil.value);
const greeted = ref(false);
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
let hintTimer = 0;
let peekInTimer = 0;
let peekBackTimer = 0;
let lastHintAt = 0;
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

function readQuietUntil() {
  try {
    const value = Number(localStorage.getItem(QUIET_KEY));
    return Number.isFinite(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

function quietNow() {
  return Date.now() < quietUntil.value;
}

function toggleQuiet() {
  menuOpen.value = false;
  if (quietNow()) {
    quietUntil.value = 0;
    quietOn.value = false;
  } else {
    quietUntil.value = Date.now() + 60 * 60 * 1000;
    quietOn.value = true;
    mascotRef.value?.hideBubble?.();
    window.clearTimeout(hintTimer);
  }
  try {
    localStorage.setItem(QUIET_KEY, String(quietUntil.value));
  } catch {
    // localStorage może być zablokowany.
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

/** Szybka powtórka błędnych pytań bez dodatkowego zapytania o całą pulę. */
function startWrongQuiz() {
  const ids = getWrongIds().slice(0, 20);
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

function onBubbleAction(id) {
  mascotRef.value?.hideBubble?.();
  if (id === 'repeat-wrong') startWrongQuiz();
  else if (id === 'sync-queue') window.dispatchEvent(new Event('online'));
  else if (id === 'open-categories') router.push('/questions');
}

function buildContextHint() {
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
  return null;
}

function showContextHint() {
  if (!expanded.value || stageState.value !== 'visible' || menuOpen.value || quietNow()) return;
  if (Date.now() - lastHintAt < 8000) return;
  const hint = buildContextHint();
  if (!hint) return;
  lastHintAt = Date.now();
  mascotRef.value?.say(hint.text, { durationMs: 9000, action: hint.action });
}

function scheduleHint(delay = 2500) {
  window.clearTimeout(hintTimer);
  hintTimer = window.setTimeout(showContextHint, delay);
}

/** „Co dalej?” — rekomendacja na podstawie lokalnych danych użytkownika. */
function runNextStep() {
  menuOpen.value = false;
  wardrobeOpen.value = false;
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

/** Krótki wychył zza krawędzi na czas quizu/egzaminu (np. „Sprzeciw!”). */
function peek(reaction) {
  if (!expanded.value || !isFocusRoute.value) return;
  if (stageState.value !== 'away' || quietNow()) return;
  clearMoveTimers();
  offsetPct.value = OFFSTAGE_PCT;
  moveMs.value = 0;
  stageState.value = 'peeking';
  nextTick(() => {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        moveMs.value = PEEK_IN_MS;
        offsetPct.value = PEEK_VISIBLE_PCT;
      });
    });
  });
  peekInTimer = window.setTimeout(() => mascotRef.value?.[reaction]?.(), PEEK_IN_MS + 150);
  peekBackTimer = window.setTimeout(() => {
    moveMs.value = PEEK_OUT_MS;
    offsetPct.value = OFFSTAGE_PCT;
    peekBackTimer = window.setTimeout(() => {
      if (stageState.value === 'peeking') stageState.value = 'away';
    }, PEEK_OUT_MS + 100);
  }, PEEK_HOLD_MS);
}

function clearMoveTimers() {
  window.clearTimeout(parkTimer);
  window.clearTimeout(returnTimer);
  window.clearTimeout(hintTimer);
  window.clearTimeout(peekInTimer);
  window.clearTimeout(peekBackTimer);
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
  nextTick(() => {
    greet();
    scheduleHint(4500);
  });
}

function hide() {
  menuOpen.value = false;
  window.clearTimeout(hintTimer);
  parkMascot({ hideAfter: true });
}

function toggleMenu() {
  if (stageState.value !== 'visible') return;
  const next = !menuOpen.value;
  menuOpen.value = next;
  if (next) {
    quietOn.value = Date.now() < quietUntil.value;
    window.clearTimeout(hintTimer);
  } else {
    wardrobeOpen.value = false;
    scheduleHint(3000);
  }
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
  if (quietNow()) return;
  const mascot = mascotRef.value;
  if (!mascot) return;
  // Sam gest, bez drugiego dymku „Dzień dobry” — powitanie pokazuje montaż komponentu.
  window.setTimeout(() => mascotRef.value?.playClip('wave', { silent: true }), 900);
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

  // Jednostajny chód po linii prostej — bez przyspieszania i zwalniania.
  mascotRef.value?.hideBubble?.();
  mascotRef.value?.walk('right');
  moveMs.value = EXIT_MS;
  offsetPct.value = OFFSTAGE_PCT;
  stageState.value = 'leaving';
  parkTimer = window.setTimeout(() => {
    stageState.value = 'away';
    if (onAway) {
      onAway();
    } else if (hideAfter) {
      expanded.value = false;
      persist();
    }
  }, EXIT_MS + 100);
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
  if (!expanded.value || stageState.value !== 'visible' || quietNow()) return;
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
  window.clearTimeout(hintTimer);
  parkMascot();
}

function onQuizCompleted(event) {
  if (!isFocusRoute.value) return;
  const detail = event?.detail || {};
  const total = Number(detail.total) || 0;
  const score = Number(detail.score) || 0;
  const ratio = total > 0 ? score / total : 0;
  comeBack(ratio < 0.6 ? 'motivate' : 'celebrate');
  scheduleHint(7000);
}

function onQuizAnswer(event) {
  if (event?.detail?.correct !== false) return;
  peek('objection');
}

function onExamTimeWarning() {
  peek('pocketWatch');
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
  window.clearTimeout(questionsChangedTimer);
  questionsChangedTimer = window.setTimeout(() => {
    if (stageState.value === 'visible' && !quietNow()) {
      mascotRef.value?.say('Baza zaktualizowana.', { durationMs: 2500 });
    }
  }, 1500);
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
    window.clearTimeout(hintTimer);
    if (isFocusRoute.value) {
      parkMascot();
      return;
    }
    if (stageState.value !== 'visible') {
      comeBack('wave');
    } else {
      routeAction();
    }
    scheduleHint(4500);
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

watch(
  () => store.state.ui?.theme,
  (value, previous) => {
    if (!previous || value === previous) return;
    if (!expanded.value || stageState.value !== 'visible' || quietNow()) return;
    mascotRef.value?.say(
      value === 'dark' ? 'Ciemne światło? Do sądu.' : 'Więcej światła — lepiej widać błędy.',
      { durationMs: 2600 }
    );
  }
);

onMounted(() => {
  greeted.value = true;
  document.addEventListener('pointerdown', onDocumentPointerDown);
  window.addEventListener('keydown', onKeydown);
  window.addEventListener('quiz-started', onQuizStarted);
  window.addEventListener('quiz-completed', onQuizCompleted);
  window.addEventListener('quiz-answer', onQuizAnswer);
  window.addEventListener('exam-time-warning', onExamTimeWarning);
  window.addEventListener('offline-queue-changed', onOfflineQueueChanged);
  window.addEventListener('offline-conflicts', onOfflineConflicts);
  window.addEventListener('user-data-refreshed', onUserDataRefreshed);
  window.addEventListener('questions-changed', onQuestionsChanged);
  if (expanded.value && stageState.value === 'visible') {
    nextTick(() => {
      greet();
      scheduleHint(5000);
    });
  }
});

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointerDown);
  window.removeEventListener('keydown', onKeydown);
  window.removeEventListener('quiz-started', onQuizStarted);
  window.removeEventListener('quiz-completed', onQuizCompleted);
  window.removeEventListener('quiz-answer', onQuizAnswer);
  window.removeEventListener('exam-time-warning', onExamTimeWarning);
  window.removeEventListener('offline-queue-changed', onOfflineQueueChanged);
  window.removeEventListener('offline-conflicts', onOfflineConflicts);
  window.removeEventListener('user-data-refreshed', onUserDataRefreshed);
  window.removeEventListener('questions-changed', onQuestionsChanged);
  window.clearTimeout(routeTimer);
  window.clearTimeout(questionsChangedTimer);
  clearMoveTimers();
});
</script>
