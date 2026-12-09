/**
 * Animator krasnoludka: klipy klatkowe (monotoniczna interpolacja sześcienna,
 * bez przestrzeleń), płynne przejścia między klipami, kolejka i sekwencje,
 * warstwa nakładki (np. chód + machanie), IK rąk i nóg, przepinanie
 * rekwizytów między socketami, lot rzucanych przedmiotów, sprężyny wtórne,
 * łańcuszki i efekty cząsteczkowe.
 *
 * Nie zależy od Vue ani od WebGL — da się go testować w Node.
 */
import { RIG_DIMENSIONS } from './dwarfModel.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

/** Kanały domyślnie różne od zera. */
const CHANNEL_DEFAULTS = { look: 1 };
export const channelDefault = (name) => CHANNEL_DEFAULTS[name] ?? 0;

/** Maski kanałów dla warstwy nakładki. */
export const MASKS = {
  armR: ['armR.', 'foreR.', 'handR.', 'gripR', 'pointR', 'ikR', 'thumbR'],
  armL: ['armL.', 'foreL.', 'handL.', 'gripL', 'pointL', 'ikL', 'thumbL'],
  face: ['eye', 'lid', 'brow', 'mouth', 'must', 'look', 'smile'],
  head: ['neck.', 'head.'],
};
MASKS.upperR = [...MASKS.armR, ...MASKS.face, ...MASKS.head];
MASKS.upper = [...MASKS.armR, ...MASKS.armL, ...MASKS.face, ...MASKS.head, 'spine.'];

// ---------------------------------------------------------------------------
// Kompilacja klipów

/**
 * Klip:
 * {
 *   id, label, category, description, duration, loop,
 *   keys: [[t, {kanał: wartość}], ...]   // brakujący kanał = interpolacja z sąsiadów
 *   procedural(t, pose, ctx),            // dodatki proceduralne (machanie, cykl chodu)
 *   events: [{ t, type, ... }],          // attach / show / throw / fx / say / state
 *   ik: { R: [{ from, to, target, pole, effector }], L: [...] },
 *   lock, look, mask, message, blendIn, blendOut
 * }
 * Na początku i końcu klipu każdy kanał wraca do wartości spoczynkowej,
 * chyba że klip jest zapętlony albo ma `holdStart`/`holdEnd`.
 */
export function compileClip(clip) {
  if (clip.compiled) return clip;
  const duration = clip.duration;
  const keys = (clip.keys || []).map(([t, pose]) => [t, pose || {}]);
  const names = new Set();
  for (const [, pose] of keys) for (const name of Object.keys(pose)) names.add(name);

  const tracks = {};
  for (const name of names) {
    const points = [];
    for (const [t, pose] of keys) {
      if (name in pose) points.push([t, pose[name]]);
    }
    points.sort((a, b) => a[0] - b[0]);
    const def = channelDefault(name);
    if (!clip.holdStart && points[0][0] > 0) points.unshift([0, def]);
    if (!clip.holdEnd && points[points.length - 1][0] < duration) {
      points.push([duration, clip.loop ? points[0][1] : def]);
    }
    tracks[name] = buildTrack(points);
  }
  clip.compiled = { tracks, names: [...names] };
  clip.events = [...(clip.events || [])].sort((a, b) => a.t - b.t);
  return clip;
}

/** Monotoniczna interpolacja Hermite'a (Fritsch–Carlson): bez przestrzeleń i drgań. */
function buildTrack(points) {
  const n = points.length;
  const t = points.map((p) => p[0]);
  const v = points.map((p) => p[1]);
  const m = new Array(n).fill(0);
  const d = [];
  for (let i = 0; i < n - 1; i += 1) {
    const dt = t[i + 1] - t[i];
    d.push(dt > 1e-6 ? (v[i + 1] - v[i]) / dt : 0);
  }
  for (let i = 1; i < n - 1; i += 1) {
    const a = d[i - 1];
    const b = d[i];
    if (a === 0 || b === 0 || Math.sign(a) !== Math.sign(b)) m[i] = 0;
    else {
      const w1 = 2 * (t[i + 1] - t[i]) + (t[i] - t[i - 1]);
      const w2 = t[i + 1] - t[i] + 2 * (t[i] - t[i - 1]);
      m[i] = (w1 + w2) / (w1 / a + w2 / b);
    }
  }
  return { t, v, m };
}

function sampleTrack(track, time) {
  const { t, v, m } = track;
  const n = t.length;
  if (n === 1 || time <= t[0]) return v[0];
  if (time >= t[n - 1]) return v[n - 1];
  let i = 0;
  while (i < n - 2 && time > t[i + 1]) i += 1;
  const h = t[i + 1] - t[i];
  if (h <= 1e-6) return v[i + 1];
  const s = (time - t[i]) / h;
  const s2 = s * s;
  const s3 = s2 * s;
  return (
    (2 * s3 - 3 * s2 + 1) * v[i] +
    (s3 - 2 * s2 + s) * h * m[i] +
    (-2 * s3 + 3 * s2) * v[i + 1] +
    (s3 - s2) * h * m[i + 1]
  );
}

export function sampleClip(clip, time, ctx = {}) {
  compileClip(clip);
  const pose = {};
  const local = clip.loop ? ((time % clip.duration) + clip.duration) % clip.duration : time;
  for (const name of clip.compiled.names) pose[name] = sampleTrack(clip.compiled.tracks[name], local);
  if (clip.procedural) clip.procedural(local, pose, { ...ctx, duration: clip.duration, raw: time });
  return pose;
}

// ---------------------------------------------------------------------------
// Animator

export function createDwarfAnimator(THREE, rig, options = {}) {
  const clips = options.clips || {};
  const onEvent = options.onEvent || (() => {});
  const { root, joints, sockets, props, propParts, homes, offsets, chains, fx } = rig;
  for (const clip of Object.values(clips)) compileClip(clip);

  // Tymczasowe obiekty matematyczne.
  const V = () => new THREE.Vector3();
  const Q = () => new THREE.Quaternion();
  const tmpV1 = V();
  const tmpV2 = V();
  const tmpV3 = V();
  const tmpV4 = V();
  const tmpQ1 = Q();
  const tmpQ2 = Q();
  const tmpM = new THREE.Matrix4();
  const tmpM2 = new THREE.Matrix4();
  const UP = new THREE.Vector3(0, 1, 0);

  // Spoczynkowe pozycje kostek w przestrzeni `body`.
  root.updateMatrixWorld(true);
  const ankleRest = {};
  for (const S of ['L', 'R']) {
    const p = joints[`foot${S}`].getWorldPosition(V());
    ankleRest[S] = joints.body.worldToLocal(p);
  }

  const state = {
    time: 0,
    base: null,
    overlay: null,
    queue: [],
    sequence: null,
    lastPose: {},
    pointer: { x: 0, y: 0, sx: 0, sy: 0 },
    talking: false,
    blink: { next: 2.2, start: -10 },
    autoGrip: { L: 0.82, R: 0 },
    springs: {},
    props: {},
    particles: [],
    bulbUntil: -1,
    sweatUntil: -1,
    speed: 1,
    frozen: false,
  };

  for (const name of Object.keys(props)) {
    state.props[name] = {
      parent: homes[name],
      settle: null,
      flight: null,
      hang: name === 'briefcase' ? { quat: null } : null,
    };
  }

  // ------------------------------------------------------------------ warstwy
  function makeLayer(id, opts = {}) {
    const clip = clips[id];
    if (!clip) return null;
    return {
      id,
      clip,
      time: 0,
      age: 0,
      speed: opts.speed ?? 1,
      blendIn: opts.blendIn ?? clip.blendIn ?? 0.35,
      blendOut: opts.blendOut ?? clip.blendOut ?? 0.35,
      from: { ...state.lastPose },
      data: opts.data || {},
      eventIndex: 0,
      onEnd: opts.onEnd,
      endedAt: null,
    };
  }

  function currentLocked() {
    const base = state.base;
    if (!base || !base.clip.lock) return false;
    return base.time < base.clip.duration;
  }

  function play(id, opts = {}) {
    if (!clips[id]) return false;
    if (!opts.force && currentLocked()) {
      state.queue.push({ id, opts });
      return 'queued';
    }
    if (opts.force) restorePropsIfInterrupted();
    state.sequence = opts.keepSequence ? state.sequence : null;
    state.base = makeLayer(id, opts);
    if (!opts.keepOverlay) state.overlay = null;
    return true;
  }

  function enqueue(id, opts = {}) {
    if (!clips[id]) return false;
    if (!state.base || state.base.id === 'idle') return play(id, opts);
    state.queue.push({ id, opts });
    return 'queued';
  }

  function sequence(ids, opts = {}) {
    const list = ids.filter((id) => clips[id]);
    if (!list.length) return false;
    state.queue = list.slice(1).map((id) => ({ id, opts: { keepSequence: true } }));
    play(list[0], { ...opts, force: opts.force, keepSequence: true });
    state.sequence = { ids: list, loop: Boolean(opts.loop) };
    return true;
  }

  function overlay(id, opts = {}) {
    if (!clips[id]) return false;
    state.overlay = makeLayer(id, opts);
    state.overlay.mask = opts.mask || clips[id].mask || MASKS.upperR;
    return true;
  }

  function advanceQueue() {
    const next = state.queue.shift();
    if (next) {
      state.base = makeLayer(next.id, next.opts);
      return;
    }
    if (state.sequence?.loop) {
      const [first, ...rest] = state.sequence.ids;
      state.queue = rest.map((id) => ({ id, opts: { keepSequence: true } }));
      state.base = makeLayer(first, {});
      return;
    }
    state.sequence = null;
    const blendIn = state.base?.blendOut ?? 0.4;
    state.base = makeLayer('idle', { blendIn });
  }

  // ------------------------------------------------------------------ rekwizyty
  function canonicalOffset(name, socketName) {
    const custom = offsets[name]?.[socketName];
    if (custom) return custom;
    if (/^(grip|pinch)[LR]$/.test(socketName)) return null;
    return { pos: [0, 0, 0], rot: [0, 0, 0] };
  }

  function offsetToPQ(offset) {
    const pos = new THREE.Vector3(...offset.pos);
    const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(...offset.rot));
    return { pos, quat };
  }

  function attachProp(name, socketName, opts = {}) {
    const prop = props[name];
    const ps = state.props[name];
    const target = sockets[socketName];
    if (!prop || !target) return;
    root.updateMatrixWorld(true);
    target.attach(prop);
    ps.parent = socketName;
    ps.flight = null;
    if (ps.hang) ps.hang.quat = prop.getWorldQuaternion(Q());
    const offset = canonicalOffset(name, socketName);
    if (offset && opts.settle !== false) {
      const to = offsetToPQ(offset);
      ps.settle = {
        fromPos: prop.position.clone(),
        fromQuat: prop.quaternion.clone(),
        toPos: to.pos,
        toQuat: to.quat,
        t: 0,
        dur: opts.duration ?? 0.18,
      };
      if (opts.duration === 0) {
        prop.position.copy(to.pos);
        prop.quaternion.copy(to.quat);
        ps.settle = null;
      }
    } else {
      ps.settle = null;
    }
    if (opts.visible !== undefined) prop.visible = opts.visible;
  }

  function throwProp(name, evt) {
    const prop = props[name];
    const ps = state.props[name];
    root.updateMatrixWorld(true);
    root.attach(prop);
    ps.parent = '__flight';
    ps.settle = null;
    ps.flight = {
      to: evt.to,
      t: 0,
      duration: evt.duration ?? 0.8,
      height: evt.height ?? 0.6,
      spin: evt.spin ?? 1,
      spinAxis: new THREE.Vector3(...(evt.spinAxis || [1, 0, 0])).normalize(),
      bounce: evt.bounce ?? 0,
      fromPos: prop.position.clone(),
      fromQuat: prop.quaternion.clone(),
      landed: false,
    };
  }

  /** Docelowa macierz rekwizytu w przestrzeni roota dla danego socketu. */
  function targetInRoot(name, socketName, outPos, outQuat) {
    const offset = canonicalOffset(name, socketName) || { pos: [0, 0, 0], rot: [0, 0, 0] };
    const pq = offsetToPQ(offset);
    tmpM.compose(pq.pos, pq.quat, tmpV4.set(1, 1, 1));
    tmpM2.copy(sockets[socketName].matrixWorld).multiply(tmpM);
    tmpM.copy(root.matrixWorld).invert().multiply(tmpM2);
    tmpM.decompose(outPos, outQuat, tmpV4);
  }

  function updateProps(dt) {
    for (const [name, ps] of Object.entries(state.props)) {
      const prop = props[name];
      if (ps.flight) {
        const f = ps.flight;
        f.t += dt;
        const u = clamp(f.t / f.duration, 0, 1);
        const target = f.landed && f.landPos ? null : V();
        const targetQuat = Q();
        if (!f.landed) {
          targetInRoot(name, f.to, target, targetQuat);
          prop.position.lerpVectors(f.fromPos, target, u);
          prop.position.y += f.height * 4 * u * (1 - u);
          prop.quaternion.slerpQuaternions(f.fromQuat, targetQuat, smooth(u));
          tmpQ1.setFromAxisAngle(f.spinAxis, f.spin * TAU * u);
          prop.quaternion.multiply(tmpQ1);
          if (u >= 1) {
            if (f.bounce > 0) {
              f.landed = true;
              f.landT = 0;
              f.landPos = target.clone();
              f.landQuat = targetQuat.clone();
              spawnFx({ fx: 'dust', at: [target.x, 0.02, target.z], count: 5 });
              onEvent({ type: 'impact', prop: name });
            } else {
              attachProp(name, f.to, { settle: true, duration: 0 });
            }
          }
        } else {
          f.landT += dt;
          const bu = clamp(f.landT / 0.32, 0, 1);
          prop.position.copy(f.landPos);
          prop.position.y += f.bounce * 4 * bu * (1 - bu);
          prop.quaternion.copy(f.landQuat);
          tmpQ1.setFromAxisAngle(tmpV1.set(0, 0, 1), Math.sin(bu * Math.PI) * 0.12);
          prop.quaternion.multiply(tmpQ1);
          if (bu >= 1) attachProp(name, f.to, { settle: true, duration: 0 });
        }
        continue;
      }
      if (ps.settle) {
        const s = ps.settle;
        s.t += dt;
        const u = smooth(s.t / s.dur);
        prop.position.lerpVectors(s.fromPos, s.toPos, u);
        prop.quaternion.slerpQuaternions(s.fromQuat, s.toQuat, u);
        if (s.t >= s.dur) ps.settle = null;
      }
      if (ps.hang && /^grip[LR]$/.test(ps.parent)) {
        // Teczka wisi pionowo i lekko się buja, zamiast obracać się z ramieniem.
        const parent = prop.parent;
        parent.updateWorldMatrix(true, false);
        const parentQuat = parent.getWorldQuaternion(tmpQ2);
        const offset = canonicalOffset(name, ps.parent);
        const canonQuat = offsetToPQ(offset).quat;
        const worldCanon = tmpQ1.copy(parentQuat).multiply(canonQuat);
        const xAxis = tmpV1.set(1, 0, 0).applyQuaternion(worldCanon);
        xAxis.y = 0;
        if (xAxis.lengthSq() < 1e-4) xAxis.set(1, 0, 0);
        xAxis.normalize();
        const zAxis = tmpV2.crossVectors(xAxis, UP).normalize();
        tmpM.makeBasis(xAxis, UP, zAxis);
        const desired = Q().setFromRotationMatrix(tmpM);
        if (!ps.hang.quat) ps.hang.quat = desired.clone();
        ps.hang.quat.slerp(desired, 1 - Math.exp(-dt * 7));
        prop.quaternion.copy(parentQuat).invert().multiply(ps.hang.quat);
      }
    }
  }

  function restorePropsIfInterrupted() {
    for (const [name, ps] of Object.entries(state.props)) {
      if (ps.parent === homes[name]) continue;
      if (name === 'briefcase' && (ps.parent === 'floor' || ps.parent === '__flight')) continue;
      attachProp(name, homes[name], { duration: 0.35 });
      if (name === 'book' || name === 'gavel') props[name].visible = false;
    }
  }

  function resetProps() {
    for (const name of Object.keys(props)) {
      const ps = state.props[name];
      ps.flight = null;
      ps.settle = null;
      if (ps.hang) ps.hang.quat = null;
      attachProp(name, homes[name], { duration: 0 });
      props[name].visible = !(name === 'book' || name === 'gavel');
    }
  }

  // ------------------------------------------------------------------ efekty
  function fxPosition(at) {
    if (Array.isArray(at)) return new THREE.Vector3(...at);
    const node = sockets[at] || joints[at] || propParts[at] || props[at];
    if (!node) return new THREE.Vector3(0, 1.2, 0.4);
    root.updateMatrixWorld(true);
    return root.worldToLocal(node.getWorldPosition(V()));
  }

  function takeFromPool(type) {
    const pool = fx.pools[type] || [];
    let mesh = pool.find((m) => !m.visible);
    if (!mesh) {
      let oldest = null;
      for (const p of state.particles) {
        if (p.mesh.userData.pool === type && (!oldest || p.born < oldest.born)) oldest = p;
      }
      if (oldest) {
        state.particles.splice(state.particles.indexOf(oldest), 1);
        mesh = oldest.mesh;
      }
    }
    if (mesh) mesh.userData.pool = type;
    return mesh;
  }

  function spawnFx(evt) {
    const origin = fxPosition(evt.at || 'head');
    const type = evt.fx;
    if (type === 'bulb') {
      state.bulbUntil = state.time + (evt.duration ?? 1.4);
      state.bulbStart = state.time;
      return;
    }
    if (type === 'sweat') {
      state.sweatUntil = state.time + (evt.duration ?? 1.2);
      state.sweatStart = state.time;
      return;
    }
    const counts = { stars: 18, dust: 6, ring: 1, notes: 2, puff: 2, zzz: 1 };
    const pool = {
      stars: 'star',
      dust: 'dust',
      ring: 'ring',
      notes: 'note',
      puff: 'puff',
      zzz: 'zzz',
    }[type];
    const count = evt.count ?? counts[type] ?? 4;
    for (let i = 0; i < count; i += 1) {
      const mesh = takeFromPool(pool);
      if (!mesh) break;
      const seed = (state.time * 7.31 + i * 12.97) % 1;
      const angle = (i / count) * TAU + seed * 0.8;
      const p = {
        mesh,
        type,
        born: state.time,
        life:
          evt.life ??
          { stars: 1.4, dust: 0.7, ring: 0.45, notes: 1.6, puff: 0.6, zzz: 2.1 }[type] ??
          1,
        pos: origin.clone(),
        vel: new THREE.Vector3(),
        size: 1,
        spin: (seed - 0.5) * 8,
      };
      if (type === 'stars') {
        p.vel.set(Math.cos(angle) * 0.9, 0.9 + seed * 0.9, 0.2 + Math.sin(angle) * 0.25);
        p.size = 0.7 + seed * 0.6;
      } else if (type === 'dust') {
        p.vel.set(Math.cos(angle) * 0.6, 0.15 + seed * 0.2, Math.sin(angle) * 0.35);
        p.size = 0.6 + seed * 0.5;
      } else if (type === 'notes') {
        p.vel.set((i % 2 ? 1 : -1) * (0.25 + seed * 0.2), 0.55, 0.1);
        p.size = 0.9;
      } else if (type === 'puff') {
        p.vel.set(0, 0.04, 0.35 + seed * 0.1);
        p.size = 0.5;
      } else if (type === 'ring') {
        p.size = 0.5;
      } else if (type === 'zzz') {
        p.pos.add(tmpV1.set(0.28, 0.35, 0.28));
        p.vel.set(0.14, 0.38, 0.04);
        p.size = 0.75 + seed * 0.35;
      }
      mesh.visible = true;
      mesh.position.copy(p.pos);
      state.particles.push(p);
    }
  }

  function updateFx(dt) {
    for (let i = state.particles.length - 1; i >= 0; i -= 1) {
      const p = state.particles[i];
      const age = state.time - p.born;
      const u = age / p.life;
      if (u >= 1 || age < 0) {
        p.mesh.visible = false;
        state.particles.splice(i, 1);
        continue;
      }
      const material = p.mesh.material || p.mesh.userData.material;
      if (p.type === 'stars') {
        p.vel.y -= 1.6 * dt;
        p.pos.addScaledVector(p.vel, dt);
        p.mesh.rotation.z += p.spin * dt;
        p.mesh.scale.setScalar(Math.max(0.001, p.size * Math.sin(Math.min(1, u * 1.3) * Math.PI)));
        material.opacity = 1 - u * u;
      } else if (p.type === 'dust') {
        p.vel.multiplyScalar(1 - dt * 3);
        p.pos.addScaledVector(p.vel, dt);
        p.mesh.scale.setScalar(p.size * (0.5 + u));
        material.opacity = 0.55 * (1 - u);
      } else if (p.type === 'notes') {
        p.pos.addScaledVector(p.vel, dt);
        p.pos.x += Math.sin(age * 6) * 0.004;
        p.mesh.rotation.z = Math.sin(age * 5) * 0.3;
        p.mesh.scale.setScalar(p.size);
        material.opacity = Math.sin(u * Math.PI);
      } else if (p.type === 'puff') {
        p.pos.addScaledVector(p.vel, dt);
        p.mesh.scale.setScalar(p.size * (0.4 + u));
        material.opacity = 0.6 * (1 - u);
      } else if (p.type === 'ring') {
        p.mesh.scale.setScalar(0.4 + u * 2.2);
        p.mesh.rotation.set(Math.PI / 2, 0, 0);
        material.opacity = 1 - u;
      } else if (p.type === 'zzz') {
        p.pos.addScaledVector(p.vel, dt);
        p.pos.x += Math.sin(age * 3.5) * 0.003;
        p.mesh.rotation.z = Math.sin(age * 3) * 0.18;
        p.mesh.scale.setScalar(p.size * (0.65 + u * 0.55));
        material.opacity = Math.sin(u * Math.PI) * 0.92;
      }
      p.mesh.position.copy(p.pos);
    }

    // Żarówka pomysłu nad głową.
    const bulb = fx.bulb;
    if (state.time < state.bulbUntil) {
      const age = state.time - state.bulbStart;
      const total = state.bulbUntil - state.bulbStart;
      const pop = Math.min(1, age / 0.25);
      const fade = Math.min(1, (state.bulbUntil - state.time) / 0.25);
      bulb.visible = true;
      bulb.position.copy(fxPosition('head')).add(tmpV1.set(0.42, 0.75 + age * 0.05, 0.1));
      const scale = Math.max(0.001, Math.min(pop * (1 + Math.sin(age * 14) * 0.05), fade));
      bulb.scale.setScalar(scale * (age < total ? 1 : 0));
    } else {
      bulb.visible = false;
    }
    // Kropla potu.
    const sweat = fx.sweat;
    if (state.time < state.sweatUntil) {
      const age = state.time - state.sweatStart;
      sweat.visible = true;
      sweat.position.copy(fxPosition('head')).add(tmpV1.set(0.38, 0.22 - age * 0.12, 0.25));
      sweat.scale.setScalar(Math.min(1, age / 0.2, (state.sweatUntil - state.time) / 0.2));
    } else {
      sweat.visible = false;
    }
  }

  // ------------------------------------------------------------------ zdarzenia
  function fireEvent(evt, layer) {
    if (evt.when && !evt.when(layer.data)) return;
    switch (evt.type) {
      case 'attach':
        attachProp(evt.prop, evt.to, { duration: evt.duration, settle: evt.settle });
        if (evt.visible !== undefined) props[evt.prop].visible = evt.visible;
        break;
      case 'show':
        props[evt.prop].visible = evt.visible !== false;
        break;
      case 'throw':
        throwProp(evt.prop, evt);
        break;
      case 'fx':
        spawnFx(evt);
        break;
      default:
        break;
    }
    onEvent({ ...evt, clip: layer.id });
  }

  function runEvents(layer, prevTime, time) {
    const events = layer.clip.events;
    const savedTime = layer.time;
    while (layer.eventIndex < events.length && events[layer.eventIndex].t <= time) {
      const evt = events[layer.eventIndex];
      if (evt.t > prevTime || (evt.t === 0 && prevTime === 0)) {
        if (evt.type === 'attach' || evt.type === 'throw' || evt.type === 'fx') {
          layer.time = evt.t;
          applyPose(evaluatePose(), 0);
          root.updateMatrixWorld(true);
        }
        fireEvent(evt, layer);
      }
      layer.eventIndex += 1;
    }
    layer.time = savedTime;
  }

  // ------------------------------------------------------------------ poza
  function layerPose(layer) {
    const pose = sampleClip(layer.clip, layer.time, {
      data: layer.data,
      time: state.time,
    });
    const age = layer.age ?? layer.time;
    const w = layer.blendIn > 0 ? smooth(age / layer.blendIn) : 1;
    if (w >= 1) return pose;
    const out = {};
    const names = new Set([...Object.keys(layer.from), ...Object.keys(pose)]);
    for (const name of names) {
      const a = name in layer.from ? layer.from[name] : channelDefault(name);
      const b = name in pose ? pose[name] : channelDefault(name);
      out[name] = lerp(a, b, w);
    }
    return out;
  }

  function evaluatePose() {
    const base = state.base ? layerPose(state.base) : {};
    if (!('look' in base)) base.look = state.base?.clip.look ?? 1;
    const ov = state.overlay;
    if (ov) {
      const pose = sampleClip(ov.clip, ov.time, { data: ov.data, time: state.time });
      const dur = ov.clip.duration;
      const age = ov.age ?? ov.time;
      const wIn = ov.blendIn > 0 ? smooth(age / ov.blendIn) : 1;
      const wOut = ov.clip.loop ? 1 : smooth((dur - ov.time) / Math.max(0.01, ov.blendOut));
      const w = Math.min(wIn, wOut);
      for (const [name, value] of Object.entries(pose)) {
        if (!ov.mask.some((prefix) => name.startsWith(prefix))) continue;
        const a = name in base ? base[name] : channelDefault(name);
        base[name] = lerp(a, value, w);
      }
    }
    return base;
  }

  // ------------------------------------------------------------------ IK
  function resolveTarget(spec, out) {
    if (!spec) return null;
    root.updateMatrixWorld(true);
    if (spec.prop) {
      const node = spec.point ? propParts[spec.point] : props[spec.prop];
      node.getWorldPosition(out);
    } else if (spec.homeOf) {
      // Gdzie byłby punkt rekwizytu, gdyby rekwizyt leżał w swoim sockecie.
      const name = spec.homeOf;
      const socketName = spec.socket || homes[name];
      const offset = canonicalOffset(name, socketName) || { pos: [0, 0, 0], rot: [0, 0, 0] };
      const pq = offsetToPQ(offset);
      const point = spec.point ? propParts[spec.point].position : tmpV3.set(0, 0, 0);
      out.copy(point).applyQuaternion(pq.quat).add(pq.pos);
      sockets[socketName].localToWorld(out);
    } else {
      const node = joints[spec.joint] || sockets[spec.socket];
      const off =
        typeof spec.offset === 'function'
          ? spec.offset(state.base?.time ?? 0)
          : spec.offset || [0, 0, 0];
      out.set(...off);
      node.localToWorld(out);
    }
    if (spec.add) {
      const add = typeof spec.add === 'function' ? spec.add(state.base?.time ?? 0) : spec.add;
      out.add(tmpV3.set(...add).multiplyScalar(root.scale.x));
    }
    return out;
  }

  function pickIk(layer, side) {
    const list = layer?.clip.ik?.[side];
    if (!list) return null;
    const t = layer.time;
    let best = null;
    for (const seg of list) {
      if (t >= (seg.from ?? 0) && t <= (seg.to ?? Infinity)) best = seg;
    }
    return best;
  }

  /**
   * Dwukostkowe IK w przestrzeni rodzica pierwszej kości.
   * `towardPole`: oś Z kości górnej wskazuje biegun (nogi) albo od niego (ręce).
   */
  function solveTwoBone(upper, lower, effector, targetWorld, poleLocalDir, a, b, towardPole, weight) {
    const parent = upper.parent;
    const fkUpper = upper.quaternion.clone();
    const fkLower = lower.quaternion.clone();
    const twist = lower.rotation.y;
    const target = V();
    const effWorld = V();
    const wristWorld = V();
    for (let iter = 0; iter < 5; iter += 1) {
      root.updateMatrixWorld(true);
      effector.getWorldPosition(effWorld);
      const wristNode = effector.userData.wrist || lower;
      wristNode.getWorldPosition(wristWorld);
      // Cel dla nadgarstka = cel efektora minus bieżące przesunięcie efektora.
      target.copy(targetWorld).sub(effWorld).add(wristWorld);
      if (effector === wristNode) target.copy(targetWorld);
      const T = parent.worldToLocal(target.clone());
      const S = upper.position;
      const D = tmpV1.subVectors(T, S);
      const dist = clamp(D.length(), Math.abs(a - b) + 1e-3, a + b - 1e-3);
      D.normalize();
      const cosA = clamp((a * a + dist * dist - b * b) / (2 * a * dist), -1, 1);
      const alpha = Math.acos(cosA);
      const cosE = clamp((a * a + b * b - dist * dist) / (2 * a * b), -1, 1);
      const bend = Math.PI - Math.acos(cosE);
      const n = tmpV2.copy(poleLocalDir).addScaledVector(D, -poleLocalDir.dot(D));
      if (n.lengthSq() < 1e-6) n.set(0, 0, 1).addScaledVector(D, -D.z);
      n.normalize();
      const u = tmpV3.copy(D).multiplyScalar(Math.cos(alpha)).addScaledVector(n, Math.sin(alpha));
      const yAxis = u.clone().negate();
      const zAxis = towardPole ? n.clone() : n.clone().negate();
      zAxis.addScaledVector(yAxis, -zAxis.dot(yAxis)).normalize();
      const xAxis = V().crossVectors(yAxis, zAxis).normalize();
      tmpM.makeBasis(xAxis, yAxis, zAxis);
      const qUpper = Q().setFromRotationMatrix(tmpM);
      const qLower = Q().setFromEuler(new THREE.Euler(towardPole ? bend : -bend, twist, 0));
      upper.quaternion.copy(fkUpper).slerp(qUpper, weight);
      lower.quaternion.copy(fkLower).slerp(qLower, weight);
    }
  }

  const armPoles = {
    R: new THREE.Vector3(-0.6, -0.35, -0.7),
    L: new THREE.Vector3(0.6, -0.35, -0.7),
  };

  function applyArmIk(side, pose) {
    const weight = clamp(pose[`ik${side}`] ?? 0, 0, 1);
    if (weight <= 0.001) return;
    const seg =
      (state.overlay && state.overlay.mask.some((p) => `ik${side}`.startsWith(p))
        ? pickIk(state.overlay, side)
        : null) || pickIk(state.base, side);
    if (!seg) return;
    const target = resolveTarget(seg.target, V());
    if (!target) return;
    const effName = seg.effector || 'grip';
    const effector = sockets[`${effName}${side}`];
    effector.userData.wrist = joints[`hand${side}`];
    const pole = seg.pole ? new THREE.Vector3(...seg.pole) : armPoles[side];
    solveTwoBone(
      joints[`arm${side}`],
      joints[`fore${side}`],
      effector,
      target,
      pole.clone().normalize(),
      RIG_DIMENSIONS.upperArm,
      RIG_DIMENSIONS.forearm,
      false,
      weight
    );
  }

  function applyLegIk(side, pose) {
    const body = joints.body;
    const leg = joints[`leg${side}`];
    const shin = joints[`shin${side}`];
    const foot = joints[`foot${side}`];
    const rest = ankleRest[side];
    const target = V().set(
      rest.x + (pose[`ft${side}.x`] || 0),
      rest.y + (pose[`ft${side}.y`] || 0),
      rest.z + (pose[`ft${side}.z`] || 0)
    );
    root.updateMatrixWorld(true);
    body.localToWorld(target);
    // Biegun kolana: do przodu względem stopy (z obrotem stopy).
    const footYaw = pose[`ft${side}.ry`] || 0;
    const poleBody = V().set(Math.sin(footYaw) + (side === 'L' ? 0.1 : -0.1), 0.05, Math.cos(footYaw));
    const bodyQuat = body.getWorldQuaternion(Q());
    const hipsQuat = joints.hips.getWorldQuaternion(Q());
    const poleLocal = poleBody.applyQuaternion(bodyQuat).applyQuaternion(hipsQuat.invert());
    foot.userData.wrist = foot;
    solveTwoBone(
      leg,
      shin,
      foot,
      target,
      poleLocal.normalize(),
      RIG_DIMENSIONS.thigh,
      RIG_DIMENSIONS.shin,
      true,
      1
    );
    // Stopa równolegle do podłogi (+ ewentualne pochylenie palców / pięty).
    root.updateMatrixWorld(true);
    const desired = body.getWorldQuaternion(Q()).multiply(
      Q().setFromEuler(
        new THREE.Euler(pose[`ft${side}.rx`] || 0, footYaw, pose[`ft${side}.rz`] || 0)
      )
    );
    const shinQuat = shin.getWorldQuaternion(Q());
    foot.quaternion.copy(shinQuat.invert().multiply(desired));
  }

  // ------------------------------------------------------------------ zastosowanie pozy
  const fingerNames = ['index', 'fingers', 'ring'];

  function applyPose(pose, dt) {
    // 1. Reset do pozy spoczynkowej.
    for (const node of Object.values(joints)) {
      const rest = node.userData.rest;
      node.position.copy(rest.position);
      node.rotation.copy(rest.rotation);
      node.scale.copy(rest.scale);
    }

    // 2. Kanały jointów.
    for (const [name, value] of Object.entries(pose)) {
      const dot = name.indexOf('.');
      if (dot < 0) continue;
      const node = joints[name.slice(0, dot)];
      if (!node) continue;
      const prop = name.slice(dot + 1);
      if (prop === 'rx') node.rotation.x += value;
      else if (prop === 'ry') node.rotation.y += value;
      else if (prop === 'rz') node.rotation.z += value;
      else if (prop === 'px') node.position.x += value;
      else if (prop === 'py') node.position.y += value;
      else if (prop === 'pz') node.position.z += value;
      else if (prop === 's') node.scale.multiplyScalar(1 + value);
      else if (prop === 'sy') node.scale.y *= 1 + value;
    }

    // 3. Kanały złożone: dłonie (automatyczny chwyt trzymanego rekwizytu).
    const gripSmooth = dt > 0 ? 1 - Math.exp(-dt * 18) : 1;
    for (const S of ['L', 'R']) {
      const holding = Object.entries(state.props).some(
        ([pName, ps]) => ps.parent === `grip${S}` && props[pName]?.visible
      );
      state.autoGrip[S] += ((holding ? 0.82 : 0) - state.autoGrip[S]) * gripSmooth;
      const rawGrip = pose[`grip${S}`] ?? state.autoGrip[S];
      const grip = clamp(holding ? Math.max(rawGrip, state.autoGrip[S]) : rawGrip, -0.3, 1);
      const point = clamp(pose[`point${S}`] ?? 0, 0, 1);
      const thumbUp = clamp(pose[`thumb${S}`] ?? 0, 0, 1);
      const s = S === 'L' ? 1 : -1;
      for (const f of fingerNames) {
        const curl = f === 'index' ? grip * (1 - point) : grip;
        joints[`${f}${S}`].rotation.x = -1.45 * curl;
        joints[`${f}${S}Tip`].rotation.x = -1.35 * curl;
      }
      const thumb = joints[`thumb${S}`];
      thumb.rotation.x = -0.9 * grip * (1 - thumbUp);
      thumb.rotation.z = s * (0.55 - 0.35 * grip + thumbUp * 1.2);
    }

    // 4. Twarz.
    const blinkAmount = computeBlink();
    for (const S of ['L', 'R']) {
      const rawLid = pose[`lid${S}`] ?? pose.lids ?? 0;
      const closed = clamp(blinkAmount > 0.01 ? Math.max(rawLid, blinkAmount) : rawLid, -0.35, 1);
      // Powieka: -0.72 rad = otwarte (ujemne closed do -1.08 = szeroko otwarte), +0.88 rad = zamknięte z rzęsami na dole.
      joints[`lid${S}`].rotation.x = closed >= 0 ? lerp(-0.72, 0.88, closed) : lerp(-0.72, -1.08, -closed / 0.35);
      const browRaise = (pose.brows ?? 0) + (pose[`brow${S}`] ?? 0);
      const browTilt = pose.browTilt ?? 0; // + gniew (do środka w dół), - smutek
      const brow = joints[`brow${S}`];
      brow.position.y += browRaise * 0.045;
      brow.rotation.z += (S === 'L' ? 1 : -1) * browTilt * 0.35;
    }
    const lookW = clamp(pose.look ?? 1, 0, 1);
    const eyeX = (pose.eyeX ?? 0) + state.pointer.sx * lookW * 0.9;
    const eyeY = (pose.eyeY ?? 0) - state.pointer.sy * lookW * 0.6;
    for (const S of ['L', 'R']) {
      const look = joints[`look${S}`];
      look.rotation.y = clamp(eyeX, -1, 1) * 0.42;
      look.rotation.x = -clamp(eyeY, -1, 1) * 0.32;
    }
    const talk = state.talking ? 0.35 + Math.abs(Math.sin(state.time * 17)) * 0.55 : 0;
    const open = clamp(Math.max(pose.mouth ?? 0, talk), 0, 1.4);
    const smile = pose.smile ?? 0;
    const mouth = joints.mouth;
    mouth.scale.set(1 + smile * 0.35 - open * 0.15, 0.28 + open * 1.25, 1);
    mouth.position.y -= open * 0.012;
    for (const S of ['L', 'R']) {
      const must = joints[`must${S}`];
      const s = S === 'L' ? 1 : -1;
      must.rotation.z += s * (smile * 0.18 + (pose.mustWiggle ?? 0) * Math.sin(state.time * 30) * 0.12);
      must.position.y += open * -0.01 + smile * 0.008;
    }

    // 5. Patrzenie za kursorem (głowa + lekko szyja).
    joints.head.rotation.y += state.pointer.sx * lookW * 0.42;
    joints.head.rotation.x += state.pointer.sy * lookW * 0.22;
    joints.neck.rotation.y += state.pointer.sx * lookW * 0.12;
    root.rotation.y = state.pointer.sx * lookW * 0.08;

    // 6. Rekwizyty sterowane kanałami.
    propParts.watchLid.rotation.x = clamp(pose.watchLid ?? 0, 0, 1) * 2.3;
    propParts.bookR.rotation.y = -Math.PI * (1 - clamp(pose.bookOpen ?? 0, 0, 1));
    propParts.bookPage.rotation.y = -Math.PI * clamp(pose.bookPage ?? 0, 0, 1);

    // 7. IK nóg i rąk.
    root.updateMatrixWorld(true);
    applyLegIk('L', pose);
    applyLegIk('R', pose);
    applyArmIk('R', pose);
    applyArmIk('L', pose);

    // 8. Cień na podłodze podążający za środkiem ciężkości i wysokością skoku.
    if (rig.shadow) {
      const lift = Math.max(
        0,
        joints.body.position.y + (joints.hips.position.y - RIG_DIMENSIONS.hipHeight) * 0.35
      );
      rig.shadow.position.x = joints.body.position.x + joints.hips.position.x * 0.7;
      rig.shadow.position.z = 0.05 + joints.body.position.z + joints.hips.position.z * 0.7;
      rig.shadow.scale.setScalar(clamp(1 - lift * 0.55, 0.45, 1.08));
      rig.shadow.material.opacity = 0.2 * clamp(1 - lift * 0.5, 0.35, 1);
    }

    // 9. Ruch wtórny.
    root.updateMatrixWorld(true);
    updateSprings(dt);
  }

  function computeBlink() {
    const b = state.blink;
    if (state.time >= b.next) {
      b.start = state.time;
      const seed = Math.abs(Math.sin(state.time * 12.9898) * 43758.5453) % 1;
      b.next = state.time + 2.2 + seed * 3.4;
      b.double = seed > 0.78;
    }
    const age = state.time - b.start;
    const one = (x) => (x >= 0 && x < 0.16 ? Math.sin((x / 0.16) * Math.PI) : 0);
    return Math.max(one(age), b.double ? one(age - 0.22) : 0);
  }

  const springDefs = {
    tailL: { k: 70, c: 9, gain: 0.55, limit: 0.55 },
    tailR: { k: 70, c: 9, gain: 0.55, limit: 0.55 },
    tie: { k: 90, c: 10, gain: 0.45, limit: 0.5 },
    beardTip: { k: 80, c: 8, gain: 0.5, limit: 0.45 },
  };

  function updateSprings(dt) {
    if (dt <= 0) return;
    const step = Math.min(dt, 1 / 30);
    for (const [name, def] of Object.entries(springDefs)) {
      const node = joints[name];
      const s = (state.springs[name] ||= {
        prev: null,
        x: 0,
        z: 0,
        vx: 0,
        vz: 0,
      });
      const wp = node.getWorldPosition(V());
      if (!s.prev) s.prev = wp.clone();
      const vel = wp.clone().sub(s.prev).divideScalar(step);
      s.prev.copy(wp);
      const parentQuat = node.parent.getWorldQuaternion(Q()).invert();
      vel.applyQuaternion(parentQuat);
      const tx = clamp(vel.z * def.gain - Math.max(0, vel.y) * 0.1, -def.limit, def.limit);
      const tz = clamp(-vel.x * def.gain, -def.limit, def.limit);
      s.vx += (def.k * (tx - s.x) - def.c * s.vx) * step;
      s.vz += (def.k * (tz - s.z) - def.c * s.vz) * step;
      s.x = clamp(s.x + s.vx * step, -def.limit, def.limit);
      s.z = clamp(s.z + s.vz * step, -def.limit, def.limit);
      node.rotation.x += s.x;
      node.rotation.z += s.z;
    }
  }

  // ------------------------------------------------------------------ łańcuszki
  function updateChains() {
    root.updateMatrixWorld(true);
    for (const chain of Object.values(chains)) {
      const a = root.worldToLocal(chain.from.getWorldPosition(V()));
      const b = root.worldToLocal(chain.to.getWorldPosition(V()));
      const visible = isVisibleInScene(chain.from);
      const dist = a.distanceTo(b);
      const sag = Math.sqrt(Math.max(0, chain.length * chain.length - dist * dist)) * 0.5;
      const bodyQuat = joints.spine.getWorldQuaternion(Q());
      const bulge = V().set(...chain.bulge).applyQuaternion(bodyQuat);
      const count = chain.beads.length;
      for (let i = 0; i < count; i += 1) {
        const u = i / (count - 1);
        const bell = 4 * u * (1 - u);
        const bead = chain.beads[i];
        bead.visible = visible;
        bead.position.lerpVectors(a, b, u);
        bead.position.y -= sag * bell;
        bead.position.addScaledVector(bulge, bell);
      }
    }
  }

  function isVisibleInScene(node) {
    let n = node;
    while (n) {
      if (!n.visible) return false;
      n = n.parent;
    }
    return true;
  }

  // ------------------------------------------------------------------ pętla
  function stepLayer(layer, dt) {
    const prev = layer.time;
    const delta = dt * layer.speed;
    layer.time += delta;
    layer.age = (layer.age ?? prev) + delta;
    const dur = layer.clip.duration;
    if (layer.clip.loop) {
      if (layer.time >= dur) {
        layer.time -= dur;
        layer.eventIndex = 0;
        runEvents(layer, -1, layer.time);
      } else runEvents(layer, prev, layer.time);
      return false;
    }
    runEvents(layer, prev, Math.min(layer.time, dur));
    return layer.time >= dur;
  }

  function update(dt, env = {}) {
    const step = clamp(dt, 0, 0.1) * state.speed;
    state.time += step;
    if (env.pointerX !== undefined) state.pointer.x = env.pointerX;
    if (env.pointerY !== undefined) state.pointer.y = env.pointerY;
    if (env.talking !== undefined) state.talking = env.talking;
    const k = 1 - Math.exp(-step * 8);
    state.pointer.sx += (state.pointer.x - state.pointer.sx) * k;
    state.pointer.sy += (state.pointer.y - state.pointer.sy) * k;

    if (!state.base) state.base = makeLayer('idle', { blendIn: 0 });
    if (!state.frozen) {
      const ended = stepLayer(state.base, step);
      if (state.overlay && stepLayer(state.overlay, step) && !state.overlay.clip.loop) {
        state.overlay = null;
      }
      if (ended) {
        const finished = state.base;
        state.lastPose = evaluatePose();
        finished.onEnd?.();
        onEvent({ type: 'end', clip: finished.id });
        advanceQueue();
      }
    }

    const pose = evaluatePose();
    state.lastPose = pose;
    applyPose(pose, step);
    root.updateMatrixWorld(true);
    updateProps(step);
    root.updateMatrixWorld(true);
    updateChains();
    updateFx(step);
    return pose;
  }

  function reset() {
    state.base = makeLayer('idle', { blendIn: 0 });
    state.base.from = {};
    state.overlay = null;
    state.queue = [];
    state.sequence = null;
    state.lastPose = {};
    state.springs = {};
    state.autoGrip.L = 0.82;
    state.autoGrip.R = 0;
    state.bulbUntil = -1;
    state.sweatUntil = -1;
    for (const p of state.particles) p.mesh.visible = false;
    state.particles = [];
    resetProps();
    applyPose({}, 0);
    root.updateMatrixWorld(true);
    updateChains();
  }

  /** Deterministyczny podgląd klatki: reset i symulacja od zera do czasu `t`. */
  function seek(id, t, opts = {}) {
    const savedTime = state.time;
    reset();
    state.time = 0;
    state.blink.next = 1e9;
    if (opts.setup) opts.setup();
    if (id !== 'idle') {
      state.base = makeLayer(id, { blendIn: 0, data: opts.data });
      state.base.from = {};
    }
    if (opts.overlay) overlay(opts.overlay, { blendIn: 0 });
    const fps = 60;
    const steps = Math.max(0, Math.round(t * fps));
    for (let i = 0; i < steps; i += 1) update(1 / fps);
    if (steps === 0) update(0);
    state.blink.next = state.time + 2;
    state.frozen = Boolean(opts.freeze);
    void savedTime;
  }

  function info() {
    const base = state.base;
    const propsState = {};
    for (const [name, ps] of Object.entries(state.props)) propsState[name] = ps.parent;
    return {
      clip: base?.id ?? 'idle',
      time: base?.time ?? 0,
      duration: base?.clip.duration ?? 0,
      overlay: state.overlay?.id ?? null,
      queue: state.queue.map((q) => q.id),
      props: propsState,
      locked: currentLocked(),
    };
  }

  reset();

  return {
    play,
    enqueue,
    sequence,
    overlay,
    reset,
    seek,
    update,
    info,
    attachProp,
    spawnFx,
    setFrozen(v) {
      state.frozen = Boolean(v);
    },
    setSpeed(v) {
      state.speed = clamp(Number(v) || 1, 0.1, 3);
    },
    get state() {
      return state;
    },
    clips,
  };
}
