<template>
  <div class="pointer-events-none fixed bottom-16 right-4 z-30 hidden flex-col items-end gap-2 lg:flex">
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
            v-if="menuOpen"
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
                class="flex items-center gap-2 rounded-lg px-2 py-2 text-left text-[11px] font-semibold transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                style="color: var(--text-primary)"
                @click="runAction(action)"
              >
                <span class="text-base leading-none" aria-hidden="true">{{ action.emoji }}</span>
                <span>{{ action.label }}</span>
              </button>
            </div>
            <button
              type="button"
              role="menuitem"
              class="mt-1 flex w-full items-center justify-center gap-2 rounded-lg px-2 py-2 text-[11px] font-bold text-red-600 transition-colors hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-900/20"
              @click="hide"
            >
              Schowaj krasnoludka
            </button>
          </div>
        </transition>

        <DwarfLawyerMascot
          ref="mascotRef"
          :height="300"
          bubble-side="left"
          interactive-menu
          @interact="toggleMenu"
        />

        <!-- Niewidoczny obszar na sylwetce: klik w samego krasnoludka otwiera menu,
             a reszta przezroczystej sceny przepuszcza kliknięcia do strony. -->
        <button
          type="button"
          data-testid="mascot-click-target"
          class="pointer-events-auto absolute bottom-[6%] left-1/2 h-[62%] w-[46%] -translate-x-1/2 cursor-pointer rounded-[45%] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4"
          style="outline-color: var(--accent)"
          aria-label="Otwórz menu krasnoludka"
          :aria-expanded="menuOpen"
          @click.stop="toggleMenu"
        />

        <button
          type="button"
          data-testid="mascot-menu-button"
          class="pointer-events-auto absolute bottom-1 right-1 z-40 grid h-9 w-9 place-items-center rounded-full border text-sm shadow-lg transition-transform hover:scale-105"
          style="
            background-color: var(--bg-bento);
            border-color: var(--border-bento);
            color: var(--text-primary);
          "
          aria-label="Otwórz menu krasnoludka"
          :aria-expanded="menuOpen"
          @click.stop="toggleMenu"
        >
          <span aria-hidden="true">💬</span>
        </button>
      </div>
    </transition>

    <button
      v-if="!expanded"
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
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import DwarfLawyerMascot from './DwarfLawyerMascot.vue';

const STORAGE_KEY = 'mascot-companion-open';
const route = useRoute();
const expanded = ref(readExpanded());
const menuOpen = ref(false);
const mascotRef = ref(null);
const stageRef = ref(null);
let routeTimer = 0;

const actions = [
  { id: 'wave', emoji: '👋', label: 'Pomachaj', run: (m) => m.wave() },
  { id: 'celebrate', emoji: '🎉', label: 'Celebracja', run: (m) => m.celebrate() },
  { id: 'dance', emoji: '💃', label: 'Zatańcz', run: (m) => m.dance(randomDance()) },
  { id: 'focus', emoji: '🧐', label: 'Skupienie', run: (m) => m.focus() },
  { id: 'monocle', emoji: '🔍', label: 'Monokl', run: (m) => m.monocleInspect() },
  { id: 'hat', emoji: '🎩', label: 'Cylinder', run: (m) => m.hatWave() },
  { id: 'toss', emoji: '💼', label: 'Podrzuć teczkę', run: (m) => m.tossBriefcase() },
  { id: 'objection', emoji: '✋', label: 'Sprzeciw!', run: (m) => m.objection() },
  { id: 'read', emoji: '📖', label: 'Czytaj kodeks', run: (m) => m.readCode() },
  { id: 'watch', emoji: '⌚', label: 'Zegarek', run: (m) => m.pocketWatch() },
];

function randomDance() {
  return ['conga', 'mahna', 'moonwalk'][Math.floor(Math.random() * 3)];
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

function show() {
  expanded.value = true;
  menuOpen.value = false;
  persist();
  nextTick(() => greet(true));
}

function hide() {
  expanded.value = false;
  menuOpen.value = false;
  persist();
}

function toggleMenu() {
  menuOpen.value = !menuOpen.value;
}

function runAction(action) {
  menuOpen.value = false;
  action.run(mascotRef.value);
}

function greet(withWalk = false) {
  const mascot = mascotRef.value;
  if (!mascot) return;
  if (withWalk) mascot.walk('left');
  window.setTimeout(() => mascotRef.value?.wave(), withWalk ? 1500 : 400);
}

function routeAction() {
  if (!expanded.value) return;
  const path = route.path;
  let method = 'wave';
  if (path === '/') method = 'wave';
  else if (path.startsWith('/history')) method = 'readCode';
  else if (path.startsWith('/category') || path.startsWith('/questions')) method = 'monocleInspect';
  else if (path.startsWith('/duplikaty')) method = 'gavelVerdict';
  else if (path.startsWith('/profile') || path.startsWith('/user')) method = 'courtBow';
  window.clearTimeout(routeTimer);
  routeTimer = window.setTimeout(() => {
    if (expanded.value && !menuOpen.value) mascotRef.value?.[method]?.();
  }, 450);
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
  () => route.path,
  () => {
    menuOpen.value = false;
    routeAction();
  }
);

onMounted(() => {
  document.addEventListener('pointerdown', onDocumentPointerDown);
  window.addEventListener('keydown', onKeydown);
  if (expanded.value) nextTick(() => greet(true));
});

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointerDown);
  window.removeEventListener('keydown', onKeydown);
  window.clearTimeout(routeTimer);
});
</script>
