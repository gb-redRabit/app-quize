<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, shallowRef, useTemplateRef, watch } from 'vue';
import { buildDwarf, createGradientMap, DWARF_VARIANTS } from './dwarfModel';
import { createDwarfAnimator } from './dwarfAnimator';
import { DWARF_CLIPS } from './dwarfAnimations';

const GREETING_MESSAGE = 'Czołem! Kodeks sam się nie przeczyta.';
const CELEBRATE_MESSAGE = 'Świetny wynik! Tak trzymaj.';
const MOTIVATE_MESSAGE = 'Nie poddawaj się! Jeszcze jedna próba.';
const DISCOURAGE_MESSAGE = 'I tym razem się nie udało. Odpocznij i wróć.';

const props = defineProps({
  variant: { type: String, default: 'cognac' },
  height: { type: Number, default: 176 },
  bubbleSide: { type: String, default: 'auto' },
  interactiveMenu: { type: Boolean, default: false },
  greetOnMount: { type: Boolean, default: true },
  greetMessage: { type: String, default: '' },
  muteBubbles: { type: Boolean, default: false },
  quality: { type: String, default: 'full' },
  seasonalHat: { type: Boolean, default: false },
  bowTie: { type: Boolean, default: false },
  soundEnabled: { type: Boolean, default: false },
});

const emit = defineEmits(['state-change', 'interact', 'bubble-action', 'ready']);

const variantLabel = computed(
  () => (DWARF_VARIANTS[props.variant] || DWARF_VARIANTS.classic).label
);

const hostRef = useTemplateRef('host');
const canvasRef = useTemplateRef('canvas');
const bubbleElRef = useTemplateRef('bubbleEl');

const message = shallowRef(GREETING_MESSAGE);
const bubbleVisible = shallowRef(false);
const bubbleAction = shallowRef(null);
const reducedMotion = shallowRef(false);
const motionOff = computed(() => reducedMotion.value || props.quality === 'static');
const briefcaseDropped = shallowRef(false);
const activeClip = shallowRef('idle');
const activeOverlay = shallowRef(null);
const queuedClips = shallowRef([]);
const playbackSpeed = shallowRef(1);

const hostW = shallowRef(260);
const hostH = shallowRef(176);
const bubbleH = shallowRef(58);
const resolvedSide = shallowRef('right');
const mouthX = shallowRef(130);
const mouthY = shallowRef(82);

const showBubble = computed(
  () => Boolean(message.value) && (bubbleVisible.value || briefcaseDropped.value)
);

const stageCardStyle = computed(() =>
  props.interactiveMenu
    ? {}
    : {
        borderColor: 'var(--border-bento)',
        backgroundColor: 'var(--bg-subtle)',
      }
);

const pickupButtonStyle = {
  backgroundColor: 'var(--accent)',
};

const canvasStyle = computed(() => ({
  height: `${props.height}px`,
}));

/** Geometria chmurki komiksowej oraz zakrzywionego ogonka wskazującego usta 3D. */
const comicLayout = computed(() => {
  const w = hostW.value || 260;
  const h = hostH.value || props.height || 176;
  const bh = bubbleH.value || 58;
  const side = resolvedSide.value;
  const mx = mouthX.value || w * 0.5;
  const my = mouthY.value || h * 0.45;
  // 1 jednostka świata 3D w pikselach (stałe pionowe FOV = 31°, dystans = 5.25).
  // Odległość chmurki liczymy zawsze od samej postaci (mx), a nie od krawędzi szerokiego kontenera!
  const unitPx = h * 0.343;
  const mouthCorner = Math.max(15, Math.round(unitPx * 0.25));
  const bodyClearLeft = Math.max(46, Math.round(unitPx * 0.78));
  const bodyClearRight = Math.max(42, Math.round(unitPx * 0.7));

  if (side === 'left') {
    const bw = 196;
    const edgeX = Math.round(mx - bodyClearLeft);
    const bx = edgeX - bw;
    const by = Math.round(Math.max(6, Math.min(h - bh - 10, my - bh * 0.92)));
    const tipX = Math.round(Math.max(edgeX + 18, mx - mouthCorner));
    const tipY = Math.round(Math.max(22, Math.min(h - 16, my + 2)));
    const baseY1 = Math.round(Math.max(by + 13, Math.min(by + bh - 24, by + bh - 26)));
    const baseY2 = Math.round(Math.min(by + bh - 9, baseY1 + 15));
    const ctrlX = Math.round(edgeX + (tipX - edgeX) * 0.48);
    const ctrlY = Math.round(baseY2 + (tipY - baseY2) * 0.22);

    return {
      side,
      boxStyle: {
        left: `${bx}px`,
        top: `${by}px`,
        width: `${bw}px`,
        transformOrigin: `${bw + (tipX - edgeX)}px ${tipY - by}px`,
      },
      fillPath: `M ${edgeX - 3} ${baseY1} L ${edgeX} ${baseY1} Q ${ctrlX + 3} ${ctrlY - 5} ${tipX} ${tipY} Q ${ctrlX - 4} ${ctrlY + 5} ${edgeX} ${baseY2} L ${edgeX - 3} ${baseY2} Z`,
      strokePath: `M ${edgeX - 0.5} ${baseY1} Q ${ctrlX + 3} ${ctrlY - 5} ${tipX} ${tipY} Q ${ctrlX - 4} ${ctrlY + 5} ${edgeX - 0.5} ${baseY2}`,
    };
  }

  if (side === 'top') {
    const bw = Math.min(210, Math.max(172, w - 16));
    const bx = Math.round(Math.max(8, Math.min(w - bw - 8, mx - bw * 0.35)));
    const by = -bh - 10;
    const tipX = Math.round(Math.min(w - 20, mx + mouthCorner));
    const tipY = Math.round(Math.max(26, Math.min(h - 22, my + 2)));
    const edgeY = by + bh;
    const baseX1 = Math.round(Math.max(bx + 20, Math.min(bx + bw - 34, tipX + 8)));
    const baseX2 = baseX1 + 17;
    const ctrlX = Math.round(baseX2 + 12);
    const ctrlY = Math.round(edgeY + (tipY - edgeY) * 0.52);

    return {
      side,
      boxStyle: {
        left: `${bx}px`,
        top: `${by}px`,
        width: `${bw}px`,
        transformOrigin: `${tipX - bx}px ${bh + (tipY - edgeY)}px`,
      },
      fillPath: `M ${baseX1} ${edgeY - 3} L ${baseX1} ${edgeY} Q ${ctrlX - 9} ${ctrlY} ${tipX} ${tipY} Q ${ctrlX + 4} ${ctrlY + 4} ${baseX2} ${edgeY} L ${baseX2} ${edgeY - 3} Z`,
      strokePath: `M ${baseX1} ${edgeY - 0.5} Q ${ctrlX - 9} ${ctrlY} ${tipX} ${tipY} Q ${ctrlX + 4} ${ctrlY + 4} ${baseX2} ${edgeY - 0.5}`,
    };
  }

  // Po prawej stronie postaci — tuż obok sylwetki krasnoludka, z krótkim komiksowym ogonkiem.
  const edgeX = Math.round(mx + bodyClearRight);
  const bw = 186;
  const bx = edgeX;
  const by = Math.round(Math.max(6, Math.min(h - bh - 12, my - bh * 0.92)));
  const tipX = Math.round(Math.min(edgeX - 18, mx + mouthCorner));
  const tipY = Math.round(Math.max(26, Math.min(h - 18, my + 2)));
  const baseY1 = Math.round(Math.max(by + 13, Math.min(by + bh - 24, by + bh - 26)));
  const baseY2 = Math.round(Math.min(by + bh - 9, baseY1 + 15));
  const ctrlX = Math.round(edgeX - (edgeX - tipX) * 0.48);
  const ctrlY = Math.round(baseY2 + (tipY - baseY2) * 0.22);

  return {
    side: 'right',
    boxStyle: {
      left: `${bx}px`,
      top: `${by}px`,
      width: `${bw}px`,
      transformOrigin: `${tipX - bx}px ${tipY - by}px`,
    },
    fillPath: `M ${edgeX + 3} ${baseY1} L ${edgeX} ${baseY1} Q ${ctrlX - 3} ${ctrlY - 5} ${tipX} ${tipY} Q ${ctrlX + 4} ${ctrlY + 5} ${edgeX} ${baseY2} L ${edgeX + 3} ${baseY2} Z`,
    strokePath: `M ${edgeX + 0.5} ${baseY1} Q ${ctrlX - 3} ${ctrlY - 5} ${tipX} ${tipY} Q ${ctrlX + 4} ${ctrlY + 5} ${edgeX + 0.5} ${baseY2}`,
  };
});

const bubbleBoxStyle = computed(() => ({
  ...comicLayout.value.boxStyle,
  backgroundColor: 'var(--bg-bento)',
  borderColor: 'var(--text-primary)',
  color: 'var(--text-primary)',
  boxShadow: '3px 4px 0 var(--accent-soft)',
}));

let THREE = null;
let renderer = null;
let scene = null;
let camera = null;
let rig = null;
let animator = null;
let mouthProjVec = null;
let resizeObserver = null;
let reduceMotionQuery = null;
let frame = 0;
let lastTime = 0;
let elapsed = 0;
let frameAccumulator = 0;
let audioCtx = null;
let running = false;
let visible = true;
let talkingUntil = 0;
let pointerX = 0;
let pointerY = 0;
let messageTimer = 0;
let lookDemoTimer = 0;
let lastEmittedKey = '';
let pendingReadyAction = null;
let suppressStepMessages = false;
let lastHoverWaveAt = -100;

function measureBubbleHeight() {
  const el = bubbleElRef.value;
  if (el && el.offsetHeight > 0) {
    bubbleH.value = el.offsetHeight;
  }
}

function resolveAutoBubbleSide() {
  if (props.bubbleSide !== 'auto') {
    resolvedSide.value = props.bubbleSide;
    return;
  }
  const hostEl = hostRef.value;
  if (!hostEl || typeof window === 'undefined') {
    resolvedSide.value = 'right';
    return;
  }
  const rect = hostEl.getBoundingClientRect();
  const freeLeft = rect.left;
  const freeRight = window.innerWidth - rect.right;
  if (freeLeft >= 200 && freeLeft > freeRight) {
    resolvedSide.value = 'left';
  } else if (rect.width >= 330 || freeRight >= 90) {
    resolvedSide.value = 'right';
  } else {
    resolvedSide.value = 'top';
  }
}

function updateMouthProjection() {
  if (!rig?.joints?.mouth || !camera || !mouthProjVec) return;
  rig.joints.mouth.getWorldPosition(mouthProjVec);
  mouthProjVec.project(camera);
  if (!Number.isFinite(mouthProjVec.x) || !Number.isFinite(mouthProjVec.y)) return;
  const nextX = (mouthProjVec.x + 1) * 0.5 * hostW.value;
  const nextY = (-mouthProjVec.y + 1) * 0.5 * hostH.value;
  if (Math.abs(nextX - mouthX.value) > 0.4) mouthX.value = nextX;
  if (Math.abs(nextY - mouthY.value) > 0.4) mouthY.value = nextY;
}

function setMessage(text, durationMs = 4500) {
  if (props.muteBubbles || !text) return;
  bubbleAction.value = null;
  message.value = text;
  bubbleVisible.value = true;
  resolveAutoBubbleSide();
  talkingUntil = elapsed + Math.min(3.2, Math.max(1.2, text.length * 0.04));
  nextTick(measureBubbleHeight);
  window.clearTimeout(messageTimer);
  messageTimer = window.setTimeout(() => {
    if (!briefcaseDropped.value) {
      bubbleVisible.value = false;
    }
  }, durationMs);
}

/** Dymek z opcjonalnym przyciskiem-akcją (np. „Powtórz błędy”). */
function say(text, { durationMs = 8000, action = null } = {}) {
  if (!text) return;
  setMessage(text, durationMs);
  if (action && action.label) {
    bubbleAction.value = { id: action.id, label: action.label };
    nextTick(measureBubbleHeight);
  }
}

function hideBubble() {
  window.clearTimeout(messageTimer);
  bubbleAction.value = null;
  if (!briefcaseDropped.value) {
    bubbleVisible.value = false;
  }
  talkingUntil = 0;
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

/** Krótkie, syntezowane dźwięki (domyślnie wyłączone w ustawieniach). */
function playCue(id) {
  if (!props.soundEnabled || typeof window === 'undefined') return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    audioCtx ||= new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    const cues = {
      gavelVerdict: [[180, 0.16]],
      pocketWatch: [[880, 0.05], [880, 0.05]],
      tossCatch: [[420, 0.12]],
      tossDrop: [[300, 0.16]],
      celebrate: [[523, 0.12], [659, 0.12]],
    };
    const notes = cues[id] || [[330, 0.045]];
    const start = audioCtx.currentTime;
    notes.forEach(([frequency, duration], index) => {
      const oscillator = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      const at = start + index * 0.09;
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(frequency, at);
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.035, at + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
      oscillator.connect(gain).connect(audioCtx.destination);
      oscillator.start(at);
      oscillator.stop(at + duration + 0.02);
    });
  } catch {
    // Audio zablokowane przez przeglądarkę — pomijamy.
  }
}

function showClipMessage(id, customMessage, customDuration) {
  if (props.muteBubbles) return;
  const clip = DWARF_CLIPS[id];  const text = customMessage ?? clip?.message;
  if (text) {
    setMessage(text, customDuration ?? clip?.messageDuration ?? 4200);
  }
}

function playClip(id, options = {}) {
  if (!DWARF_CLIPS[id]) return false;
  if (id === 'idle') {
    resetPose();
    return true;
  }
  if (motionOff.value) {
    if (!options.silent) showClipMessage(id, options.message, options.messageDuration);
    return false;
  }
  if (!animator) {
    pendingReadyAction = () => playClip(id, options);
    if (!options.silent) showClipMessage(id, options.message, options.messageDuration);
    return true;
  }

  suppressStepMessages = Boolean(options.silent);
  const needsBriefcaseInHand = id === 'tossCatch' || id === 'tossDrop';
  if (needsBriefcaseInHand && briefcaseDropped.value) {
    animator.sequence(['pickup', id], { force: Boolean(options.force ?? true) });
    if (!options.silent) showClipMessage('pickup');
    syncReactiveStatus();
    return true;
  }
  if (id === 'pickup' && !briefcaseDropped.value) {
    setMessage('Teczka jest bezpiecznie w dłoni!', 2600);
    return false;
  }
  const result = animator.play(id, {
    force: options.force ?? true,
    blendIn: options.blendIn,
    blendOut: options.blendOut,
    speed: options.speed,
    data: options.data,
  });
  if (result === true && !options.silent) {
    showClipMessage(id, options.message, options.messageDuration);
    playCue(id);
  }
  syncReactiveStatus();
  return result;
}

function enqueueClip(id, options = {}) {
  if (motionOff.value || !DWARF_CLIPS[id]) return false;
  if (!animator) {
    pendingReadyAction = () => enqueueClip(id, options);
    return true;
  }
  const wasIdle = animator.info().clip === 'idle';
  const res = animator.enqueue(id, options);
  if (wasIdle && !options.silent) {
    showClipMessage(id, options.message, options.messageDuration);
  }
  syncReactiveStatus();
  return res;
}

function playSequence(ids, options = {}) {
  if (motionOff.value || !Array.isArray(ids)) return false;
  const valid = ids.filter((id) => DWARF_CLIPS[id] && id !== 'idle');
  if (!valid.length) return false;
  if (!animator) {
    pendingReadyAction = () => playSequence(ids, options);
    if (!options.silent && options.message) {
      setMessage(options.message, options.messageDuration ?? 5200);
    }
    return true;
  }
  suppressStepMessages = Boolean(options.silent || options.message);
  const steps =
    briefcaseDropped.value && valid[0] !== 'pickup' ? ['pickup', ...valid] : valid;
  const ok = animator.sequence(steps, {
    force: options.force ?? true,
    blendIn: options.blendIn,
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
  if (motionOff.value) return false;
  if (!animator) {
    pendingReadyAction = () => playOverlay(baseId, overlayId, options);
    return true;
  }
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

function hoverGreet() {
  if (!animator || motionOff.value) return;
  if (elapsed - lastHoverWaveAt < 7.5) return;
  const info = animator.info();
  if (info.clip === 'idle' && !info.overlay && !showBubble.value) {
    lastHoverWaveAt = elapsed;
    animator.overlay('wave');
    syncReactiveStatus();
  }
}

function onHoverMove() {
  if (props.interactiveMenu) return;
  hoverGreet();
}

function onWindowPointerMove(event) {
  const rect = hostRef.value?.getBoundingClientRect();
  if (!rect) return;
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  // Miękka krzywa tanh — oczy i głowa płynnie śledzą kursor w całym oknie bez twardego zderzenia z limitem.
  pointerX = Math.tanh((event.clientX - centerX) / 460);
  pointerY = Math.tanh((event.clientY - centerY) / 360);
}

function resetLook() {
  pointerX = 0;
  pointerY = 0;
}

function celebrate() {
  playClip('celebrate', { message: CELEBRATE_MESSAGE, messageDuration: 5500 });
}

function wave() {
  const clip = animator?.info().clip || 'idle';
  // Marsz sceniczny trzeba najpierw zakończyć — inaczej nogi chodzą w miejscu pod nakładką.
  if (animator && clip !== 'idle' && !clip.startsWith('stage-walk-')) {
    playOverlay(null, 'wave');
    return;
  }
  playClip('wave');
}

function motivate() {
  playClip('motivate', { message: MOTIVATE_MESSAGE, messageDuration: 5500 });
}

function discourage() {
  playClip('discourage', { message: DISCOURAGE_MESSAGE, messageDuration: 5500 });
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

/** Ciągły marsz sceniczny (wejście zza krawędzi / wyjście za krawędź) bez ślizgania stóp. */
function startStageWalk(direction = 'left', { immediate = false } = {}) {
  const clipId = direction === 'right' ? 'stage-walk-right' : 'stage-walk-left';
  if (!animator && !motionOff.value) {
    pendingReadyAction = () => startStageWalk(direction, { immediate });
    return true;
  }
  if (briefcaseDropped.value && animator) {
    animator.attachProp('briefcase', 'gripL', { duration: 0.12 });
    briefcaseDropped.value = false;
  }
  return playClip(clipId, {
    silent: true,
    force: true,
    blendIn: immediate ? 0.04 : 0.22,
  });
}

/** Kończy marsz sceniczny, jeśli nadal trwa (po dojściu na miejsce). */
function stopLocomotion() {
  if (!animator) return;
  const clip = animator.info().clip;
  if (!clip?.startsWith('stage-walk-')) return;
  animator.play('idle', { force: true, blendIn: 0.24 });
  syncReactiveStatus();
}

/** Naturalna poza słuchania, gdy użytkownik otwiera menu interakcji nad krasnoludkiem. */
function setAttentive(active) {
  if (motionOff.value) return;
  if (!animator) {
    pendingReadyAction = () => setAttentive(active);
    return;
  }
  const info = animator.info();
  if (active) {
    if (!info.locked && (info.clip === 'idle' || info.clip === 'wave')) {
      playClip('attentive', { silent: true, force: false, blendIn: 0.26 });
    }
  } else if (info.clip === 'attentive') {
    animator.play('idle', { force: true, blendIn: 0.3 });
    syncReactiveStatus();
  }
}

function peekObjection(customMessage) {
  playClip('peekObjection', { message: customMessage });
}

function peekWatch(customMessage) {
  playClip('peekWatch', { message: customMessage });
}

function peekStreak(customMessage) {
  playClip('peekStreak', { message: customMessage });
}

function isBriefcaseDropped() {
  return briefcaseDropped.value;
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

function sleep() {
  playClip('sleep', { silent: true, force: false, blendIn: 0.6 });
}

function wakeUp(options = {}) {
  playClip('wakeUp', { silent: Boolean(options.silent), blendIn: 0.14 });
}

function tossBriefcase(mode = 'auto') {
  if (motionOff.value || !animator) return;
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
  if (props.interactiveMenu) {
    emit('interact');
    return;
  }
  if (briefcaseDropped.value) {
    pickUpBriefcase();
    return;
  }
  celebrate();
}

function lookDemo() {
  if (motionOff.value) return;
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
  window.clearTimeout(lookDemoTimer);
  animator?.reset();
  syncReactiveStatus();
  hideBubble();
  updateMouthProjection();
  if (renderer && scene && camera && motionOff.value) {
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

  // Tryb oszczędny: renderujemy ~30 FPS, ale animacja dostaje pełny, skumulowany czas.
  const minStep = props.quality === 'eco' ? 1 / 30 : 0;
  if (minStep > 0) {
    frameAccumulator += rawDelta;
    if (frameAccumulator < minStep) {
      frame = requestAnimationFrame(animate);
      return;
    }
  }
  const step = minStep > 0 ? frameAccumulator : rawDelta;
  frameAccumulator = 0;
  elapsed += step;

  if (animator) {
    const prevClip = activeClip.value;
    animator.update(step, {
      pointerX,
      pointerY,
      talking: showBubble.value && elapsed < talkingUntil,
    });
    syncReactiveStatus();
    if (activeClip.value !== prevClip && activeClip.value !== 'idle') {
      if (!suppressStepMessages) {
        showClipMessage(activeClip.value);
      }
    } else if (activeClip.value === 'idle' && prevClip !== 'idle') {
      suppressStepMessages = false;
    }
    if (showBubble.value) {
      updateMouthProjection();
    }
  }

  renderer.render(scene, camera);
  frame = requestAnimationFrame(animate);
}

function startLoop() {
  if (running || motionOff.value || !visible || !renderer) return;
  running = true;
  lastTime = performance.now();
  frame = requestAnimationFrame(animate);
}

function stopLoop() {
  running = false;
  cancelAnimationFrame(frame);
}

function pauseRendering() {
  stopLoop();
}

function resumeRendering() {
  if (motionOff.value) return;
  startLoop();
}

function resize() {
  const canvasEl = canvasRef.value;
  const hostEl = hostRef.value;
  if (!hostEl) return;
  const width = canvasEl?.clientWidth || hostEl.clientWidth;
  const height = canvasEl?.clientHeight || props.height;
  if (width > 0) hostW.value = width;
  if (height > 0) hostH.value = height;
  resolveAutoBubbleSide();
  measureBubbleHeight();
  if (!renderer || !camera || !width || !height) return;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  updateMouthProjection();
  renderer.render(scene, camera);
}

function onVisibilityChange() {
  visible = !document.hidden;
  if (visible) startLoop();
  else stopLoop();
}

watch(
  () => [props.height, props.bubbleSide],
  () => {
    requestAnimationFrame(resize);
  }
);

/**
 * Czeka na wolną klatkę, żeby import `three` (736 KB) i inicjalizacja WebGL
 * nie konkurowały z pierwszym renderem pulpitu. `timeout` gwarantuje start
 * także na zajętej stronie.
 */
function waitForIdleFrame(maxDelayMs = 1200) {
  return new Promise((resolve) => {
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(() => resolve(), { timeout: maxDelayMs });
      return;
    }
    setTimeout(resolve, Math.min(300, maxDelayMs));
  });
}

onMounted(async () => {
  if (typeof window !== 'undefined' && window.matchMedia) {
    reduceMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotion.value = reduceMotionQuery.matches;
  }
  if (navigator.connection?.saveData) reducedMotion.value = true;

  await waitForIdleFrame();
  THREE = await import('three');
  if (!canvasRef.value || !hostRef.value) return;
  mouthProjVec = new THREE.Vector3();

  renderer = new THREE.WebGLRenderer({
    canvas: canvasRef.value,
    alpha: true,
    antialias: true,
    powerPreference: 'low-power',
  });
  const dprCap = props.quality === 'eco' ? 1.25 : 1.75;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(31, 1, 0.1, 20);
  camera.position.set(0, 1.32, 5.25);
  camera.lookAt(0, 1.18, 0);

  const gradientMap = createGradientMap(THREE);
  const palette = DWARF_VARIANTS[props.variant] || DWARF_VARIANTS.classic;
  rig = buildDwarf(THREE, gradientMap, palette, {
    seasonalHat: props.seasonalHat,
    bowTie: props.bowTie,
  });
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
  if (pendingReadyAction) {
    const action = pendingReadyAction;
    pendingReadyAction = null;
    action();
    animator.update(0, { pointerX: 0, pointerY: 0, talking: false });
  }
  syncReactiveStatus();
  resize();
  emit('ready');

  // Krótkie komiksowe powitanie przy otwarciu, po którym chmurka znika i nie zasłania sceny.
  if (props.greetOnMount && !bubbleVisible.value) {
    setMessage(props.greetMessage || GREETING_MESSAGE, 3600);
  }

  resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(hostRef.value);
  resizeObserver.observe(canvasRef.value);
  document.addEventListener('visibilitychange', onVisibilityChange);
  document.addEventListener('mouseleave', resetLook);
  window.addEventListener('pointermove', onWindowPointerMove);
  window.addEventListener('blur', resetLook);
  window.addEventListener('resize', resolveAutoBubbleSide);
  if (!props.interactiveMenu) {
    window.addEventListener('quiz-completed', onQuizCompleted);
  }

  if (motionOff.value) renderer.render(scene, camera);
  else startLoop();
});

onBeforeUnmount(() => {
  stopLoop();
  window.clearTimeout(messageTimer);
  window.clearTimeout(lookDemoTimer);
  window.removeEventListener('quiz-completed', onQuizCompleted);
  window.removeEventListener('resize', resolveAutoBubbleSide);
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
  startStageWalk,
  stopLocomotion,
  setAttentive,
  hoverGreet,
  dance,
  hatWave,
  monocleInspect,
  pocketWatch,
  readCode,
  gavelVerdict,
  objection,
  peekObjection,
  peekWatch,
  peekStreak,
  eureka,
  courtBow,
  sleep,
  wakeUp,
  tossBriefcase,
  dropBriefcase,
  pickUpBriefcase,
  isBriefcaseDropped,
  lookDemo,
  resetPose,
  hideBubble,
  say,
  pauseRendering,
  resumeRendering,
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
    :data-bubble-side="comicLayout.side"
    :data-variant="variant"
    :class="[
      'relative cursor-pointer overflow-visible select-none',
      interactiveMenu ? 'pointer-events-none' : 'pointer-events-auto',
    ]"
    :title="`Kliknij krasnoludka-prawnika (${variantLabel})`"
    @click="onCardClick"
    @pointermove="onHoverMove"
  >
    <!-- Scena 3D — przezroczysta w pływającym towarzyszu, w ramce w studiu admina -->
    <div
      :class="['relative', interactiveMenu ? '' : 'overflow-hidden rounded-2xl border']"
      :style="stageCardStyle"
    >
      <canvas
        ref="canvas"
        class="pointer-events-none block w-full"
        :style="canvasStyle"
        aria-hidden="true"
      ></canvas>
    </div>

    <!-- Komiksowy dymek pojawiający się obok postaci z ogonkiem wychodzącym prosto od ust -->
    <Transition name="comic-pop">
      <div
        v-if="showBubble"
        data-testid="mascot-speech-bubble"
        class="pointer-events-none absolute inset-0 z-30 overflow-visible"
        role="status"
        aria-live="polite"
      >
        <div
          ref="bubbleEl"
          class="pointer-events-auto absolute rounded-[20px] border-2 px-3.5 py-2.5 text-[11.5px] font-bold leading-snug"
          :style="bubbleBoxStyle"
          @click.stop
        >
          <span class="whitespace-pre-line">{{ message }}</span>
          <button
            v-if="bubbleAction"
            type="button"
            data-testid="mascot-bubble-action"
            class="mt-1.5 block rounded-lg px-2.5 py-1 text-[10px] font-bold text-white transition-opacity hover:opacity-90"
            :style="pickupButtonStyle"
            @click.stop="emit('bubble-action', bubbleAction.id)"
          >
            {{ bubbleAction.label }}
          </button>
          <button
            v-if="briefcaseDropped"
            type="button"
            data-testid="pickup-briefcase"
            class="mt-1.5 block rounded-lg px-2.5 py-1 text-[10px] font-bold text-white transition-opacity hover:opacity-90"
            :style="pickupButtonStyle"
            @click.stop="pickUpBriefcase"
          >
            Podnieś teczkę
          </button>
        </div>

        <svg
          class="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          aria-hidden="true"
        >
          <path :d="comicLayout.fillPath" style="fill: var(--bg-bento)" />
          <path
            :d="comicLayout.strokePath"
            fill="none"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            style="stroke: var(--text-primary)"
          />
        </svg>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.comic-pop-enter-active {
  transition:
    opacity 0.18s ease-out,
    transform 0.22s cubic-bezier(0.22, 1.35, 0.36, 1);
}

.comic-pop-leave-active {
  transition:
    opacity 0.16s ease-in,
    transform 0.16s ease-in;
}

.comic-pop-enter-from,
.comic-pop-leave-to {
  opacity: 0;
  transform: scale(0.88);
}
</style>
