<template>
  <div
    ref="host"
    data-testid="dwarf-mascot"
    class="relative cursor-pointer overflow-hidden rounded-2xl border"
    style="border-color: var(--border-bento); background-color: var(--bg-subtle)"
    :title="`Kliknij krasnoludka-prawnika (${variantLabel})`"
    @click="onCardClick"
    @pointermove="onHoverMove"
  >
    <div class="relative mx-2 mt-2 h-14">
      <div
        class="absolute inset-x-0 bottom-0 rounded-xl border-2 px-3 py-2 text-[11px] font-semibold leading-snug"
        style="
          background-color: var(--bg-bento);
          border-color: var(--border-bento);
          color: var(--text-primary);
          box-shadow: 3px 3px 0 var(--accent-soft);
        "
      >
        {{ message }}
      </div>
      <span
        class="absolute bottom-0 left-5 h-3 w-3 translate-y-1/2 rotate-45 border-b-2 border-r-2"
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
let lowerLegLeft = null;
let lowerLegRight = null;
let accessory = null;
let tossItem = null;
let briefcaseDropped = false;
let eyeLeft = null;
let eyeRight = null;
let mouth = null;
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
let activeAnim = 'idle';
let animStarted = 0;
let animDuration = 0;
let animData = {};
let talkingUntil = 0;
let pointerX = 0;
let pointerY = 0;
let messageTimer = 0;
let lookDemoTimer = 0;

function setMessage(text, durationMs = 6000) {
  message.value = text;
  // Usta poruszają się, dopóki „mówi” dymek.
  talkingUntil = elapsed + Math.min(2.8, Math.max(1.1, text.length * 0.035));
  window.clearTimeout(messageTimer);
  messageTimer = window.setTimeout(() => {
    message.value = DEFAULT_MESSAGE;
    talkingUntil = elapsed + 1.2;
  }, durationMs);
}

function playAnimation(name, duration, data = {}) {
  if (reducedMotion.value) return;
  activeAnim = name;
  animStarted = elapsed;
  animDuration = duration;
  animData = data;
}

function onHoverMove() {
  if (activeAnim === 'idle') playAnimation('wave', 2.2);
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
  playAnimation('celebrate', 2.6);
  setMessage(CELEBRATE_MESSAGE);
}

function wave() {
  playAnimation('wave', 2.2);
}

function motivate() {
  playAnimation('motivate', 2.8);
  setMessage(MOTIVATE_MESSAGE);
}

function discourage() {
  playAnimation('discourage', 1.8);
  setMessage(DISCOURAGE_MESSAGE);
}

function jump() {
  playAnimation('jump', 1.2);
}

function focus() {
  playAnimation('focus', 3.2);
  setMessage('Skupienie…', 2600);
}

function walk(direction = 'forward') {
  playAnimation('walk', 2.8, { direction });
}

function onCardClick() {
  if (briefcaseDropped) {
    pickUpBriefcase();
    return;
  }
  celebrate();
}

function tossBriefcase() {
  if (reducedMotion.value || briefcaseDropped) return;
  const catches = Math.random() > 0.25;
  playAnimation('toss', 2.6, { catches });
  briefcaseDropped = false;
  if (accessory) accessory.visible = false;
  if (tossItem) {
    tossItem.visible = true;
    tossItem.position.set(-0.4, 0.8, 0.55);
    tossItem.rotation.set(0, 0, 0);
  }
  setMessage(catches ? 'Podrzut… i złapane!' : 'Ups! Teczka spadła.', 3600);
}

function pickUpBriefcase() {
  playAnimation('pickup', 1.2);
  setMessage('Już ją mam!', 3000);
}

function dance(style = 'conga') {
  const durations = { conga: 4.4, mahna: 4.2, moonwalk: 4.2 };
  const messages = {
    conga: 'La conga!',
    mahna: 'Mahna mahna!',
    moonwalk: 'Hee-hee!',
  };
  playAnimation('dance', durations[style] || 4.2, { style });
  setMessage(messages[style] || 'Tańczymy!', 3600);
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
  activeAnim = 'idle';
  animStarted = elapsed;
  animDuration = 0;
  animData = {};
  pointerX = 0;
  pointerY = 0;
  window.clearTimeout(messageTimer);
  window.clearTimeout(lookDemoTimer);
  message.value = DEFAULT_MESSAGE;
  talkingUntil = 0;
  if (root) {
    root.position.set(0, 0, 0);
    root.rotation.set(0, 0, 0);
  }
  if (legRight) legRight.rotation.set(0, 0, 0);
  if (legLeft) legLeft.rotation.set(0, 0, 0);
  if (lowerLegRight) lowerLegRight.rotation.set(0, 0, 0);
  if (lowerLegLeft) lowerLegLeft.rotation.set(0, 0, 0);
  if (sparkleGroup) sparkleGroup.visible = false;
  briefcaseDropped = false;
  if (accessory) accessory.visible = true;
  if (tossItem) tossItem.visible = false;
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

  if (animDuration > 0 && elapsed - animStarted >= animDuration) {
    activeAnim = 'idle';
    animDuration = 0;
    animData = {};
  }
  const progress = animDuration > 0
    ? Math.max(0, Math.min(1, (elapsed - animStarted) / animDuration))
    : 0;

  const breathe = Math.sin(elapsed * 2.1);
  const damping = Math.min(1, delta * 10);
  const stomp = activeAnim === 'discourage' ? Math.abs(Math.sin(elapsed * 11)) * 0.5 : 0;

  root.position.set(0, 0, 0);
  root.rotation.set(0, root.rotation.y, 0);
  root.scale.x = baseScale;
  root.scale.z = baseScale;
  root.scale.y = baseScale * (1 + breathe * 0.006);

  headGroup.position.y = 1.64 + breathe * 0.012;
  let lookY = pointerX * 0.5;
  let lookX = pointerY * 0.3;
  let lookZ = 0;
  let rootTiltX = 0;
  let rootTiltZ = 0;

  let armRightTarget = -0.1;
  let armLeftTarget = 0.1;
  let forearmRightTarget = 0;
  let forearmLeftTarget = 0;
  let armRightX = 0;
  let armLeftX = 0;
  let legLeftX = 0;
  let legRightX = 0;
  let legLeftZ = 0;
  let legRightZ = 0;
  let kneeLeftX = 0;
  let kneeRightX = 0;
  let bodyBob = 0;

  if (activeAnim === 'wave') {
    armRightTarget = 2.35;
    armRightX = 0;
    forearmRightTarget = 0.25 + Math.sin(elapsed * 14) * 0.45;
  } else if (activeAnim === 'celebrate') {
    armRightTarget = 2.55;
    armLeftTarget = -2.55;
    root.position.y = Math.abs(Math.sin(progress * Math.PI * 4)) * 0.11;
  } else if (activeAnim === 'motivate') {
    const pump = Math.sin(elapsed * 10);
    armRightTarget = 0.55 + pump * 0.1;
    armLeftTarget = -0.55 - pump * 0.1;
    forearmRightTarget = 2.15 + pump * 0.25;
    forearmLeftTarget = -2.15 - pump * 0.25;
    root.position.y = Math.abs(Math.sin(elapsed * 5)) * 0.025;
  } else if (activeAnim === 'discourage') {
    lookZ = Math.sin(elapsed * 16) * 0.1;
    legRightX = stomp;
    root.position.x = Math.sin(elapsed * 24) * 0.012;
  } else if (activeAnim === 'jump') {
    const arc = Math.sin(progress * Math.PI);
    root.position.y = arc * 0.45;
    legLeftX = -0.35 * arc;
    legRightX = -0.35 * arc;
    kneeLeftX = 0.7 * arc;
    kneeRightX = 0.7 * arc;
    armRightTarget = 2.1;
    armLeftTarget = -2.1;
    forearmRightTarget = 0.6;
    forearmLeftTarget = -0.6;
  } else if (activeAnim === 'focus') {
    const hold = progress < 0.75
      ? Math.min(1, progress * 5)
      : Math.max(0, (1 - progress) / 0.25);
    root.position.z = hold * 0.32;
    root.position.y = -hold * 0.015;
    lookX = 0.2 * hold;
    lookY = 0;
    lookZ = 0;
  } else if (activeAnim === 'walk') {
    const direction = animData.direction || 'forward';
    const phase = progress * Math.PI * (direction === 'back' ? -4 : 4);
    const swing = Math.sin(phase);
    if (direction === 'left' || direction === 'right') {
      const side = direction === 'left' ? -1 : 1;
      legLeftZ = side * 0.22 * Math.sin(phase);
      legRightZ = side * 0.22 * Math.sin(phase);
      rootTiltZ = -side * 0.05;
      bodyBob = Math.abs(Math.cos(phase)) * 0.02;
    } else {
      legLeftX = swing * 0.45;
      legRightX = -swing * 0.45;
      kneeLeftX = Math.max(0, -swing) * 0.55;
      kneeRightX = Math.max(0, swing) * 0.55;
      armLeftX = -swing * 0.35;
      armRightX = swing * 0.35;
      bodyBob = Math.abs(Math.sin(phase)) * 0.03;
      rootTiltX = direction === 'back' ? -0.06 : 0.04;
    }
    root.position.y = bodyBob;
  } else if (activeAnim === 'dance') {
    const style = animData.style || 'conga';
    if (style === 'conga') {
      const phase = progress * Math.PI * 8;
      const swing = Math.sin(phase);
      legLeftX = Math.max(0, swing) * 0.5;
      legRightX = Math.max(0, -swing) * 0.5;
      kneeLeftX = Math.max(0, -swing) * 0.4;
      kneeRightX = Math.max(0, swing) * 0.4;
      armLeftTarget = -1.2 + swing * 0.2;
      armRightTarget = 1.2 + swing * 0.2;
      forearmLeftTarget = -1.1;
      forearmRightTarget = 1.1;
      rootTiltZ = swing * 0.06;
      root.position.y = Math.abs(Math.sin(phase)) * 0.04;
    } else if (style === 'mahna') {
      const phase = progress * Math.PI * 12;
      root.position.y = Math.abs(Math.sin(phase)) * 0.08;
      lookZ = Math.sin(phase) * 0.16;
      armLeftTarget = -0.8 - Math.sin(phase) * 0.25;
      armRightTarget = 0.8 + Math.sin(phase) * 0.25;
      forearmLeftTarget = -1.4;
      forearmRightTarget = 1.4;
      rootTiltZ = Math.sin(phase) * 0.04;
    } else {
      // Moonwalk: odchylenie do tyłu i naprzemienne przesuwanie stóp.
      const phase = progress * Math.PI * 10;
      const swing = Math.sin(phase);
      rootTiltX = -0.1;
      root.position.z = -0.12 - progress * 0.15;
      legLeftX = 0.22 + swing * 0.25;
      legRightX = -0.22 - swing * 0.25;
      kneeLeftX = Math.max(0, -swing) * 0.5;
      kneeRightX = Math.max(0, swing) * 0.5;
      armLeftTarget = -0.2 - swing * 0.25;
      armRightTarget = 0.2 + swing * 0.25;
      armLeftX = swing * 0.3;
      armRightX = -swing * 0.3;
      lookZ = -swing * 0.08;
    }
  } else if (activeAnim === 'toss') {
    const catches = Boolean(animData.catches);
    const arc = Math.sin(progress * Math.PI);
    armLeftTarget = -1.35;
    forearmLeftTarget = -0.6;
    armRightTarget = 0.7;
    if (tossItem) {
      tossItem.visible = true;
      tossItem.position.set(
        -0.4 + progress * 0.2,
        0.8 + arc * 1.15,
        0.55 + progress * 0.1
      );
      tossItem.rotation.z = progress * Math.PI * 2;
      tossItem.rotation.x = progress * Math.PI;
    }
    if (catches && progress > 0.78) {
      if (tossItem) tossItem.visible = false;
      if (accessory) accessory.visible = true;
    }
    if (!catches && progress > 0.75) {
      briefcaseDropped = true;
      if (tossItem) {
        tossItem.position.set(-0.62, 0.16, 0.48);
        tossItem.rotation.set(0.2, 0.4, Math.PI / 2);
      }
    }
  } else if (activeAnim === 'pickup') {
    armLeftTarget = 0.45;
    armRightTarget = -0.1;
    if (tossItem) {
      tossItem.visible = true;
      tossItem.position.set(
        -0.62 + progress * 0.22,
        0.16 + progress * 0.64,
        0.48 + progress * 0.07
      );
      tossItem.rotation.z = (1 - progress) * (Math.PI / 2);
    }
    if (progress > 0.86) {
      briefcaseDropped = false;
      if (tossItem) tossItem.visible = false;
      if (accessory) accessory.visible = true;
    }
  }

  root.rotation.x = rootTiltX;
  root.rotation.z = rootTiltZ;
  root.rotation.y += (pointerX * 0.08 - root.rotation.y) * damping;

  headGroup.rotation.y += (lookY - headGroup.rotation.y) * damping;
  headGroup.rotation.x += (lookX - headGroup.rotation.x) * damping;
  headGroup.rotation.z = lookZ;

  armRight.rotation.z += (armRightTarget - armRight.rotation.z) * damping;
  armLeft.rotation.z += (armLeftTarget - armLeft.rotation.z) * damping;
  armRight.rotation.x += (armRightX - armRight.rotation.x) * damping;
  armLeft.rotation.x += (armLeftX - armLeft.rotation.x) * damping;
  forearmRight.rotation.z += (forearmRightTarget - forearmRight.rotation.z) * damping;
  forearmLeft.rotation.z += (forearmLeftTarget - forearmLeft.rotation.z) * damping;

  legLeft.rotation.x += (legLeftX - legLeft.rotation.x) * damping;
  legRight.rotation.x += (legRightX - legRight.rotation.x) * damping;
  legLeft.rotation.z += (legLeftZ - legLeft.rotation.z) * damping;
  legRight.rotation.z += (legRightZ - legRight.rotation.z) * damping;
  lowerLegLeft.rotation.x += (kneeLeftX - lowerLegLeft.rotation.x) * damping;
  lowerLegRight.rotation.x += (kneeRightX - lowerLegRight.rotation.x) * damping;

  if (accessory) accessory.rotation.x = 0.08 + Math.sin(elapsed * 1.3) * 0.02;

  const showStars = activeAnim === 'celebrate';
  if (sparkleGroup) {
    if (showStars) {
      sparkleGroup.visible = true;
      const age = progress * 2.6;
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

  const focusClosed = activeAnim === 'focus';
  const blink = Math.pow(Math.max(0, Math.sin(elapsed * 1.15)), 42);
  const eyeScale = focusClosed ? 0.08 : 1 - blink * 0.85;
  eyeLeft.scale.y = eyeScale;
  eyeRight.scale.y = eyeScale;

  const talking = elapsed < talkingUntil;
  if (mouth) {
    mouth.scale.y = talking ? 0.4 + Math.abs(Math.sin(elapsed * 18)) * 2.1 : 0.35;
  }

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
  camera.position.set(0, 1.25, 4.2);
  camera.lookAt(0, 1.05, 0);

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
  lowerLegLeft = model.lowerLegLeft;
  lowerLegRight = model.lowerLegRight;
  accessory = model.accessory;
  tossItem = model.tossBriefcase;
  eyeLeft = model.eyeLeft;
  eyeRight = model.eyeRight;
  mouth = model.mouth;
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

defineExpose({
  celebrate,
  wave,
  motivate,
  discourage,
  jump,
  focus,
  walk,
  dance,
  tossBriefcase,
  lookDemo,
  resetPose,
});
</script>
