<script setup>
import { computed, onBeforeUnmount, onMounted, shallowRef, useTemplateRef, watch } from 'vue';
import { buildDwarf, createGradientMap, DWARF_VARIANTS } from './dwarfModel';
import { createDwarfAnimator } from './dwarfAnimator';
import { DWARF_CLIPS } from './dwarfAnimations';

const DEFAULT_MESSAGE = 'Powodzenia! Kodeks sam się nie przeczyta.';
const CELEBRATE_MESSAGE = 'Świetny wynik! Tak trzymaj.';
const MOTIVATE_MESSAGE = 'Nie poddawaj się! Jeszcze jedna próba.';
const DISCOURAGE_MESSAGE = 'I tym razem się nie udało. Odpocznij i wróć.';

const props = defineProps({
  variant: { type: String, default: 'cognac' },
  height: { type: Number, default: 144 },
});

const emit = defineEmits(['state-change']);

const variantLabel = computed(
  () => (DWARF_VARIANTS[props.variant] || DWARF_VARIANTS.classic).label
);

const hostRef = useTemplateRef('host');
const canvasRef = useTemplateRef('canvas');

const message = shallowRef(DEFAULT_MESSAGE);
const paused = shallowRef(false);
const reducedMotion = shallowRef(false);
const briefcaseDropped = shallowRef(false);
const activeClip = shallowRef('idle');
const activeOverlay = shallowRef(null);
const queuedClips = shallowRef([]);
const playbackSpeed = shallowRef(1);

const cardStyle = {
  borderColor: 'var(--border-bento)',
  backgroundColor: 'var(--bg-subtle)',
};

const bubbleStyle = {
  backgroundColor: 'var(--bg-bento)',
  borderColor: 'var(--border-bento)',
  color: 'var(--text-primary)',
  boxShadow: '3px 3px 0 var(--accent-soft)',
};

const bubbleTailStyle = {
  backgroundColor: 'var(--bg-bento)',
  borderColor: 'var(--border-bento)',
};

const pickupButtonStyle = {
  backgroundColor: 'var(--accent)',
};

const canvasStyle = computed(() => ({
  height: `${props.height}px`,
}));

let THREE = null;
let renderer = null;
let scene = null;
let camera = null;
let rig = null;
let animator = null;
let resizeObserver = null;
let reduceMotionQuery = null;
let frame = 0;
let lastTime = 0;
let elapsed = 0;
let running = false;
let visible = true;
let talkingUntil = 0;
let pointerX = 0;
let pointerY = 0;
let messageTimer = 0;
let lookDemoTimer = 0;
let lastEmittedKey = '';

function setMessage(text, durationMs = 6000) {
  if (!text) return;
  message.value = text;
  talkingUntil = elapsed + Math.min(3.0, Math.max(1.1, text.length * 0.036));
  window.clearTimeout(messageTimer);
  messageTimer = window.setTimeout(() => {
    message.value = DEFAULT_MESSAGE;
    talkingUntil = elapsed + 0.9;
  }, durationMs);
}

function syncReactiveStatus() {
  if (!animator) return;
  const info = animator.info();
  activeClip.value = info.clip;
  activeOverlay.value = info.overlay;
  const dropped = info.props.briefcase === 'floor';
  briefcaseDropped.value = dropped;
  const qKey = info.queue.join(',');
  if (queuedClips.value.join(',') !== qKey) {
    queuedClips.value = info.queue;
  }
  const emitKey = `${info.clip}|${info.overlay || ''}|${qKey}|${dropped ? 1 : 0}`;
  if (emitKey !== lastEmittedKey) {
    lastEmittedKey = emitKey;
    emit('state-change', {
      clip: info.clip,
      overlay: info.overlay,
      queue: info.queue,
      props: info.props,
      briefcaseDropped: dropped,
    });
  }
}

function showClipMessage(id, customMessage, customDuration) {
  const clip = DWARF_CLIPS[id];
  const text = customMessage ?? clip?.message;
  if (text) {
    setMessage(text, customDuration ?? clip?.messageDuration ?? 4200);
  }
}

function playClip(id, options = {}) {
  if (reducedMotion.value || !animator || !DWARF_CLIPS[id]) return false;
  if (id === 'idle') {
    resetPose();
    return true;
  }
  // Jeśli teczka leży na podłodze, a animacja wymaga jej w dłoni — najpierw ją podnieś w sekwencji.
  const needsBriefcaseInHand = id === 'tossCatch' || id === 'tossDrop';
  if (needsBriefcaseInHand && briefcaseDropped.value) {
    animator.sequence(['pickup', id], { force: Boolean(options.force) });
    showClipMessage('pickup');
    syncReactiveStatus();
    return true;
  }
  if (id === 'pickup' && !briefcaseDropped.value) {
    // Gdy teczka już jest w ręku, pokaż najpierw upuszczenie i podniesienie albo delikatnie potwierdź.
    setMessage('Teczka jest bezpiecznie w dłoni!', 2600);
    return false;
  }
  const result = animator.play(id, {
    force: options.force ?? true,
    speed: options.speed,
    data: options.data,
  });
  if (!options.silent) {
    showClipMessage(id, options.message, options.messageDuration);
  }
  syncReactiveStatus();
  return result;
}

function enqueueClip(id, options = {}) {
  if (reducedMotion.value || !animator || !DWARF_CLIPS[id]) return false;
  const wasIdle = animator.info().clip === 'idle';
  const res = animator.enqueue(id, options);
  if (wasIdle && !options.silent) {
    showClipMessage(id, options.message, options.messageDuration);
  }
  syncReactiveStatus();
  return res;
}

function playSequence(ids, options = {}) {
  if (reducedMotion.value || !animator || !Array.isArray(ids)) return false;
  const valid = ids.filter((id) => DWARF_CLIPS[id] && id !== 'idle');
  if (!valid.length) return false;
  const steps =
    briefcaseDropped.value && valid[0] !== 'pickup' ? ['pickup', ...valid] : valid;
  const ok = animator.sequence(steps, {
    force: options.force ?? true,
    loop: Boolean(options.loop),
  });
  if (ok && !options.silent) {
    if (options.message) setMessage(options.message, options.messageDuration ?? 5200);
    else showClipMessage(steps[0]);
  }
  syncReactiveStatus();
  return ok;
}

function playOverlay(baseId, overlayId, options = {}) {
  if (reducedMotion.value || !animator) return false;
  if (baseId && DWARF_CLIPS[baseId] && animator.info().clip !== baseId) {
    animator.play(baseId, { force: true });
  }
  const ok = animator.overlay(overlayId, { mask: options.mask });
  if (ok && !options.silent) {
    if (options.message) setMessage(options.message, 4200);
    else showClipMessage(overlayId);
  }
  syncReactiveStatus();
  return ok;
}

function setSpeed(multiplier) {
  const next = Math.max(0.25, Math.min(2.5, Number(multiplier) || 1));
  playbackSpeed.value = next;
  animator?.setSpeed(next);
}

function onHoverMove() {
  if (!animator || reducedMotion.value) return;
  if (animator.info().clip === 'idle' && !animator.info().overlay) {
    animator.overlay('wave');
    syncReactiveStatus();
  }
}

function onWindowPointerMove(event) {
  const rect = hostRef.value?.getBoundingClientRect();
  if (!rect) return;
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
  playClip('celebrate', { message: CELEBRATE_MESSAGE, messageDuration: 6000 });
}

function wave() {
  if (animator && animator.info().clip !== 'idle') {
    playOverlay(null, 'wave');
    return;
  }
  playClip('wave');
}

function motivate() {
  playClip('motivate', { message: MOTIVATE_MESSAGE, messageDuration: 6000 });
}

function discourage() {
  playClip('discourage', { message: DISCOURAGE_MESSAGE, messageDuration: 6000 });
}

function jump() {
  playClip('jump', { silent: true });
}

function focus() {
  playClip('focus', { message: 'Skupienie…', messageDuration: 2800 });
}

function walk(direction = 'forward') {
  const clipId = `walk-${direction}`;
  playClip(DWARF_CLIPS[clipId] ? clipId : 'walk-forward', { silent: true });
}

function dance(style = 'conga') {
  const clipId = `dance-${style}`;
  playClip(DWARF_CLIPS[clipId] ? clipId : 'dance-conga');
}

function hatWave() {
  playClip('hatWave');
}

function monocleInspect() {
  playClip('monocleInspect');
}

function pocketWatch() {
  playClip('pocketWatch');
}

function readCode() {
  playClip('readCode');
}

function gavelVerdict() {
  playClip('gavelVerdict');
}

function objection() {
  if (animator && animator.info().clip.startsWith('walk-')) {
    playOverlay(null, 'objection');
    return;
  }
  playClip('objection');
}

function eureka() {
  playClip('eureka');
}

function courtBow() {
  playClip('courtBow');
}

function tossBriefcase(mode = 'auto') {
  if (reducedMotion.value || !animator) return;
  if (briefcaseDropped.value) {
    pickUpBriefcase();
    return;
  }
  const catches = mode === 'catch' ? true : mode === 'drop' ? false : Math.random() > 0.25;
  playClip(catches ? 'tossCatch' : 'tossDrop');
}

function dropBriefcase() {
  tossBriefcase('drop');
}

function pickUpBriefcase() {
  if (!animator) return;
  if (!briefcaseDropped.value) {
    animator.attachProp('briefcase', 'floor', { duration: 0 });
    briefcaseDropped.value = true;
  }
  playClip('pickup');
}

function onCardClick() {
  if (briefcaseDropped.value) {
    pickUpBriefcase();
    return;
  }
  celebrate();
}

function lookDemo() {
  if (reducedMotion.value) return;
  window.clearTimeout(lookDemoTimer);
  pointerX = 0.92;
  pointerY = -0.24;
  setMessage('Bacznie obserwuję każdy ruch kursora.', 2600);
  lookDemoTimer = window.setTimeout(() => {
    pointerX = -0.82;
    pointerY = 0.18;
    lookDemoTimer = window.setTimeout(() => {
      pointerX = 0;
      pointerY = 0;
    }, 1100);
  }, 1100);
}

function resetPose() {
  pointerX = 0;
  pointerY = 0;
  window.clearTimeout(messageTimer);
  window.clearTimeout(lookDemoTimer);
  message.value = DEFAULT_MESSAGE;
  talkingUntil = 0;
  animator?.reset();
  syncReactiveStatus();
  if (renderer && scene && camera && (paused.value || reducedMotion.value)) {
    renderer.render(scene, camera);
  }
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
  const rawDelta = Math.max(0, Math.min(0.1, (time - lastTime) / 1000 || 0));
  lastTime = time;
  elapsed += rawDelta;

  if (animator) {
    const prevClip = activeClip.value;
    animator.update(rawDelta, {
      pointerX,
      pointerY,
      talking: elapsed < talkingUntil,
    });
    syncReactiveStatus();
    if (activeClip.value !== prevClip && activeClip.value !== 'idle') {
      showClipMessage(activeClip.value);
    }
  }

  renderer.render(scene, camera);
  frame = requestAnimationFrame(animate);
}

function startLoop() {
  if (running || paused.value || reducedMotion.value || !visible || !renderer) return;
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
  const canvasEl = canvasRef.value;
  const hostEl = hostRef.value;
  if (!renderer || !camera || !canvasEl || !hostEl) return;
  const width = canvasEl.clientWidth || hostEl.clientWidth;
  const height = canvasEl.clientHeight || props.height;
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

watch(
  () => props.height,
  () => {
    requestAnimationFrame(resize);
  }
);

onMounted(async () => {
  if (typeof window !== 'undefined' && window.matchMedia) {
    reduceMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotion.value = reduceMotionQuery.matches;
  }
  if (navigator.connection?.saveData) reducedMotion.value = true;

  THREE = await import('three');
  if (!canvasRef.value || !hostRef.value) return;

  renderer = new THREE.WebGLRenderer({
    canvas: canvasRef.value,
    alpha: true,
    antialias: true,
    powerPreference: 'low-power',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(31, 1, 0.1, 20);
  camera.position.set(0, 1.32, 5.25);
  camera.lookAt(0, 1.18, 0);

  const gradientMap = createGradientMap(THREE);
  const palette = DWARF_VARIANTS[props.variant] || DWARF_VARIANTS.classic;
  rig = buildDwarf(THREE, gradientMap, palette);
  animator = createDwarfAnimator(THREE, rig, {
    clips: DWARF_CLIPS,
  });
  animator.setSpeed(playbackSpeed.value);
  scene.add(rig.root);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x312e81, 1.65));
  const keyLight = new THREE.DirectionalLight(0xfff4dd, 2.45);
  keyLight.position.set(2.5, 4.2, 3.6);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0x818cf8, 1.35);
  rimLight.position.set(-3, 2.2, -2.2);
  scene.add(rimLight);

  animator.update(0, { pointerX: 0, pointerY: 0, talking: false });
  syncReactiveStatus();
  resize();

  resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(hostRef.value);
  resizeObserver.observe(canvasRef.value);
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
    if (Array.isArray(object.material)) {
      object.material.forEach((material) => material.dispose?.());
    } else {
      object.material?.dispose?.();
    }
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
  hatWave,
  monocleInspect,
  pocketWatch,
  readCode,
  gavelVerdict,
  objection,
  eureka,
  courtBow,
  tossBriefcase,
  dropBriefcase,
  pickUpBriefcase,
  lookDemo,
  resetPose,
  playClip,
  enqueueClip,
  playSequence,
  playOverlay,
  setSpeed,
});
</script>

<template>
  <div
    ref="host"
    data-testid="dwarf-mascot"
    :data-briefcase-dropped="briefcaseDropped"
    :data-active-clip="activeClip"
    class="relative cursor-pointer overflow-hidden rounded-2xl border"
    :style="cardStyle"
    :title="`Kliknij krasnoludka-prawnika (${variantLabel})`"
    @click="onCardClick"
    @pointermove="onHoverMove"
  >
    <div class="relative mx-2 mt-2 h-20">
      <div
        class="absolute inset-x-0 bottom-0 rounded-xl border-2 px-3 py-2 text-[11px] font-semibold leading-snug"
        :style="bubbleStyle"
      >
        {{ message }}
        <button
          v-if="briefcaseDropped"
          type="button"
          data-testid="pickup-briefcase"
          class="mt-1 block rounded-lg px-2 py-1 text-[10px] font-bold text-white"
          :style="pickupButtonStyle"
          @click.stop="pickUpBriefcase"
        >
          Podnieś teczkę
        </button>
      </div>
      <span
        class="absolute bottom-0 left-5 h-3 w-3 translate-y-1/2 rotate-45 border-b-2 border-r-2"
        :style="bubbleTailStyle"
        aria-hidden="true"
      ></span>
    </div>

    <div class="relative">
      <canvas
        ref="canvas"
        class="block w-full"
        :style="canvasStyle"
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
          <path
            d="M6.5 4.5A1.5 1.5 0 018 6v8a1.5 1.5 0 01-3 0V6a1.5 1.5 0 011.5-1.5zm7 0A1.5 1.5 0 0115 6v8a1.5 1.5 0 01-3 0V6a1.5 1.5 0 011.5-1.5z"
          />
        </svg>
        <svg
          v-else
          xmlns="http://www.w3.org/2000/svg"
          class="h-3.5 w-3.5"
          viewBox="0 0 20 20"
          fill="currentColor"
          aria-hidden="true"
        >
          <path
            d="M6 4.5v11a1 1 0 001.55.83l8-5.5a1 1 0 000-1.66l-8-5.5A1 1 0 006 4.5z"
          />
        </svg>
      </button>
    </div>
  </div>
</template>
