<template>
  <div
    ref="host"
    data-testid="dwarf-mascot"
    class="relative cursor-pointer overflow-hidden rounded-2xl border"
    style="border-color: var(--border-bento); background-color: var(--bg-subtle)"
    title="Kliknij krasnoludka-prawnika"
    @click="celebrate"
    @pointermove="onPointerMove"
    @pointerleave="onPointerLeave"
  >
    <canvas ref="canvas" class="block h-36 w-full" aria-hidden="true"></canvas>

    <div
      class="border-t px-3 py-2 text-[11px] font-medium leading-snug"
      style="border-color: var(--border-bento); color: var(--text-muted)"
    >
      {{ message }}
    </div>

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
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue';

const DEFAULT_MESSAGE = 'Powodzenia! Kodeks sam się nie przeczyta.';
const CELEBRATE_MESSAGE = 'Świetny wynik! Tak trzymaj.';
const ENCOURAGE_MESSAGE = 'Spokojnie — następny raz będzie lepiej.';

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
let bookGroup = null;
let eyeLeft = null;
let eyeRight = null;
let resizeObserver = null;
let reduceMotionQuery = null;
let frame = 0;
let lastTime = 0;
let elapsed = 0;
let running = false;
let visible = true;
let celebrating = 0;
let waving = 0;
let discouraged = 0;
let pointerX = 0;
let pointerY = 0;
let messageTimer = 0;

function toonMaterial(color, gradientMap) {
  return new THREE.MeshToonMaterial({ color, gradientMap });
}

function makeGradientMap() {
  const steps = new Uint8Array([70, 140, 210, 255]);
  const texture = new THREE.DataTexture(steps, steps.length, 1, THREE.RedFormat);
  texture.needsUpdate = true;
  return texture;
}

function addMesh(parent, geometry, material, position = {}, scale = {}) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(position.x || 0, position.y || 0, position.z || 0);
  if (scale.x || scale.y || scale.z) {
    mesh.scale.set(scale.x || 1, scale.y || 1, scale.z || 1);
  }
  parent.add(mesh);
  return mesh;
}

function buildDwarf(gradientMap) {
  const skin = toonMaterial(0xf0c29a, gradientMap);
  const skinDark = toonMaterial(0xdba57c, gradientMap);
  const robe = toonMaterial(0x312e81, gradientMap);
  const robeLight = toonMaterial(0x4338ca, gradientMap);
  const gold = toonMaterial(0xf59e0b, gradientMap);
  const beard = toonMaterial(0x7c4a2d, gradientMap);
  const beardDark = toonMaterial(0x5b3520, gradientMap);
  const bookCover = toonMaterial(0x7f1d1d, gradientMap);
  const bookPages = toonMaterial(0xf8f1dd, gradientMap);
  const black = new THREE.MeshBasicMaterial({ color: 0x1f2937 });

  const group = new THREE.Group();

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.56, 24),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.18 })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, 0.01, 0.28);
  group.add(shadow);

  // Robe / body
  addMesh(group, new THREE.CylinderGeometry(0.34, 0.62, 1.22, 10), robe, { y: 0.64 });
  addMesh(group, new THREE.TorusGeometry(0.56, 0.035, 8, 24), gold, {
    y: 0.06,
  }).rotation.x = Math.PI / 2;
  addMesh(group, new THREE.CylinderGeometry(0.37, 0.37, 0.08, 10), gold, { y: 0.7 });
  addMesh(group, new THREE.CylinderGeometry(0.24, 0.36, 0.22, 10), robeLight, {
    y: 1.18,
  });
  // Prosta toga z lamówką — czytelny akcent prawniczy z przodu.
  addMesh(group, new THREE.BoxGeometry(0.24, 0.82, 0.04), robeLight, {
    y: 0.68,
    z: 0.52,
  });
  addMesh(group, new THREE.BoxGeometry(0.05, 0.82, 0.05), gold, {
    x: 0.14,
    y: 0.68,
    z: 0.54,
  });

  // Feet
  addMesh(group, new THREE.SphereGeometry(0.18, 12, 8), beardDark, {
    x: -0.28,
    y: 0.08,
    z: 0.42,
  }, { x: 1, y: 0.55, z: 1.45 });
  addMesh(group, new THREE.SphereGeometry(0.18, 12, 8), beardDark, {
    x: 0.28,
    y: 0.08,
    z: 0.42,
  }, { x: 1, y: 0.55, z: 1.45 });

  // Arms
  armLeft = new THREE.Group();
  armLeft.position.set(-0.52, 1.3, 0.48);
  armLeft.rotation.z = 0.18;
  group.add(armLeft);
  addMesh(armLeft, new THREE.CylinderGeometry(0.09, 0.11, 0.66, 8), robe, {
    y: -0.33,
  });
  addMesh(armLeft, new THREE.SphereGeometry(0.13, 10, 8), skin, { y: -0.68 });

  armRight = new THREE.Group();
  armRight.position.set(0.52, 1.3, 0.48);
  armRight.rotation.z = -0.18;
  group.add(armRight);
  addMesh(armRight, new THREE.CylinderGeometry(0.09, 0.11, 0.66, 8), robe, {
    y: -0.33,
  });
  addMesh(armRight, new THREE.SphereGeometry(0.13, 10, 8), skin, { y: -0.68 });

  // Law book in the left hand
  bookGroup = new THREE.Group();
  bookGroup.position.set(0, -0.76, 0.18);
  bookGroup.rotation.set(-0.45, -0.35, 0.12);
  armLeft.add(bookGroup);
  addMesh(bookGroup, new THREE.BoxGeometry(0.42, 0.07, 0.32), bookCover);
  addMesh(bookGroup, new THREE.BoxGeometry(0.38, 0.05, 0.28), bookPages, {
    y: 0.028,
  });
  addMesh(bookGroup, new THREE.BoxGeometry(0.05, 0.08, 0.3), gold, {
    x: 0.19,
  });
  addMesh(bookGroup, new THREE.BoxGeometry(0.16, 0.02, 0.02), gold, {
    y: 0.05,
    z: 0.17,
  });

  // Head with glasses, beard and hair
  headGroup = new THREE.Group();
  headGroup.position.set(0, 1.64, 0);
  group.add(headGroup);

  addMesh(headGroup, new THREE.SphereGeometry(0.46, 18, 14), skin);
  addMesh(headGroup, new THREE.SphereGeometry(0.12, 10, 8), skinDark, {
    y: -0.01,
    z: 0.43,
  });
  addMesh(headGroup, new THREE.SphereGeometry(0.46, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), beard, {
    y: 0.05,
    z: -0.03,
  }, { y: 0.55, z: 1.02 });

  // Ears
  addMesh(headGroup, new THREE.SphereGeometry(0.13, 10, 8), skinDark, {
    x: -0.45,
    y: 0,
    z: 0,
  }, { x: 0.5, y: 1, z: 0.7 });
  addMesh(headGroup, new THREE.SphereGeometry(0.13, 10, 8), skinDark, {
    x: 0.45,
    y: 0,
    z: 0,
  }, { x: 0.5, y: 1, z: 0.7 });

  // Beard + moustache
  addMesh(headGroup, new THREE.ConeGeometry(0.4, 0.64, 10), beard, {
    y: -0.34,
    z: 0.12,
  }).rotation.z = Math.PI;
  addMesh(headGroup, new THREE.SphereGeometry(0.12, 10, 8), beardDark, {
    x: -0.14,
    y: -0.14,
    z: 0.34,
  }, { x: 1.15, y: 0.45, z: 0.7 });
  addMesh(headGroup, new THREE.SphereGeometry(0.12, 10, 8), beardDark, {
    x: 0.14,
    y: -0.14,
    z: 0.34,
  }, { x: 1.15, y: 0.45, z: 0.7 });

  // Glasses + eyes + eyebrows
  const ringGeometry = new THREE.TorusGeometry(0.13, 0.024, 8, 18);
  addMesh(headGroup, ringGeometry, gold, { x: -0.18, y: 0.1, z: 0.4 });
  addMesh(headGroup, ringGeometry, gold, { x: 0.18, y: 0.1, z: 0.4 });
  addMesh(headGroup, new THREE.BoxGeometry(0.14, 0.025, 0.025), gold, {
    y: 0.1,
    z: 0.4,
  });
  eyeLeft = addMesh(headGroup, new THREE.SphereGeometry(0.055, 8, 6), black, {
    x: -0.18,
    y: 0.1,
    z: 0.42,
  });
  eyeRight = addMesh(headGroup, new THREE.SphereGeometry(0.055, 8, 6), black, {
    x: 0.18,
    y: 0.1,
    z: 0.42,
  });
  addMesh(headGroup, new THREE.BoxGeometry(0.16, 0.035, 0.04), beard, {
    x: -0.18,
    y: 0.27,
    z: 0.39,
  }).rotation.z = -0.12;
  addMesh(headGroup, new THREE.BoxGeometry(0.16, 0.035, 0.04), beard, {
    x: 0.18,
    y: 0.27,
    z: 0.39,
  }).rotation.z = 0.12;

  // Tiny scales-of-justice pin
  addMesh(group, new THREE.BoxGeometry(0.03, 0.16, 0.03), gold, {
    y: 1.0,
    z: 0.57,
  });
  addMesh(group, new THREE.BoxGeometry(0.18, 0.03, 0.03), gold, {
    y: 1.07,
    z: 0.57,
  });

  return group;
}

function onPointerMove(event) {
  const rect = host.value?.getBoundingClientRect();
  if (!rect) return;
  pointerX = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointerY = ((event.clientY - rect.top) / rect.height) * 2 - 1;
  waving = Math.max(waving, 0.7);
}

function onPointerLeave() {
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

function onQuizCompleted(event) {
  const detail = event?.detail || {};
  const total = Number(detail.total) || 0;
  const score = Number(detail.score) || 0;
  const ratio = total > 0 ? score / total : 0;

  if (ratio < 0.6) {
    discouraged = 1.8;
    message.value = ENCOURAGE_MESSAGE;
  } else {
    celebrate();
    return;
  }

  window.clearTimeout(messageTimer);
  messageTimer = window.setTimeout(() => {
    message.value = DEFAULT_MESSAGE;
  }, 6000);
}

function animate(time) {
  if (!running) return;
  const delta = Math.min(0.05, (time - lastTime) / 1000 || 0);
  lastTime = time;
  elapsed += delta;

  celebrating = Math.max(0, celebrating - delta);
  waving = Math.max(0, waving - delta);
  discouraged = Math.max(0, discouraged - delta);

  const breathe = Math.sin(elapsed * 2.1);
  const jump = celebrating > 0 ? Math.abs(Math.sin(elapsed * 9)) * 0.11 : 0;
  root.position.y = jump;
  root.scale.y = 1 + breathe * 0.006;

  headGroup.position.y = 1.64 + breathe * 0.012;
  headGroup.rotation.y += (pointerX * 0.28 - headGroup.rotation.y) * 0.08;
  headGroup.rotation.x += (-pointerY * 0.12 - headGroup.rotation.x) * 0.08;
  headGroup.rotation.z = discouraged > 0 ? Math.sin(elapsed * 16) * 0.09 : 0;

  const armRightTarget = celebrating > 0 ? -2.45 : waving > 0 ? -1.7 : -0.22;
  const armLeftTarget = celebrating > 0 ? 2.45 : 0.22;
  armRight.rotation.z += (armRightTarget - armRight.rotation.z) * 0.12;
  armLeft.rotation.z += (armLeftTarget - armLeft.rotation.z) * 0.12;

  bookGroup.rotation.x = -0.25 + Math.sin(elapsed * 1.3) * 0.025;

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
  camera.position.set(0, 1.25, 4.6);
  camera.lookAt(0, 1.05, 0);

  const gradientMap = makeGradientMap();
  root = buildDwarf(gradientMap);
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
  window.addEventListener('quiz-completed', onQuizCompleted);

  if (reducedMotion.value) renderer.render(scene, camera);
  else startLoop();
});

onBeforeUnmount(() => {
  stopLoop();
  window.clearTimeout(messageTimer);
  window.removeEventListener('quiz-completed', onQuizCompleted);
  document.removeEventListener('visibilitychange', onVisibilityChange);
  resizeObserver?.disconnect();
  renderer?.dispose();
  scene?.traverse((object) => {
    object.geometry?.dispose?.();
    if (Array.isArray(object.material)) object.material.forEach((material) => material.dispose?.());
    else object.material?.dispose?.();
  });
});

defineExpose({ celebrate });
</script>
