<template>
  <div
    ref="host"
    data-testid="dwarf-mascot"
    class="relative cursor-pointer overflow-hidden rounded-2xl border"
    style="border-color: var(--border-bento); background-color: var(--bg-subtle)"
    :title="`Kliknij krasnoludka-prawnika (${variantLabel})`"
    @click="celebrate"
    @pointermove="onHoverMove"
  >
    <div class="relative mx-2 mt-2">
      <div
        class="rounded-2xl border px-3 py-2 text-[11px] font-medium leading-snug shadow-sm"
        style="
          background-color: var(--bg-bento);
          border-color: var(--border-bento);
          color: var(--text-primary);
        "
      >
        {{ message }}
      </div>
      <span
        class="absolute left-5 top-full h-2.5 w-2.5 -translate-y-1/2 rotate-45 border-b border-r"
        style="background-color: var(--bg-bento); border-color: var(--border-bento)"
        aria-hidden="true"
      ></span>
    </div>

    <div class="relative">
      <canvas
        ref="canvas"
        class="block w-full"
        :style="{ height: `${height}px` }"
        aria-hidden="true"
      ></canvas>

      <button
        v-if="!reducedMotion"
        type="button"
        class="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full bg-black/45 text-white transition-colors hover:bg-black/65"
        :aria-label="paused ? 'Włącz animację maskotki' : 'Zatrzymaj animację maskotki'"
        @click.stop="togglePause"
      >
      <svg
        v-if="paused"
        xmlns="http://www.w3.org/2000/svg"
        class="h-3.5 w-3.5"
        viewBox="0 0 20 20"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M6.5 4.5A1.5 1.5 0 018 6v8a1.5 1.5 0 01-3 0V6a1.5 1.5 0 011.5-1.5zm7 0A1.5 1.5 0 0115 6v8a1.5 1.5 0 01-3 0V6a1.5 1.5 0 011.5-1.5z" />
      </svg>
      <svg
        v-else
        xmlns="http://www.w3.org/2000/svg"
        class="h-3.5 w-3.5"
        viewBox="0 0 20 20"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M6 4.5v11a1 1 0 001.55.83l8-5.5a1 1 0 000-1.66l-8-5.5A1 1 0 006 4.5z" />
        </svg>
      </button>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { buildDwarf, createGradientMap, DWARF_VARIANTS } from './dwarfModel';

const DEFAULT_MESSAGE = 'Powodzenia! Kodeks sam się nie przeczyta.';
const CELEBRATE_MESSAGE = 'Świetny wynik! Tak trzymaj.';
const MOTIVATE_MESSAGE = 'Nie poddawaj się! Jeszcze jedna próba.';
const DISCOURAGE_MESSAGE = 'I tym razem się nie udało. Odpocznij i wróć.';

const props = defineProps({
  variant: { type: String, default: 'cognac' },
  height: { type: Number, default: 144 },
});

const variantLabel = computed(
  () => (DWARF_VARIANTS[props.variant] || DWARF_VARIANTS.classic).label
);

const host = ref(null);
const canvas = ref(null);
const message = ref(DEFAULT_MESSAGE);
const paused = ref(false);
const reducedMotion = ref(false);

let THREE = null;
let renderer = null;
let scene = null;
let camera = null;
let root = null;
let headGroup = null;
let armLeft = null;
let armRight = null;
let forearmLeft = null;
let forearmRight = null;
let legLeft = null;
let legRight = null;
let accessory = null;
let eyeLeft = null;
let eyeRight = null;
let sparkles = [];
let sparkleGroup = null;
let baseScale = 1;
let resizeObserver = null;
let reduceMotionQuery = null;
let frame = 0;
let lastTime = 0;
let elapsed = 0;
let running = false;
let visible = true;
let celebrating = 0;
let waving = 0;
let motivating = 0;
let discouraged = 0;
let pointerX = 0;
let pointerY = 0;
let messageTimer = 0;
let lookDemoTimer = 0;

function onHoverMove() {
  waving = Math.max(waving, 0.75);
}

function onWindowPointerMove(event) {
  const rect = host.value?.getBoundingClientRect();
  if (!rect) return;
  // Głowa patrzy w stronę kursora w całym oknie, z naturalnym ograniczeniem.
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  pointerX = Math.max(-1, Math.min(1, (event.clientX - centerX) / 230));
  pointerY = Math.max(-1, Math.min(1, (event.clientY - centerY) / 220));
}

function resetLook() {
  pointerX = 0;
  pointerY = 0;
}

function celebrate() {
  if (reducedMotion.value) return;
  celebrating = 2.6;
  message.value = CELEBRATE_MESSAGE;
  window.clearTimeout(messageTimer);
  messageTimer = window.setTimeout(() => {
    message.value = DEFAULT_MESSAGE;
  }, 6000);
}

function wave() {
  if (reducedMotion.value) return;
  waving = 2;
}

function motivate() {
  if (reducedMotion.value) return;
  motivating = 2.8;
  message.value = MOTIVATE_MESSAGE;
  window.clearTimeout(messageTimer);
  messageTimer = window.setTimeout(() => {
    message.value = DEFAULT_MESSAGE;
  }, 6000);
}

function discourage() {
  if (reducedMotion.value) return;
  discouraged = 1.8;
  message.value = DISCOURAGE_MESSAGE;
  window.clearTimeout(messageTimer);
  messageTimer = window.setTimeout(() => {
    message.value = DEFAULT_MESSAGE;
  }, 6000);
}

function lookDemo() {
  if (reducedMotion.value) return;
  window.clearTimeout(lookDemoTimer);
  pointerX = 0.9;
  pointerY = -0.25;
  lookDemoTimer = window.setTimeout(() => {
    pointerX = 0;
    pointerY = 0;
  }, 1600);
}

function resetPose() {
  celebrating = 0;
  waving = 0;
  motivating = 0;
  discouraged = 0;
  pointerX = 0;
  pointerY = 0;
  window.clearTimeout(messageTimer);
  window.clearTimeout(lookDemoTimer);
  message.value = DEFAULT_MESSAGE;
  if (legRight) legRight.rotation.x = 0;
  if (legLeft) legLeft.rotation.x = 0;
  if (sparkleGroup) sparkleGroup.visible = false;
}

function onQuizCompleted(event) {
  const detail = event?.detail || {};
  const total = Number(detail.total) || 0;
  const score = Number(detail.score) || 0;
  const ratio = total > 0 ? score / total : 0;

  if (ratio < 0.6) motivate();
  else celebrate();
}

function animate(time) {
  if (!running) return;
  const delta = Math.min(0.05, (time - lastTime) / 1000 || 0);
  lastTime = time;
  elapsed += delta;

  celebrating = Math.max(0, celebrating - delta);
  waving = Math.max(0, waving - delta);
  motivating = Math.max(0, motivating - delta);
  discouraged = Math.max(0, discouraged - delta);

  const breathe = Math.sin(elapsed * 2.1);
  const jump = celebrating > 0 ? Math.abs(Math.sin(elapsed * 9)) * 0.11 : 0;
  root.position.y = jump;
  root.position.x = discouraged > 0 ? Math.sin(elapsed * 24) * 0.012 : 0;
  root.scale.x = baseScale;
  root.scale.z = baseScale;
  root.scale.y = baseScale * (1 + breathe * 0.006);

  headGroup.position.y = 1.64 + breathe * 0.012;
  // Większy zakres, szczególnie w pionie (kursor na dole = wyraźne spojrzenie w dół).
  const lookY = pointerX * 0.5;
  const lookX = pointerY * 0.3;
  const damping = Math.min(1, delta * 10);
  headGroup.rotation.y += (lookY - headGroup.rotation.y) * damping;
  headGroup.rotation.x += (lookX - headGroup.rotation.x) * damping;
  headGroup.rotation.z = discouraged > 0 ? Math.sin(elapsed * 16) * 0.1 : 0;
  root.rotation.y += (pointerX * 0.08 - root.rotation.y) * damping;

  // Celebrakcja: ręce na zewnątrz i w górę (wcześniej skręcały się do głowy).
  let armRightTarget = -0.16;
  let armLeftTarget = 0.16;
  let forearmRightTarget = 0;
  let forearmLeftTarget = 0;

  if (celebrating > 0) {
    armRightTarget = 2.55;
    armLeftTarget = -2.55;
  } else if (motivating > 0) {
    // Motywacja: łokcie nisko, pięści uniesione przy barkach, naprzemienny doping.
    const pump = Math.sin(elapsed * 10);
    armRightTarget = 0.55 + pump * 0.1;
    armLeftTarget = -0.55 - pump * 0.1;
    forearmRightTarget = 2.15 + pump * 0.25;
    forearmLeftTarget = -2.15 - pump * 0.25;
  } else if (waving > 0) {
    // Machanie: ręka uniesiona wysoko, przedramię macha jak u człowieka.
    armRightTarget = 2.35;
    forearmRightTarget = 0.25 + Math.sin(elapsed * 14) * 0.45;
  }

  armRight.rotation.z += (armRightTarget - armRight.rotation.z) * damping;
  armLeft.rotation.z += (armLeftTarget - armLeft.rotation.z) * damping;
  forearmRight.rotation.z += (forearmRightTarget - forearmRight.rotation.z) * damping;
  forearmLeft.rotation.z += (forearmLeftTarget - forearmLeft.rotation.z) * damping;

  // Zniechęcenie: tupanie prawą nogą.
  const stomp = discouraged > 0 ? Math.abs(Math.sin(elapsed * 11)) * 0.5 : 0;
  legRight.rotation.x = stomp;
  legLeft.rotation.x = 0;

  if (accessory) accessory.rotation.x = 0.08 + Math.sin(elapsed * 1.3) * 0.02;

  if (sparkleGroup) {
    if (celebrating > 0) {
      sparkleGroup.visible = true;
      const age = 2.6 - celebrating;
      for (const star of sparkles) {
        star.visible = true;
        const data = star.userData;
        const t = (age * 0.85 + data.offset) % 1;
        const angle = data.angle + age * 0.7;
        const radius = data.radius + 0.25 + t * 0.35;
        star.position.set(
          Math.cos(angle) * radius,
          1.3 + t * 1.35 + Math.sin(angle) * 0.3,
          0.72 + Math.sin(angle * 2) * 0.18
        );
        star.scale.setScalar(Math.max(0.001, data.size * Math.sin(t * Math.PI)));
        star.rotation.z += delta * 3.5;
        star.material.opacity = Math.sin(t * Math.PI);
      }
    } else {
      sparkleGroup.visible = false;
      for (const star of sparkles) star.visible = false;
    }
  }

  const blink = Math.pow(Math.max(0, Math.sin(elapsed * 1.15)), 42);
  eyeLeft.scale.y = 1 - blink * 0.85;
  eyeRight.scale.y = 1 - blink * 0.85;

  renderer.render(scene, camera);
  frame = requestAnimationFrame(animate);
}

function startLoop() {
  if (running || paused.value || reducedMotion.value || !visible) return;
  running = true;
  lastTime = performance.now();
  frame = requestAnimationFrame(animate);
}

function stopLoop() {
  running = false;
  cancelAnimationFrame(frame);
}

function togglePause() {
  paused.value = !paused.value;
  if (paused.value) stopLoop();
  else startLoop();
}

function resize() {
  if (!renderer || !host.value) return;
  const width = host.value.clientWidth;
  const height = host.value.clientHeight;
  if (!width || !height) return;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
}

function onVisibilityChange() {
  visible = !document.hidden;
  if (visible) startLoop();
  else stopLoop();
}

onMounted(async () => {
  if (typeof window !== 'undefined' && window.matchMedia) {
    reduceMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotion.value = reduceMotionQuery.matches;
  }
  if (navigator.connection?.saveData) reducedMotion.value = true;

  THREE = await import('three');
  if (!canvas.value || !host.value) return;

  renderer = new THREE.WebGLRenderer({
    canvas: canvas.value,
    alpha: true,
    antialias: true,
    powerPreference: 'low-power',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
  camera.position.set(0, 1.38, 4.7);
  camera.lookAt(0, 1.18, 0);

  const gradientMap = createGradientMap(THREE);
  const palette = DWARF_VARIANTS[props.variant] || DWARF_VARIANTS.classic;
  const model = buildDwarf(THREE, gradientMap, palette);
  root = model.group;
  baseScale = root.scale.x || 1;
  headGroup = model.headGroup;
  armLeft = model.armLeft;
  armRight = model.armRight;
  forearmLeft = model.forearmLeft;
  forearmRight = model.forearmRight;
  legLeft = model.legLeft;
  legRight = model.legRight;
  accessory = model.accessory;
  eyeLeft = model.eyeLeft;
  eyeRight = model.eyeRight;
  sparkles = model.sparkles || [];
  sparkleGroup = model.sparkleGroup || null;
  scene.add(root);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x312e81, 1.6));
  const keyLight = new THREE.DirectionalLight(0xfff4dd, 2.4);
  keyLight.position.set(2.4, 4, 3.4);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0x818cf8, 1.4);
  rimLight.position.set(-3, 2, -2);
  scene.add(rimLight);

  resize();
  resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(host.value);
  document.addEventListener('visibilitychange', onVisibilityChange);
  document.addEventListener('mouseleave', resetLook);
  window.addEventListener('pointermove', onWindowPointerMove);
  window.addEventListener('blur', resetLook);
  window.addEventListener('quiz-completed', onQuizCompleted);

  if (reducedMotion.value) renderer.render(scene, camera);
  else startLoop();
});

onBeforeUnmount(() => {
  stopLoop();
  window.clearTimeout(messageTimer);
  window.clearTimeout(lookDemoTimer);
  window.removeEventListener('quiz-completed', onQuizCompleted);
  window.removeEventListener('pointermove', onWindowPointerMove);
  window.removeEventListener('blur', resetLook);
  document.removeEventListener('mouseleave', resetLook);
  document.removeEventListener('visibilitychange', onVisibilityChange);
  resizeObserver?.disconnect();
  renderer?.dispose();
  scene?.traverse((object) => {
    object.geometry?.dispose?.();
    if (Array.isArray(object.material)) object.material.forEach((material) => material.dispose?.());
    else object.material?.dispose?.();
  });
});

defineExpose({ celebrate, wave, motivate, discourage, lookDemo, resetPose });
</script>
