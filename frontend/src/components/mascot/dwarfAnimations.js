/**
 * Biblioteka animacji krasnoludka-prawnika.
 *
 * Każdy klip zaczyna się i kończy w pozie neutralnej (chyba że ma `loop: true`),
 * a przejęcia rekwizytów (`attach`) odbywają się w tych samych klatkach IK
 * przy wyjęciu i odłożeniu — zero skoków pozy i zero klonowania obiektów.
 */
import { MASKS } from './dwarfAnimator.js';
import { STAGE_WALK_DURATION } from './dwarfTiming.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (t) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};
/** Gładka obwiednia 0 -> 1 -> 0 w przedziale [t0, t1] z narastaniem/opadaniem `edge`. */
const envelope = (t, t0, t1, edge = 0.35) =>
  smooth((t - t0) / edge) * smooth((t1 - t) / edge);

// ---------------------------------------------------------------------------
// Wspólne pozy chwytu rekwizytów (identyczne przy wyjęciu i odłożeniu = 0 skoku)

const HAT_GRAB_POSE = {
  'neck.rx': 0.22,
  'neck.rz': 0.14,
  'head.rx': 0.3,
  'head.rz': 0.22,
  'handR.rx': -0.2,
  'handR.ry': -0.6,
  gripR: 0.78,
  ikR: 1,
  look: 0,
};

const MONOCLE_GRAB_POSE = {
  'neck.rx': 0.06,
  'head.rx': 0.1,
  'head.rz': 0.08,
  'handR.ry': -0.5,
  gripR: 0.55,
  ikR: 1,
  look: 0,
};

const WATCH_GRAB_POSE = {
  'spine.rx': 0.08,
  'spine.ry': -0.06,
  'head.rx': 0.18,
  'head.ry': -0.12,
  'handR.ry': -0.4,
  gripR: 0.72,
  ikR: 1,
  look: 0.2,
};

const BACK_FK_POSE = {
  'spine.ry': -0.18,
  'spine.rx': 0.05,
  'armR.rx': 0.58,
  'armR.rz': 0.14,
  'foreR.rx': -0.78,
  gripR: 0.78,
  look: 0.5,
};

// ---------------------------------------------------------------------------
// Generator biomechanicznego chodu

function makeWalkClip(id, label, yaw, triggerLabel) {
  const duration = 2.8;
  const turnTime = Math.abs(yaw) > 2 ? 0.62 : 0.42;
  return {
    id,
    name: label,
    shortLabel: triggerLabel,
    category: 'locomotion',
    status: 'działa',
    description:
      'Biomechaniczny cykl chodu z IK stóp (kontakt z podłożem, przetoczenie pięta–palce), pracą miednicy, kontrskrętem barków i naturalnym wahadłem rąk.',
    trigger: `przycisk „${triggerLabel}”`,
    duration,
    blendIn: 0.3,
    blendOut: 0.35,
    keys: [
      [turnTime, { 'body.ry': yaw, look: yaw === 0 ? 0.7 : 0.15 }],
      [duration - turnTime, { 'body.ry': yaw, look: yaw === 0 ? 0.7 : 0.15 }],
    ],
    procedural(t, pose) {
      const env = envelope(t, 0.05, duration - 0.05, 0.38);
      if (env <= 0.0001) return;
      const cycles = 2.5;
      const phase = (t / duration) * cycles * TAU;
      const sL = Math.sin(phase);
      const sR = Math.sin(phase + Math.PI);
      const cL = Math.cos(phase);
      const cR = Math.cos(phase + Math.PI);

      // Stopy w układzie lokalnym `body`: stopa unosi się tylko w fazie przenoszenia (c > 0).
      const stride = 0.17 * env;
      const lift = 0.095 * env;
      pose['ftL.z'] = sL * stride;
      pose['ftR.z'] = sR * stride;
      pose['ftL.y'] = Math.max(0, cL) * lift;
      pose['ftR.y'] = Math.max(0, cR) * lift;
      pose['ftL.rx'] = (-cL * 0.22 + Math.max(0, -sL) * 0.12) * env;
      pose['ftR.rx'] = (-cR * 0.22 + Math.max(0, -sR) * 0.12) * env;

      // Miednica: podwójna częstotliwość odbicia + kołysanie na nogę podporową + skręt.
      pose['hips.py'] = (-0.025 + Math.abs(Math.cos(phase)) * 0.035) * env;
      pose['hips.px'] = -sL * 0.035 * env;
      pose['hips.rz'] = sL * 0.045 * env;
      pose['hips.ry'] = sL * 0.11 * env;

      // Tułów i ręce w przeciwfazie do nóg.
      pose['spine.rx'] = 0.06 * env;
      pose['spine.ry'] = -sL * 0.13 * env;
      pose['armR.rx'] = sL * 0.42 * env;
      pose['foreR.rx'] = (-0.28 + Math.min(0, sL) * 0.25) * env;
      pose['armL.rx'] = sR * 0.24 * env;
      pose['foreL.rx'] = (-0.18 + Math.min(0, sR) * 0.15) * env;
      pose['head.rz'] = -sL * 0.035 * env;
    },
  };
}

function makeStageWalkClip(id, label, yaw, triggerLabel) {
  const duration = STAGE_WALK_DURATION;
  return {
    id,
    name: label,
    shortLabel: triggerLabel,
    category: 'locomotion',
    status: 'nowa',
    description:
      'Ciągły, zapętlony marsz sceniczny z natychmiastowym zwrotem w kierunku ruchu — bez ślizgania stóp przy wjeździe i zjeździe za krawędź ekranu.',
    trigger: 'automatycznie przy wejściu i wyjściu z ekranu',
    duration,
    loop: true,
    holdStart: true,
    holdEnd: true,
    blendIn: 0.24,
    blendOut: 0.26,
    look: 0.1,
    keys: [
      [0, { 'body.ry': yaw, look: 0.1 }],
      [duration, { 'body.ry': yaw, look: 0.1 }],
    ],
    procedural(t, pose) {
      const phase = (t / duration) * TAU;
      const sL = Math.sin(phase);
      const sR = Math.sin(phase + Math.PI);
      const cL = Math.cos(phase);
      const cR = Math.cos(phase + Math.PI);

      const stride = 0.175;
      const lift = 0.1;
      pose['ftL.z'] = sL * stride;
      pose['ftR.z'] = sR * stride;
      pose['ftL.y'] = Math.max(0, cL) * lift;
      pose['ftR.y'] = Math.max(0, cR) * lift;
      pose['ftL.rx'] = -cL * 0.22 + Math.max(0, -sL) * 0.12;
      pose['ftR.rx'] = -cR * 0.22 + Math.max(0, -sR) * 0.12;

      pose['hips.py'] = -0.025 + Math.abs(Math.cos(phase)) * 0.036;
      pose['hips.px'] = -sL * 0.032;
      pose['hips.rz'] = sL * 0.04;
      pose['hips.ry'] = sL * 0.11;

      pose['spine.rx'] = 0.07;
      pose['spine.ry'] = -sL * 0.13;
      pose['armR.rx'] = sL * 0.44;
      pose['foreR.rx'] = -0.3 + Math.min(0, sL) * 0.24;
      pose['armL.rx'] = sR * 0.24;
      pose['foreL.rx'] = -0.18 + Math.min(0, sR) * 0.14;
      pose['head.rz'] = -sL * 0.03;
    },
  };
}

// ---------------------------------------------------------------------------
// Klipy animacji

export const DWARF_CLIPS = {
  idle: {
    id: 'idle',
    name: 'Idle — oddech i mruganie',
    shortLabel: 'Idle',
    category: 'core',
    status: 'działa',
    description:
      'Spokojny oddech klatki piersiowej, subtelne przenoszenie ciężaru na biodrach, ruch wtórny poł fraka, krawata i warkocza brody, naturalne mruganie (także podwójne) i swobodnie wisząca teczka.',
    trigger: 'automatycznie w spoczynku',
    duration: 4.0,
    loop: true,
    look: 1,
    keys: [[0, { look: 1 }]],
    procedural(t, pose) {
      const p = (t / 4.0) * TAU;
      const breath = Math.sin(p);
      const sway = Math.sin(p * 0.5 + 0.6);
      // Używamy funkcji okresowych o okresie 4.0 s: p = t/4 * 2π (sway musi mieć pełny okres!).
      const fullSway = Math.sin(p);
      pose['spine.s'] = breath * 0.008;
      pose['spine.rx'] = breath * 0.018;
      pose['hips.py'] = breath * 0.008;
      pose['hips.px'] = fullSway * 0.012;
      pose['hips.rz'] = -fullSway * 0.015;
      pose['neck.rx'] = -breath * 0.012;
      pose['head.rz'] = fullSway * 0.022;
      pose['armR.rz'] = -0.02 - Math.max(0, breath) * 0.025;
      pose['armL.rz'] = 0.02 + Math.max(0, breath) * 0.02;
      void sway;
    },
  },

  wave: {
    id: 'wave',
    name: 'Machnięcie dłonią',
    shortLabel: 'Machnięcie',
    category: 'core',
    status: 'działa',
    overlayReady: true,
    mask: MASKS.upperR,
    description:
      'Prawa ręka unosi się szeroko na zewnątrz z otwartą dłonią skierowaną do widza, palce są rozluźnione, a przedramię macha z miękkim wejściem i wyjściem. Działa też jako nakładka na chód i taniec.',
    trigger: 'najechanie kursorem lub przycisk „Machnięcie”',
    message: 'Dzień dobry! Mecenas do usług.',
    messageDuration: 3200,
    duration: 2.3,
    blendIn: 0.28,
    blendOut: 0.32,
    keys: [
      [
        0.45,
        {
          'armR.rz': -1.68,
          'armR.rx': -0.28,
          'foreR.rx': -0.35,
          'handR.ry': -1.45,
          gripR: -0.14,
          'head.rz': 0.1,
          smile: 0.72,
          brows: 0.35,
        },
      ],
      [
        1.85,
        {
          'armR.rz': -1.68,
          'armR.rx': -0.28,
          'foreR.rx': -0.35,
          'handR.ry': -1.45,
          gripR: -0.14,
          'head.rz': 0.08,
          smile: 0.72,
          brows: 0.3,
        },
      ],
    ],
    procedural(t, pose) {
      const env = envelope(t, 0.38, 1.95, 0.28);
      pose['foreR.rz'] = (pose['foreR.rz'] || 0) + Math.sin(t * 13.5) * 0.42 * env;
      pose['handR.rz'] = (pose['handR.rz'] || 0) + Math.sin(t * 13.5 - 0.5) * 0.18 * env;
    },
  },

  hatWave: {
    id: 'hatWave',
    name: 'Cylinder — zdjęcie, powitanie i założenie',
    shortLabel: 'Cylinder',
    category: 'props',
    status: 'działa',
    lock: true,
    description:
      'Krasnoludek lekko pochyla głowę, chwyta rondo swojego cylindra prawą dłonią, faktycznie zdejmuje go z głowy (odsłaniając fryzurę), kłania się z zamaszystym gestem powitania, po czym unosi cylinder nad głowę i zakłada go dokładnie na miejsce.',
    trigger: 'przycisk „Cylinder”',
    message: 'Kłaniam się nisko! Do usług Wysokiego Sądu.',
    messageDuration: 4200,
    duration: 3.85,
    blendIn: 0.25,
    blendOut: 0.35,
    keys: [
      [0.32, { 'neck.rx': 0.1, 'head.rx': 0.14, gripR: 0.15, ikR: 0.55, look: 0.3 }],
      [0.65, { ...HAT_GRAB_POSE, smile: 0.35 }],
      [
        0.98,
        {
          'neck.rx': 0.04,
          'head.rx': 0.04,
          'head.rz': 0.04,
          'handR.rx': -0.25,
          'handR.ry': -0.45,
          gripR: 0.82,
          ikR: 1,
          smile: 0.75,
          brows: 0.35,
          look: 0.2,
        },
      ],
      [
        1.45,
        {
          'hips.py': -0.05,
          'hips.pz': -0.05,
          'ftR.z': -0.14,
          'spine.rx': 0.3,
          'spine.ry': -0.12,
          'neck.rx': 0.14,
          'head.rx': 0.08,
          'armR.rz': -1.25,
          'armR.rx': -0.58,
          'foreR.rx': -0.52,
          'foreR.rz': -0.25,
          'handR.ry': -0.95,
          gripR: 0.82,
          ikR: 0,
          smile: 0.85,
          brows: 0.45,
          look: 0.4,
        },
      ],
      [
        1.85,
        {
          'hips.py': -0.06,
          'hips.pz': -0.06,
          'ftR.z': -0.14,
          'spine.rx': 0.34,
          'spine.ry': -0.08,
          'neck.rx': 0.16,
          'head.rx': 0.1,
          'armR.rz': -1.48,
          'armR.rx': -0.42,
          'foreR.rx': -0.32,
          'foreR.rz': 0.2,
          'handR.ry': -1.1,
          gripR: 0.82,
          ikR: 0,
          smile: 0.85,
          brows: 0.45,
          look: 0.4,
        },
      ],
      [
        2.28,
        {
          'hips.py': -0.03,
          'ftR.z': -0.07,
          'spine.rx': 0.18,
          'armR.rz': -1.28,
          'armR.rx': -0.55,
          'foreR.rx': -0.5,
          'handR.ry': -0.85,
          gripR: 0.82,
          ikR: 0,
          smile: 0.7,
          look: 0.3,
        },
      ],
      [
        2.78,
        {
          'neck.rx': 0.08,
          'head.rx': 0.1,
          'head.rz': 0.08,
          'handR.rx': -0.25,
          'handR.ry': -0.5,
          gripR: 0.82,
          ikR: 1,
          smile: 0.55,
          look: 0.1,
        },
      ],
      [3.15, { ...HAT_GRAB_POSE, smile: 0.5 }],
      [
        3.38,
        {
          'neck.rx': 0.12,
          'head.rx': 0.15,
          'head.rz': 0.1,
          gripR: 0.1,
          ikR: 0.65,
          smile: 0.45,
          look: 0.4,
        },
      ],
    ],
    ik: {
      R: [
        {
          from: 0,
          to: 1.45,
          effector: 'grip',
          pole: [-0.7, 0.1, -0.5],
          target: {
            homeOf: 'hat',
            point: 'hatGrip',
            add(t) {
              const lift = smooth((t - 0.65) / 0.33);
              return [-0.04 * lift, 0.24 * lift, 0.12 * lift];
            },
          },
        },
        {
          from: 2.28,
          to: 3.85,
          effector: 'grip',
          pole: [-0.7, 0.1, -0.5],
          target: {
            homeOf: 'hat',
            point: 'hatGrip',
            add(t) {
              if (t <= 3.15) {
                const lift = 1 - smooth((t - 2.78) / 0.37);
                return [-0.04 * lift, 0.24 * lift, 0.12 * lift];
              }
              const release = smooth((t - 3.15) / 0.25);
              return [-0.14 * release, -0.06 * release, 0.08 * release];
            },
          },
        },
      ],
    },
    events: [
      { t: 0.65, type: 'attach', prop: 'hat', to: 'gripR' },
      { t: 3.15, type: 'attach', prop: 'hat', to: 'hatHome', duration: 0.14 },
    ],
  },

  celebrate: {
    id: 'celebrate',
    name: 'Celebracja sukcesu',
    shortLabel: 'Celebracja',
    category: 'core',
    status: 'działa',
    description:
      'Przysiad przygotowawczy, dwa radosne wyskoki z podkurczeniem kolan w locie i miękką amortyzacją lądowania, obie ręce uniesione w geście zwycięstwa (omijając cylinder) oraz fontanna gwiazdek.',
    trigger: 'klik w maskotkę lub wynik quizu ≥ 60%',
    message: 'Świetny wynik! Tak trzymaj.',
    messageDuration: 5500,
    duration: 2.8,
    blendIn: 0.22,
    blendOut: 0.35,
    keys: [
      [
        0.24,
        {
          'hips.py': -0.15,
          'spine.rx': 0.18,
          'armR.rx': 0.28,
          'armL.rx': 0.22,
          smile: 0.6,
        },
      ],
      [
        0.66,
        {
          'body.py': 0.34,
          'hips.py': 0.02,
          'ftL.y': 0.12,
          'ftR.y': 0.12,
          'ftL.z': -0.09,
          'ftR.z': -0.09,
          'spine.rx': -0.1,
          'armR.rz': -1.92,
          'armL.rz': 1.68,
          'foreR.rx': -0.35,
          'foreL.rx': -0.25,
          gripR: -0.15,
          smile: 0.95,
          mouth: 0.55,
          brows: 0.7,
        },
      ],
      [
        1.08,
        {
          'body.py': 0,
          'hips.py': -0.14,
          'spine.rx': 0.14,
          'armR.rz': -1.45,
          'armL.rz': 1.3,
          smile: 0.9,
          mouth: 0.3,
          brows: 0.55,
        },
      ],
      [
        1.56,
        {
          'body.py': 0.38,
          'hips.py': 0.03,
          'ftL.y': 0.14,
          'ftR.y': 0.14,
          'ftL.z': -0.1,
          'ftR.z': -0.1,
          'spine.rx': -0.12,
          'head.rx': -0.14,
          'armR.rz': -2.0,
          'armL.rz': 1.75,
          'foreR.rx': -0.3,
          'foreL.rx': -0.22,
          gripR: -0.15,
          smile: 1,
          mouth: 0.65,
          brows: 0.8,
        },
      ],
      [
        2.05,
        {
          'body.py': 0,
          'hips.py': -0.13,
          'spine.rx': 0.12,
          'armR.rz': -1.1,
          'armL.rz': 0.95,
          smile: 0.8,
          brows: 0.4,
        },
      ],
      [2.45, { 'hips.py': 0.02, smile: 0.55 }],
    ],
    events: [
      { t: 0.34, type: 'fx', fx: 'stars', at: 'head', count: 16 },
      { t: 1.08, type: 'fx', fx: 'dust', at: [0, 0.03, 0.05], count: 5 },
      { t: 1.32, type: 'fx', fx: 'stars', at: 'head', count: 16 },
      { t: 2.05, type: 'fx', fx: 'dust', at: [0, 0.03, 0.05], count: 5 },
    ],
  },

  motivate: {
    id: 'motivate',
    name: 'Motywacja — doping prawniczy',
    shortLabel: 'Motywacja',
    category: 'core',
    status: 'działa',
    description:
      'Pewny rozkrok, pochylenie ku użytkownikowi, zaciśnięta pięść i energiczne, rytmiczne pompowanie przedramionami „Dasz radę!” ze skupionym wzrokiem.',
    trigger: 'wynik quizu < 60% lub przycisk „Motywacja”',
    message: 'Nie poddawaj się! Jeszcze jedna próba.',
    messageDuration: 5500,
    duration: 2.8,
    blendIn: 0.25,
    blendOut: 0.32,
    keys: [
      [
        0.38,
        {
          'ftL.x': 0.05,
          'ftR.x': -0.05,
          'hips.py': -0.05,
          'spine.rx': 0.15,
          'armR.rz': -0.35,
          'armR.rx': -0.78,
          'foreR.rx': -1.42,
          'armL.rz': 0.28,
          'armL.rx': -0.52,
          'foreL.rx': -1.05,
          gripR: 1,
          browTilt: 0.45,
          smile: 0.5,
        },
      ],
      [
        2.35,
        {
          'ftL.x': 0.05,
          'ftR.x': -0.05,
          'hips.py': -0.05,
          'spine.rx': 0.14,
          'armR.rz': -0.35,
          'armR.rx': -0.78,
          'foreR.rx': -1.42,
          'armL.rz': 0.28,
          'armL.rx': -0.52,
          'foreL.rx': -1.05,
          gripR: 1,
          browTilt: 0.4,
          smile: 0.55,
        },
      ],
    ],
    procedural(t, pose) {
      const env = envelope(t, 0.3, 2.45, 0.3);
      const pump = Math.sin(t * 11);
      pose['armR.rx'] = (pose['armR.rx'] || 0) - Math.max(0, pump) * 0.35 * env;
      pose['foreR.rx'] = (pose['foreR.rx'] || 0) - pump * 0.22 * env;
      pose['armL.rx'] = (pose['armL.rx'] || 0) - Math.max(0, -pump) * 0.25 * env;
      pose['hips.py'] = (pose['hips.py'] || 0) + Math.abs(pump) * 0.035 * env;
      pose['head.rx'] = (pose['head.rx'] || 0) - Math.abs(pump) * 0.06 * env;
    },
  },

  discourage: {
    id: 'discourage',
    name: 'Zniechęcenie — westchnienie i tupnięcie',
    shortLabel: 'Zniechęcenie',
    category: 'core',
    status: 'działa',
    description:
      'Opadnięcie ramion z obłoczkiem westchnienia, smutno uniesione wewnętrzne brwi, kręcenie głową na boki i dwa wyraźne tupnięcia prawą stopą o podłogę z kurzem.',
    trigger: 'przycisk „Zniechęcenie”',
    message: 'I tym razem się nie udało. Odpocznij i wróć.',
    messageDuration: 5500,
    duration: 2.5,
    blendIn: 0.28,
    blendOut: 0.35,
    keys: [
      [
        0.35,
        {
          'hips.py': -0.04,
          'spine.rx': 0.16,
          'neck.rx': 0.14,
          'head.rx': 0.16,
          lids: 0.42,
          browTilt: -0.75,
          brows: -0.15,
          mouth: 0.22,
        },
      ],
      [
        0.68,
        {
          'hips.py': -0.03,
          'spine.rx': 0.15,
          'head.rx': 0.14,
          'head.ry': -0.26,
          'ftR.y': 0.15,
          'ftR.z': 0.08,
          'ftR.rx': -0.25,
          lids: 0.4,
          browTilt: -0.75,
        },
      ],
      [
        0.88,
        {
          'hips.py': -0.07,
          'spine.rx': 0.18,
          'head.rx': 0.18,
          'head.ry': 0.26,
          'ftR.y': 0,
          'ftR.z': 0.08,
          'ftR.rx': 0,
          lids: 0.45,
          browTilt: -0.75,
        },
      ],
      [
        1.25,
        {
          'hips.py': -0.03,
          'spine.rx': 0.15,
          'head.rx': 0.14,
          'head.ry': -0.22,
          'ftR.y': 0.13,
          'ftR.z': 0.08,
          'ftR.rx': -0.2,
          lids: 0.42,
          browTilt: -0.7,
        },
      ],
      [
        1.46,
        {
          'hips.py': -0.07,
          'spine.rx': 0.19,
          'head.rx': 0.18,
          'head.ry': 0.18,
          'ftR.y': 0,
          'ftR.z': 0.06,
          lids: 0.48,
          browTilt: -0.7,
        },
      ],
      [2.05, { 'spine.rx': 0.1, 'head.rx': 0.1, lids: 0.25, browTilt: -0.4 }],
    ],
    events: [
      { t: 0.38, type: 'fx', fx: 'puff', at: 'mouth', count: 2 },
      { t: 0.88, type: 'fx', fx: 'dust', at: 'toeR', count: 5 },
      { t: 1.46, type: 'fx', fx: 'dust', at: 'toeR', count: 4 },
    ],
  },

  jump: {
    id: 'jump',
    name: 'Skok z amortyzacją',
    shortLabel: 'Skok',
    category: 'core',
    status: 'działa',
    description:
      'Trójfazowy skok: głęboki przysiad z zamachem rąk do tyłu, dynamiczne wybicie z podciągnięciem kolan w powietrzu oraz miękkie lądowanie z ugięciem kolan i bezwładnością poł fraka.',
    trigger: 'przycisk „Skok”',
    duration: 1.48,
    blendIn: 0.16,
    blendOut: 0.28,
    keys: [
      [
        0.28,
        {
          'hips.py': -0.19,
          'spine.rx': 0.25,
          'neck.rx': -0.1,
          'armR.rx': 0.38,
          'armL.rx': 0.28,
          'foreR.rx': -0.35,
          'foreL.rx': -0.25,
        },
      ],
      [
        0.64,
        {
          'body.py': 0.44,
          'hips.py': 0.04,
          'ftL.y': 0.15,
          'ftR.y': 0.15,
          'ftL.z': -0.12,
          'ftR.z': -0.12,
          'ftL.rx': 0.35,
          'ftR.rx': 0.35,
          'spine.rx': -0.1,
          'armR.rz': -1.45,
          'armL.rz': 1.25,
          'armR.rx': -0.35,
          'armL.rx': -0.25,
          'foreR.rx': -0.4,
          smile: 0.7,
          brows: 0.55,
        },
      ],
      [
        1.0,
        {
          'body.py': 0,
          'hips.py': -0.17,
          'spine.rx': 0.22,
          'armR.rz': -0.25,
          'armL.rz': 0.2,
          'foreR.rx': -0.3,
          smile: 0.4,
        },
      ],
      [1.26, { 'hips.py': 0.02, 'spine.rx': -0.02 }],
    ],
    events: [
      { t: 0.3, type: 'fx', fx: 'dust', at: [0, 0.02, 0.05], count: 5 },
      { t: 1.0, type: 'fx', fx: 'dust', at: [0, 0.02, 0.05], count: 6 },
    ],
  },

  focus: {
    id: 'focus',
    name: 'Skupienie przez monokl',
    shortLabel: 'Skupienie',
    category: 'core',
    status: 'działa',
    description:
      'Krasnoludek przysuwa się ku kamerze, mruży lewe oko, a prawą dłonią przytrzymuje oprawkę monokla na prawym oku, bacznie badając szczegóły.',
    trigger: 'przycisk „Skupienie”',
    message: 'Skupienie… analizuję drobny druk.',
    messageDuration: 3200,
    duration: 3.2,
    blendIn: 0.3,
    blendOut: 0.35,
    keys: [
      [
        0.65,
        {
          'body.pz': 0.28,
          'hips.py': -0.06,
          'spine.rx': 0.2,
          'neck.rx': -0.08,
          'head.rx': 0.06,
          'head.ry': 0.08,
          'handR.ry': -0.5,
          lidL: 0.65,
          lidR: 0.12,
          browL: -0.25,
          browR: 0.45,
          gripR: 0.55,
          ikR: 1,
          look: 0.15,
        },
      ],
      [
        2.45,
        {
          'body.pz': 0.3,
          'hips.py': -0.06,
          'spine.rx': 0.22,
          'neck.rx': -0.08,
          'head.rx': 0.08,
          'head.ry': -0.06,
          'handR.ry': -0.5,
          lidL: 0.68,
          lidR: 0.12,
          browL: -0.25,
          browR: 0.5,
          gripR: 0.55,
          ikR: 1,
          look: 0.15,
        },
      ],
    ],
    ik: {
      R: [
        {
          from: 0,
          to: 3.2,
          effector: 'pinch',
          pole: [-0.7, -0.2, -0.4],
          target: { prop: 'monocle', point: 'monocleKnob' },
        },
      ],
    },
  },

  'walk-forward': makeWalkClip('walk-forward', 'Chód do przodu', 0, 'Chód przód'),
  'walk-back': makeWalkClip('walk-back', 'Chód do tyłu', Math.PI, 'Chód tył'),
  'walk-left': makeWalkClip('walk-left', 'Chód w lewo', -Math.PI / 2, 'Chód lewo'),
  'walk-right': makeWalkClip('walk-right', 'Chód w prawo', Math.PI / 2, 'Chód prawo'),
  'stage-walk-left': makeStageWalkClip(
    'stage-walk-left',
    'Marsz sceniczny — wejście z prawej',
    -Math.PI / 2,
    'Marsz wejście'
  ),
  'stage-walk-right': makeStageWalkClip(
    'stage-walk-right',
    'Marsz sceniczny — wyjście w prawo',
    Math.PI / 2,
    'Marsz wyjście'
  ),

  'dance-conga': {
    id: 'dance-conga',
    name: 'Taniec — La Conga',
    shortLabel: 'Conga',
    category: 'dance',
    status: 'działa',
    description:
      'Rytmiczny krok „raz-dwa-trzy-WYRZUT!” na przemian lewą i prawą nogą do boku, praca bioder, młynek przedramion i unoszące się nutki.',
    trigger: 'przycisk „Conga”',
    message: 'La conga! Przerwa w obradach!',
    messageDuration: 4200,
    duration: 4.4,
    blendIn: 0.28,
    blendOut: 0.35,
    keys: [
      [0.35, { smile: 0.85, brows: 0.4, look: 0.3 }],
      [4.05, { smile: 0.85, brows: 0.4, look: 0.3 }],
    ],
    procedural(t, pose) {
      const env = envelope(t, 0.08, 4.32, 0.32);
      if (env <= 0.0001) return;
      // 8 uderzeń (2 pełne takty po 4 bity: bit 0,1,2 = kroki, bit 3 = wyrzut nogi!).
      const beatFloat = (t / 4.4) * 8;
      const bar = Math.floor(beatFloat / 4); // 0 -> wyrzut L, 1 -> wyrzut R
      const beatInBar = beatFloat - bar * 4;
      const pulse = Math.sin(beatFloat * Math.PI);
      const kickWindow = beatInBar > 2.65 && beatInBar < 3.85
        ? Math.sin(((beatInBar - 2.65) / 1.2) * Math.PI)
        : 0;
      const kickLeft = bar % 2 === 0 ? kickWindow : 0;
      const kickRight = bar % 2 === 1 ? kickWindow : 0;

      pose['hips.py'] = (-0.04 + Math.abs(pulse) * 0.055) * env;
      pose['hips.px'] = (Math.sin(beatFloat * Math.PI * 0.5) * 0.07 - kickLeft * 0.09 + kickRight * 0.09) * env;
      pose['hips.rz'] = (-kickLeft * 0.14 + kickRight * 0.14 + pulse * 0.05) * env;
      pose['body.ry'] = Math.sin((t / 4.4) * TAU) * 0.32 * env;

      pose['ftL.y'] = (kickLeft > 0 ? kickLeft * 0.22 : Math.max(0, pulse) * 0.07) * env;
      pose['ftL.x'] = kickLeft * 0.24 * env;
      pose['ftL.z'] = kickLeft * 0.24 * env;
      pose['ftL.rx'] = -kickLeft * 0.35 * env;

      pose['ftR.y'] = (kickRight > 0 ? kickRight * 0.22 : Math.max(0, -pulse) * 0.07) * env;
      pose['ftR.x'] = -kickRight * 0.24 * env;
      pose['ftR.z'] = kickRight * 0.24 * env;
      pose['ftR.rx'] = -kickRight * 0.35 * env;

      pose['armR.rz'] = (-0.65 - pulse * 0.18) * env;
      pose['armR.rx'] = (-0.75 + Math.cos(beatFloat * Math.PI) * 0.22) * env;
      pose['foreR.rx'] = -1.05 * env;
      pose['armL.rz'] = (0.55 + pulse * 0.15) * env;
      pose['armL.rx'] = (-0.55 - Math.cos(beatFloat * Math.PI) * 0.18) * env;
      pose['foreL.rx'] = -0.85 * env;
      pose['head.rz'] = Math.sin(beatFloat * Math.PI) * 0.1 * env;
    },
    events: [
      { t: 0.7, type: 'fx', fx: 'notes', at: 'head', count: 2 },
      { t: 2.0, type: 'fx', fx: 'notes', at: 'head', count: 2 },
      { t: 3.3, type: 'fx', fx: 'notes', at: 'head', count: 2 },
    ],
  },

  'dance-mahna': {
    id: 'dance-mahna',
    name: 'Taniec — Mahna Mahna',
    shortLabel: 'Mahna Mahna',
    category: 'dance',
    status: 'działa',
    description:
      'Sprężyste muppetowe podskoki na ugiętych kolanach, figlarne kiwanie głową, drganie podkręconych wąsów i śpiewające otwieranie ust do rytmu.',
    trigger: 'przycisk „Mahna Mahna”',
    message: 'Mahna mahna! Tu-tuu tu-du-du!',
    messageDuration: 4200,
    duration: 4.2,
    blendIn: 0.25,
    blendOut: 0.32,
    keys: [
      [0.3, { smile: 0.9, brows: 0.55, mustWiggle: 1, look: 0.4 }],
      [3.9, { smile: 0.9, brows: 0.55, mustWiggle: 1, look: 0.4 }],
    ],
    procedural(t, pose) {
      const env = envelope(t, 0.08, 4.12, 0.3);
      if (env <= 0.0001) return;
      const phase = (t / 4.2) * 12 * Math.PI;
      const bounce = Math.abs(Math.sin(phase));
      const side = Math.sin(phase * 0.5);
      pose['hips.py'] = (-0.09 + bounce * 0.13) * env;
      pose['body.py'] = Math.max(0, Math.sin(phase) - 0.55) * 0.12 * env;
      pose['hips.px'] = side * 0.06 * env;
      pose['spine.rz'] = side * 0.08 * env;
      pose['head.rz'] = -side * 0.22 * env;
      pose['head.ry'] = Math.sin(phase * 0.25) * 0.32 * env;
      pose['head.rx'] = (0.08 - bounce * 0.18) * env;
      pose['armR.rz'] = (-0.75 - bounce * 0.35) * env;
      pose['foreR.rx'] = (-1.15 - side * 0.2) * env;
      pose['armL.rz'] = (0.65 + bounce * 0.28) * env;
      pose['foreL.rx'] = (-0.95 + side * 0.2) * env;
      pose['mouth'] = Math.max(0, Math.sin(phase)) * 0.75 * env;
    },
    events: [
      { t: 0.5, type: 'fx', fx: 'notes', at: 'head', count: 2 },
      { t: 1.8, type: 'fx', fx: 'notes', at: 'head', count: 2 },
      { t: 3.1, type: 'fx', fx: 'notes', at: 'head', count: 2 },
    ],
  },

  'dance-moonwalk': {
    id: 'dance-moonwalk',
    name: 'Taniec — Moonwalk w profilu',
    shortLabel: 'Moonwalk',
    category: 'dance',
    status: 'działa',
    description:
      'Krasnoludek obraca się bokiem w lewo, prawą dłonią przytrzymuje rondo cylindra i wykonuje płynny ślizg Moonwalk do tyłu (jedna stopa wspięta na palcach, druga sunie płasko po parkiecie), po czym wraca przodem.',
    trigger: 'przycisk „Moonwalk”',
    message: 'Hee-hee! Gładko jak po wokandzie!',
    messageDuration: 4200,
    duration: 4.4,
    blendIn: 0.3,
    blendOut: 0.35,
    keys: [
      [
        0.5,
        {
          'body.ry': -Math.PI / 2,
          'body.px': -0.24,
          'spine.rx': 0.08,
          'neck.rx': 0.16,
          'head.rx': 0.24,
          'head.rz': 0.18,
          'handR.rx': -0.2,
          'handR.ry': -0.6,
          gripR: 0.7,
          ikR: 1,
          look: 0,
        },
      ],
      [
        3.85,
        {
          'body.ry': -Math.PI / 2,
          'body.px': 0.26,
          'spine.rx': 0.08,
          'neck.rx': 0.16,
          'head.rx': 0.24,
          'head.rz': 0.18,
          'handR.rx': -0.2,
          'handR.ry': -0.6,
          gripR: 0.7,
          ikR: 1,
          look: 0,
        },
      ],
    ],
    ik: {
      R: [
        {
          from: 0,
          to: 4.4,
          effector: 'grip',
          pole: [-0.7, 0.1, -0.5],
          target: { homeOf: 'hat', point: 'hatGrip' },
        },
      ],
    },
    procedural(t, pose) {
      const env = envelope(t, 0.42, 3.92, 0.28);
      if (env <= 0.0001) return;
      const phase = ((t - 0.42) / 3.5) * 4 * TAU * 0.5;
      const s = Math.sin(phase);
      const lPop = Math.max(0, s);
      const rPop = Math.max(0, -s);
      // Stopa wspięta na palcach stoi w miejscu, a płaska stopa sunie w tył!
      pose['ftL.z'] = -Math.cos(phase) * 0.16 * env;
      pose['ftR.z'] = Math.cos(phase) * 0.16 * env;
      pose['ftL.y'] = lPop * 0.085 * env;
      pose['ftR.y'] = rPop * 0.085 * env;
      pose['ftL.rx'] = lPop * 0.55 * env;
      pose['ftR.rx'] = rPop * 0.55 * env;
      pose['hips.py'] = -0.04 * env;
      pose['armL.rx'] = s * 0.25 * env;
    },
    events: [
      { t: 0.9, type: 'fx', fx: 'notes', at: 'head', count: 2 },
      { t: 2.4, type: 'fx', fx: 'notes', at: 'head', count: 2 },
    ],
  },

  tossCatch: {
    id: 'tossCatch',
    name: 'Podrzut teczki — złapana',
    shortLabel: 'Podrzut (złap)',
    category: 'props',
    status: 'działa',
    lock: true,
    description:
      'Zamach lewą ręką, wyrzut tej samej teczki wysoko w górę z pełnym obrotem w powietrzu, śledzenie jej wzrokiem i sprężyste złapanie z powrotem za uchwyt.',
    trigger: 'przycisk „Podrzut teczki” (~75% szans)',
    message: 'Podrzut… i złapane co do milimetra!',
    messageDuration: 3800,
    duration: 2.45,
    blendIn: 0.2,
    blendOut: 0.3,
    keys: [
      [
        0.24,
        {
          'hips.py': -0.08,
          'spine.rx': 0.12,
          'spine.rz': -0.08,
          'armL.rx': 0.32,
          'armL.rz': 0.15,
          'foreL.rx': -0.25,
          gripL: 0.85,
        },
      ],
      [
        0.44,
        {
          'hips.py': 0.03,
          'spine.rx': -0.08,
          'armL.rx': -1.05,
          'armL.rz': 0.35,
          'foreL.rx': -0.45,
          gripL: 0.1,
          brows: 0.5,
          smile: 0.5,
          look: 0.2,
        },
      ],
      [
        1.0,
        {
          'head.rx': -0.42,
          'head.ry': -0.18,
          eyeY: 0.7,
          'armL.rx': -0.75,
          'armL.rz': 0.32,
          'foreL.rx': -0.55,
          gripL: 0.05,
          brows: 0.65,
          mouth: 0.3,
          look: 0,
        },
      ],
      [
        1.58,
        {
          'head.rx': -0.1,
          'armL.rx': -0.55,
          'armL.rz': 0.25,
          'foreL.rx': -0.45,
          gripL: 0.85,
          smile: 0.8,
          brows: 0.45,
          look: 0.2,
        },
      ],
      [
        1.85,
        {
          'hips.py': -0.07,
          'spine.rz': -0.06,
          'armL.rx': -0.15,
          'foreL.rx': -0.2,
          gripL: 0.85,
          smile: 0.85,
        },
      ],
    ],
    events: [
      {
        t: 0.44,
        type: 'throw',
        prop: 'briefcase',
        to: 'gripL',
        duration: 1.14,
        height: 0.92,
        spin: 1,
        spinAxis: [0, 0, 1],
      },
      { t: 1.62, type: 'fx', fx: 'stars', at: 'gripL', count: 6 },
    ],
  },

  tossDrop: {
    id: 'tossDrop',
    name: 'Podrzut teczki — upadek na podłogę',
    shortLabel: 'Podrzut (upuść)',
    category: 'props',
    status: 'działa',
    lock: true,
    description:
      'Teczka wylatuje wysoko, koziołkuje i spada z odbiciem oraz obłokiem kurzu obok krasnoludka. Mecenas łapie się za powietrze, otwiera szeroko oczy z kropelką potu i spogląda na zgubę.',
    trigger: 'losowo (~25%) przy podrzucie lub przycisk testowy „Upuść teczkę”',
    message: 'Ups! Akta spadły! Kliknij mnie, żeby podnieść teczkę.',
    messageDuration: 6500,
    duration: 2.75,
    blendIn: 0.2,
    blendOut: 0.35,
    keys: [
      [
        0.24,
        {
          'hips.py': -0.08,
          'spine.rx': 0.12,
          'armL.rx': 0.32,
          'foreL.rx': -0.25,
          gripL: 0.85,
        },
      ],
      [
        0.44,
        {
          'hips.py': 0.03,
          'spine.rx': -0.08,
          'armL.rx': -1.1,
          'armL.rz': 0.4,
          'foreL.rx': -0.45,
          gripL: 0.05,
          brows: 0.5,
          look: 0.2,
        },
      ],
      [
        1.05,
        {
          'head.rx': -0.44,
          'head.ry': -0.22,
          eyeY: 0.75,
          'armL.rx': -0.8,
          'armL.rz': 0.45,
          'foreL.rx': -0.4,
          gripL: 0,
          brows: 0.6,
          look: 0,
        },
      ],
      [
        1.68,
        {
          'hips.py': -0.06,
          'spine.rz': -0.1,
          'head.rx': 0.32,
          'head.ry': -0.34,
          eyeX: 0.45,
          eyeY: -0.5,
          'armL.rz': 0.65,
          'armL.rx': -0.35,
          'armR.rz': -0.55,
          'foreR.rx': -0.7,
          lids: -0.32,
          brows: 0.9,
          mouth: 0.78,
          gripL: -0.2,
          look: 0,
        },
      ],
      [
        2.3,
        {
          'head.rx': 0.36,
          'head.ry': -0.32,
          eyeX: 0.4,
          eyeY: -0.45,
          browTilt: -0.65,
          lids: 0.25,
          mouth: 0.2,
          look: 0,
        },
      ],
    ],
    events: [
      {
        t: 0.44,
        type: 'throw',
        prop: 'briefcase',
        to: 'floor',
        duration: 1.22,
        height: 0.98,
        spin: 1.25,
        spinAxis: [0, 0, 1],
        bounce: 0.14,
      },
      { t: 1.68, type: 'fx', fx: 'sweat', at: 'head', duration: 1.1 },
    ],
  },

  pickup: {
    id: 'pickup',
    name: 'Podniesienie teczki z podłogi',
    shortLabel: 'Podnieś teczkę',
    category: 'props',
    status: 'działa',
    lock: true,
    description:
      'Pełny przysiad na ugiętych kolanach i skłon tułowia — lewa dłoń sięga przez IK dokładnie za rączkę leżącej teczki, chwyta ją, unosi łukiem nad podłogę i prostuje sylwetkę.',
    trigger: 'klik w maskotkę lub przycisk „Podnieś teczkę”, gdy teczka leży',
    message: 'Już ją mam! Żaden dokument nie zginął.',
    messageDuration: 3400,
    duration: 1.6,
    blendIn: 0.2,
    blendOut: 0.3,
    keys: [
      [
        0.55,
        {
          'hips.py': -0.28,
          'spine.rx': 0.68,
          'spine.rz': -0.32,
          'spine.ry': -0.15,
          'head.rx': 0.18,
          'head.ry': -0.2,
          gripL: 0.85,
          ikL: 1,
          look: 0,
        },
      ],
      [
        0.92,
        {
          'hips.py': -0.05,
          'spine.rx': 0.14,
          'spine.rz': -0.08,
          'armL.rx': -0.58,
          'armL.rz': 0.35,
          'foreL.rx': -0.55,
          gripL: 0.85,
          ikL: 0,
          smile: 0.65,
          look: 0.3,
        },
      ],
      [1.3, { smile: 0.75, brows: 0.3, gripL: 0.85 }],
    ],
    ik: {
      L: [
        {
          from: 0,
          to: 0.92,
          effector: 'grip',
          pole: [0.7, -0.1, -0.5],
          target: {
            homeOf: 'briefcase',
            socket: 'floor',
            add(t) {
              if (t <= 0.55) return [0, 0, 0];
              const lift = smooth((t - 0.55) / 0.37);
              return [0.06 * lift, 0.42 * lift, 0.18 * lift];
            },
          },
        },
      ],
    },
    events: [{ t: 0.55, type: 'attach', prop: 'briefcase', to: 'gripL', duration: 0.22 }],
  },

  // -------------------------------------------------------------------------
  // NOWE ZŁOŻONE ANIMACJE PRAWNICZE

  monocleInspect: {
    id: 'monocleInspect',
    name: 'Monokl — chuchnięcie, polerowanie i założenie',
    shortLabel: 'Monokl',
    category: 'lawyer',
    status: 'nowa',
    lock: true,
    description:
      'Prawa dłoń zdejmuje monokl z oka (złoty łańcuszek podąża za szkłem w czasie rzeczywistym), mecenas chucha na soczewkę obłoczkiem pary, poleruje ją kolistym ruchem, podnosi pod światło i zakłada z powrotem z uniesieniem brwi.',
    trigger: 'przycisk „Monokl”',
    message: 'Przejrzystość dowodów przede wszystkim!',
    messageDuration: 4200,
    duration: 3.9,
    blendIn: 0.25,
    blendOut: 0.35,
    keys: [
      [0.58, { ...MONOCLE_GRAB_POSE }],
      [
        1.08,
        {
          'head.rx': 0.22,
          'head.ry': -0.08,
          'handR.ry': -0.2,
          mouth: 0.55,
          gripR: 0.6,
          ikR: 1,
          look: 0,
        },
      ],
      [
        1.35,
        {
          'head.rx': 0.2,
          'handR.ry': -0.3,
          gripR: 0.65,
          ikR: 1,
          look: 0,
        },
      ],
      [
        2.25,
        {
          'head.rx': -0.06,
          'head.ry': -0.12,
          'handR.ry': -0.45,
          lidL: 0.55,
          browR: 0.55,
          smile: 0.5,
          gripR: 0.6,
          ikR: 1,
          look: 0,
        },
      ],
      [2.68, { 'head.rx': 0.04, 'handR.ry': -0.48, browR: 0.5, gripR: 0.58, ikR: 1, look: 0 }],
      [3.15, { ...MONOCLE_GRAB_POSE, smile: 0.55 }],
      [3.52, { browR: 0.75, smile: 0.7, ikR: 0.3, gripR: 0.1, look: 0.5 }],
    ],
    ik: {
      R: [
        {
          from: 0,
          to: 0.58,
          effector: 'pinch',
          pole: [-0.7, -0.2, -0.4],
          target: { homeOf: 'monocle', point: 'monocleKnob' },
        },
        {
          from: 0.58,
          to: 2.25,
          effector: 'pinch',
          pole: [-0.7, -0.25, -0.4],
          target: {
            homeOf: 'monocle',
            point: 'monocleKnob',
            add(t) {
              // Zjazd przed usta (0.58..1.08), koliste polerowanie (1.25..2.05), podniesienie pod światło (2.05..2.25)
              if (t < 1.25) {
                const u = smooth((t - 0.58) / 0.45);
                return [0.14 * u, -0.24 * u, 0.08 * u];
              }
              if (t < 2.05) {
                const a = (t - 1.25) * 14;
                return [0.14 + Math.cos(a) * 0.035, -0.28 + Math.sin(a) * 0.035, 0.1];
              }
              const u = smooth((t - 2.05) / 0.2);
              return [0.14 * (1 - u) - 0.05 * u, -0.28 * (1 - u) + 0.06 * u, 0.1 + 0.08 * u];
            },
          },
        },
        {
          from: 2.25,
          to: 3.9,
          effector: 'pinch',
          pole: [-0.7, -0.2, -0.4],
          target: {
            homeOf: 'monocle',
            point: 'monocleKnob',
            add(t) {
              if (t <= 3.15) {
                const u = 1 - smooth((t - 2.68) / 0.47);
                return [-0.05 * u, 0.06 * u, 0.18 * u];
              }
              const r = smooth((t - 3.15) / 0.35);
              return [-0.15 * r, -0.18 * r, 0.04 * r];
            },
          },
        },
      ],
    },
    events: [
      { t: 0.58, type: 'attach', prop: 'monocle', to: 'pinchR' },
      { t: 1.08, type: 'fx', fx: 'puff', at: 'mouth', count: 2 },
      { t: 2.38, type: 'fx', fx: 'stars', at: 'pinchR', count: 4 },
      { t: 3.15, type: 'attach', prop: 'monocle', to: 'monocleHome', duration: 0.14 },
    ],
  },

  pocketWatch: {
    id: 'pocketWatch',
    name: 'Zegarek kieszonkowy — kontrola terminu',
    shortLabel: 'Zegarek',
    category: 'lawyer',
    status: 'nowa',
    lock: true,
    description:
      'Mecenas sięga do kieszonki kamizelki, wyjmuje złoty zegarek na łańcuszku, otwiera wieczko koperty, spogląda na tarczę tupiąc niecierpliwie stopą, zatrzaskuje wieczko i chowa zegarek z powrotem.',
    trigger: 'przycisk „Zegarek”',
    message: 'Termin zawity nie poczeka! Czas na kolejny paragraf.',
    messageDuration: 4200,
    duration: 3.9,
    blendIn: 0.25,
    blendOut: 0.35,
    keys: [
      [0.55, { ...WATCH_GRAB_POSE }],
      [
        1.05,
        {
          'spine.rx': 0.12,
          'head.rx': 0.28,
          'head.ry': -0.18,
          eyeX: -0.2,
          eyeY: -0.45,
          watchLid: 1,
          brows: 0.45,
          ikR: 1,
          look: 0,
        },
      ],
      [
        2.55,
        {
          'spine.rx': 0.12,
          'head.rx': 0.26,
          'head.ry': -0.14,
          eyeX: -0.18,
          eyeY: -0.45,
          watchLid: 1,
          browTilt: 0.35,
          ikR: 1,
          look: 0,
        },
      ],
      [
        2.85,
        {
          'spine.rx': 0.1,
          'head.rx': 0.2,
          'head.ry': -0.12,
          watchLid: 0,
          ikR: 1,
          look: 0.1,
        },
      ],
      [3.3, { ...WATCH_GRAB_POSE, watchLid: 0 }],
    ],
    ik: {
      R: [
        {
          from: 0,
          to: 3.9,
          effector: 'grip',
          pole: [-0.7, -0.3, -0.45],
          target: {
            socket: 'watchHome',
            offset(t) {
              const out = smooth((t - 0.55) / 0.45) * (1 - smooth((t - 2.85) / 0.45));
              return [0.05 * out, 0.17 * out, 0.22 * out];
            },
          },
        },
      ],
    },
    procedural(t, pose) {
      // Niecierpliwe podwójne tupnięcie palcami lewej stopy podczas patrzenia na tarczę.
      const env = envelope(t, 1.2, 2.45, 0.18);
      if (env <= 0) return;
      const tap = Math.max(0, Math.sin((t - 1.2) * 11));
      pose['ftR.y'] = tap * 0.045 * env;
      pose['ftR.rx'] = -tap * 0.28 * env;
      pose['head.rz'] = Math.sin((t - 1.2) * 5.5) * 0.07 * env;
    },
    events: [
      { t: 0.55, type: 'attach', prop: 'watch', to: 'gripR', duration: 0.22 },
      { t: 1.05, type: 'fx', fx: 'stars', at: 'gripR', count: 4 },
      { t: 3.3, type: 'attach', prop: 'watch', to: 'watchHome', duration: 0.16 },
    ],
  },

  readCode: {
    id: 'readCode',
    name: 'Lektura kodeksu — wertowanie i olśnienie',
    shortLabel: 'Kodeks',
    category: 'lawyer',
    status: 'nowa',
    lock: true,
    description:
      'Krasnoludek sięga za połę fraka, wyjmuje oprawny kodeks ze złotym paragrafem, otwiera okładkę, wodzi wzrokiem po wierszach, przewraca kartkę, doznaje olśnienia (żarówka nad głową!), zamyka księgę i chowa ją z powrotem.',
    trigger: 'przycisk „Kodeks”',
    message: 'Art. 42 § 1! Mam dokładną podstawę prawną!',
    messageDuration: 4800,
    duration: 4.6,
    blendIn: 0.25,
    blendOut: 0.35,
    keys: [
      [0.48, { ...BACK_FK_POSE }],
      [
        0.74,
        {
          'armR.rx': -0.25,
          'armR.rz': -0.45,
          'foreR.rx': -0.85,
          bookOpen: 0,
          ikR: 0,
          look: 0.3,
        },
      ],
      [
        1.05,
        {
          'spine.rx': 0.08,
          'head.rx': 0.22,
          bookOpen: 0,
          ikR: 1,
          look: 0,
        },
      ],
      [
        1.45,
        {
          'spine.rx': 0.12,
          'head.rx': 0.28,
          'head.ry': 0.16,
          eyeX: 0.35,
          eyeY: -0.4,
          bookOpen: 1,
          bookPage: 0,
          brows: 0.3,
          ikR: 1,
          look: 0,
        },
      ],
      [
        2.0,
        {
          'spine.rx': 0.12,
          'head.rx': 0.28,
          'head.ry': -0.16,
          eyeX: -0.35,
          eyeY: -0.4,
          bookOpen: 1,
          bookPage: 0,
          brows: 0.35,
          ikR: 1,
          look: 0,
        },
      ],
      [
        2.55,
        {
          'spine.rx': 0.12,
          'head.rx': 0.26,
          'head.ry': 0.14,
          eyeX: 0.3,
          eyeY: -0.38,
          bookOpen: 1,
          bookPage: 1,
          brows: 0.45,
          ikR: 1,
          look: 0,
        },
      ],
      [
        3.05,
        {
          'hips.py': 0.04,
          'spine.rx': -0.04,
          'head.rx': -0.08,
          'head.ry': 0,
          lids: -0.25,
          brows: 0.85,
          smile: 0.9,
          mouth: 0.45,
          bookOpen: 1,
          bookPage: 1,
          ikR: 1,
          look: 0.3,
        },
      ],
      [
        3.55,
        {
          'spine.rx': 0.06,
          'head.rx': 0.12,
          bookOpen: 0,
          bookPage: 0,
          smile: 0.65,
          ikR: 1,
          look: 0.3,
        },
      ],
      [
        3.84,
        {
          'armR.rx': -0.25,
          'armR.rz': -0.45,
          'foreR.rx': -0.85,
          bookOpen: 0,
          ikR: 0,
          look: 0.4,
        },
      ],
      [4.12, { ...BACK_FK_POSE, bookOpen: 0, bookPage: 0 }],
    ],
    ik: {
      R: [
        {
          from: 0.74,
          to: 3.84,
          effector: 'grip',
          pole: [-0.7, -0.3, -0.4],
          target: { joint: 'spine', offset: [-0.04, 0.34, 0.62] },
        },
      ],
    },
    events: [
      { t: 0.48, type: 'attach', prop: 'book', to: 'gripR', visible: true, duration: 0 },
      { t: 2.98, type: 'fx', fx: 'bulb', at: 'head', duration: 1.3 },
      { t: 3.02, type: 'fx', fx: 'stars', at: 'head', count: 10 },
      { t: 4.12, type: 'attach', prop: 'book', to: 'back', visible: false, duration: 0 },
    ],
  },

  gavelVerdict: {
    id: 'gavelVerdict',
    name: 'Wyrok — uderzenie młotkiem sędziowskim',
    shortLabel: 'Wyrok (młotek)',
    category: 'lawyer',
    status: 'nowa',
    lock: true,
    description:
      'Mecenas dobywa rzeźbionego młotka ze złotymi okuciami, unosi go wysoko ze srogim spojrzeniem i dwukrotnie uderza z falą uderzeniową oraz rozbłyskiem gwiazdek, po czym chowa młotek za frak.',
    trigger: 'przycisk „Wyrok (młotek)”',
    message: 'Cisza na sali! Wyrok zapadł — sprawa wygrana!',
    messageDuration: 4500,
    duration: 3.6,
    blendIn: 0.22,
    blendOut: 0.35,
    keys: [
      [0.45, { ...BACK_FK_POSE }],
      [
        0.98,
        {
          'hips.py': 0.02,
          'spine.rx': -0.12,
          'spine.ry': -0.15,
          'armR.rx': -2.05,
          'armR.rz': -0.35,
          'foreR.rx': -0.55,
          'handR.rx': -0.2,
          browTilt: 0.75,
          look: 0.3,
        },
      ],
      [
        1.28,
        {
          'hips.py': -0.09,
          'spine.rx': 0.22,
          'spine.ry': 0.14,
          'head.rx': 0.18,
          'armR.rx': -0.68,
          'armR.rz': 0.18,
          'foreR.rx': -0.78,
          'handR.rx': 0.35,
          browTilt: 0.85,
          mouth: 0.45,
          look: 0.3,
        },
      ],
      [
        1.62,
        {
          'hips.py': 0.01,
          'spine.rx': -0.08,
          'armR.rx': -1.85,
          'armR.rz': -0.25,
          'foreR.rx': -0.55,
          browTilt: 0.75,
          look: 0.3,
        },
      ],
      [
        1.92,
        {
          'hips.py': -0.11,
          'spine.rx': 0.25,
          'spine.ry': 0.16,
          'head.rx': 0.22,
          'armR.rx': -0.65,
          'armR.rz': 0.2,
          'foreR.rx': -0.82,
          'handR.rx': 0.4,
          browTilt: 0.9,
          mouth: 0.55,
          look: 0.3,
        },
      ],
      [
        2.5,
        {
          'spine.rx': 0.06,
          'head.rx': 0.08,
          'armR.rx': -0.5,
          'armR.rz': -0.25,
          'foreR.rx': -0.85,
          browTilt: 0.4,
          smile: 0.6,
          look: 0.5,
        },
      ],
      [3.12, { ...BACK_FK_POSE }],
    ],
    events: [
      { t: 0.45, type: 'attach', prop: 'gavel', to: 'gripR', visible: true, duration: 0 },
      { t: 1.28, type: 'fx', fx: 'ring', at: 'gavelHead', count: 1 },
      { t: 1.28, type: 'fx', fx: 'stars', at: 'gavelHead', count: 7 },
      { t: 1.92, type: 'fx', fx: 'ring', at: 'gavelHead', count: 1 },
      { t: 1.92, type: 'fx', fx: 'stars', at: 'gavelHead', count: 10 },
      { t: 3.12, type: 'attach', prop: 'gavel', to: 'back', visible: false, duration: 0 },
    ],
  },

  objection: {
    id: 'objection',
    name: 'Sprzeciw! — dramatyczne wskazanie palcem',
    shortLabel: 'Sprzeciw!',
    category: 'lawyer',
    status: 'nowa',
    overlayReady: true,
    mask: MASKS.upperR,
    description:
      'Sądowy klasyk: gwałtowne odchylenie w zaskoczeniu, po czym dynamiczny wypad do przodu z wyprostowanym palcem wskazującym wymierzonym prosto w kamerę i złotym pierścieniem mocy.',
    trigger: 'przycisk „Sprzeciw!” (działa też jako nakładka na chód)',
    message: 'SPRZECIW, Wysoki Sądzie! To pytanie jest podchwytliwe!',
    messageDuration: 4200,
    duration: 2.65,
    blendIn: 0.18,
    blendOut: 0.35,
    keys: [
      [
        0.34,
        {
          'hips.py': -0.06,
          'hips.pz': -0.08,
          'spine.rx': -0.18,
          'spine.ry': -0.22,
          'armR.rx': -0.45,
          'armR.rz': -0.6,
          'foreR.rx': -1.45,
          gripR: 0.9,
          lids: -0.32,
          brows: 0.85,
          mouth: 0.35,
        },
      ],
      [
        0.72,
        {
          'ftR.z': 0.18,
          'hips.py': -0.09,
          'hips.pz': 0.12,
          'spine.rx': 0.22,
          'spine.ry': 0.24,
          'head.rx': -0.08,
          'head.ry': -0.14,
          'armR.rx': -1.48,
          'armR.rz': 0.24,
          'foreR.rx': -0.08,
          'handR.ry': -1.4,
          gripR: 0.95,
          pointR: 1,
          browTilt: 0.85,
          lids: -0.18,
          mouth: 0.72,
        },
      ],
      [
        1.95,
        {
          'ftR.z': 0.18,
          'hips.py': -0.08,
          'hips.pz': 0.12,
          'spine.rx': 0.2,
          'spine.ry': 0.22,
          'head.rx': -0.06,
          'head.ry': -0.12,
          'armR.rx': -1.46,
          'armR.rz': 0.22,
          'foreR.rx': -0.08,
          'handR.ry': -1.4,
          gripR: 0.95,
          pointR: 1,
          browTilt: 0.75,
          smile: 0.35,
        },
      ],
    ],
    events: [
      { t: 0.72, type: 'fx', fx: 'ring', at: 'fingertipR', count: 1 },
      { t: 0.72, type: 'fx', fx: 'stars', at: 'fingertipR', count: 9 },
    ],
  },

  eureka: {
    id: 'eureka',
    name: 'Olśnienie — gładzenie brody i pomysł',
    shortLabel: 'Olśnienie',
    category: 'lawyer',
    status: 'nowa',
    description:
      'Krasnoludek z namysłem gładzi swój zapleciony warkocz brody spoglądając w górę, po czym podskakuje z palcem wskazującym uniesionym ku niebu i świecącą żarówką nad cylindrem.',
    trigger: 'przycisk „Olśnienie”',
    message: 'Eureka! Luka w uzasadnieniu!',
    messageDuration: 4000,
    duration: 3.1,
    blendIn: 0.25,
    blendOut: 0.35,
    keys: [
      [
        0.48,
        {
          'head.rx': -0.1,
          'head.rz': 0.16,
          eyeX: 0.45,
          eyeY: 0.45,
          browL: -0.2,
          browR: 0.55,
          gripR: 0.45,
          ikR: 1,
          look: 0,
        },
      ],
      [
        1.35,
        {
          'head.rx': -0.08,
          'head.rz': 0.14,
          eyeX: -0.35,
          eyeY: 0.5,
          browL: -0.2,
          browR: 0.6,
          gripR: 0.55,
          ikR: 1,
          look: 0,
        },
      ],
      [
        1.72,
        {
          'body.py': 0.2,
          'ftL.y': 0.08,
          'ftR.y': 0.08,
          'spine.rx': -0.08,
          'armR.rz': -1.85,
          'armR.rx': -0.45,
          'foreR.rx': -0.25,
          'handR.ry': -1.3,
          gripR: 0.95,
          pointR: 1,
          ikR: 0,
          lids: -0.28,
          brows: 0.85,
          smile: 0.95,
          mouth: 0.5,
          look: 0.4,
        },
      ],
      [
        2.05,
        {
          'body.py': 0,
          'hips.py': -0.09,
          'armR.rz': -1.72,
          'armR.rx': -0.45,
          'foreR.rx': -0.3,
          'handR.ry': -1.3,
          gripR: 0.95,
          pointR: 1,
          ikR: 0,
          brows: 0.7,
          smile: 0.9,
          look: 0.5,
        },
      ],
      [
        2.55,
        {
          'armR.rz': -1.65,
          'armR.rx': -0.42,
          'foreR.rx': -0.32,
          'handR.ry': -1.3,
          gripR: 0.95,
          pointR: 1,
          smile: 0.8,
          'head.rx': 0.1,
        },
      ],
    ],
    ik: {
      R: [
        {
          from: 0,
          to: 1.72,
          effector: 'pinch',
          pole: [-0.7, -0.3, -0.4],
          target: {
            joint: 'beard',
            offset: [-0.04, -0.22, 0.3],
            add(t) {
              return [0, Math.sin(t * 9) * 0.045, 0];
            },
          },
        },
      ],
    },
    events: [
      { t: 1.65, type: 'fx', fx: 'bulb', at: 'head', duration: 1.35 },
      { t: 1.68, type: 'fx', fx: 'stars', at: 'head', count: 10 },
    ],
  },

  courtBow: {
    id: 'courtBow',
    name: 'Ukłon sądowy — pełna etykieta',
    shortLabel: 'Ukłon sądowy',
    category: 'lawyer',
    status: 'nowa',
    description:
      'Dostojny ukłon przed Wysokim Sądem: prawa stopa cofa się o pół kroku, prawa dłoń spoczywa na sercu na kamizelce, a tułów pochyla się głęboko z zamkniętymi powiekami.',
    trigger: 'przycisk „Ukłon sądowy”',
    message: 'Z najwyższym szacunkiem dla Wysokiego Sądu.',
    messageDuration: 3800,
    duration: 3.0,
    blendIn: 0.28,
    blendOut: 0.35,
    keys: [
      [
        0.55,
        {
          'ftR.z': -0.18,
          'hips.pz': -0.04,
          'armR.rx': -0.72,
          'armR.rz': 0.25,
          'foreR.rx': -1.45,
          'foreR.ry': -0.55,
          'handR.ry': -0.5,
          gripR: 0.25,
          smile: 0.45,
        },
      ],
      [
        1.25,
        {
          'ftR.z': -0.18,
          'hips.py': -0.06,
          'hips.pz': -0.1,
          'spine.rx': 0.52,
          'neck.rx': 0.2,
          'head.rx': 0.14,
          'armR.rx': -0.72,
          'armR.rz': 0.25,
          'foreR.rx': -1.45,
          'foreR.ry': -0.55,
          'handR.ry': -0.5,
          gripR: 0.25,
          lids: 0.85,
          smile: 0.5,
          look: 0,
        },
      ],
      [
        2.05,
        {
          'ftR.z': -0.18,
          'hips.py': -0.06,
          'hips.pz': -0.1,
          'spine.rx': 0.5,
          'neck.rx': 0.18,
          'head.rx': 0.12,
          'armR.rx': -0.72,
          'armR.rz': 0.25,
          'foreR.rx': -1.45,
          'foreR.ry': -0.55,
          'handR.ry': -0.5,
          gripR: 0.25,
          lids: 0.85,
          smile: 0.55,
          look: 0,
        },
      ],
      [2.6, { smile: 0.6, brows: 0.25 }],
    ],
  },

  attentive: {
    id: 'attentive',
    name: 'Słucham — oczekiwanie przy otwartym menu',
    shortLabel: 'Słucham',
    category: 'core',
    status: 'nowa',
    description:
      'Naturalna poza aktywnego słuchania po kliknięciu krasnoludka: głowa lekko uniesiona ku menu, zaciekawione brwi, ciepły uśmiech i prawa dłoń oparta przy klapie fraka.',
    trigger: 'otwarcie menu interakcji krasnoludka',
    duration: 3.2,
    loop: true,
    holdStart: true,
    holdEnd: true,
    blendIn: 0.26,
    blendOut: 0.28,
    look: 0.65,
    keys: [
      [
        0,
        {
          'spine.rx': -0.03,
          'neck.rx': -0.08,
          'head.rx': -0.14,
          'head.rz': 0.11,
          'armR.rx': -0.62,
          'armR.rz': 0.18,
          'foreR.rx': -1.22,
          'handR.ry': -0.45,
          gripR: 0.45,
          brows: 0.48,
          smile: 0.68,
          look: 0.65,
        },
      ],
      [
        3.2,
        {
          'spine.rx': -0.03,
          'neck.rx': -0.08,
          'head.rx': -0.14,
          'head.rz': 0.11,
          'armR.rx': -0.62,
          'armR.rz': 0.18,
          'foreR.rx': -1.22,
          'handR.ry': -0.45,
          gripR: 0.45,
          brows: 0.48,
          smile: 0.68,
          look: 0.65,
        },
      ],
    ],
    procedural(t, pose) {
      const p = (t / 3.2) * TAU;
      pose['spine.s'] = Math.sin(p) * 0.008;
      pose['head.rz'] = (pose['head.rz'] || 0) + Math.sin(p) * 0.035;
      pose['hips.py'] = Math.sin(p) * 0.008;
    },
  },

  peekObjection: {
    id: 'peekObjection',
    name: 'Wychylenie zza krawędzi — Sprzeciw!',
    shortLabel: 'Wychylenie: Sprzeciw',
    category: 'lawyer',
    status: 'nowa',
    description:
      'Specjalna animacja do wychylenia zza prawej krawędzi ekranu w trakcie quizu: tułów i głowa wychylają się w lewo ku pytaniu, a prawa ręka wskazuje błąd.',
    trigger: 'błędna odpowiedź podczas quizu',
    message: 'SPRZECIW, Wysoki Sądzie! Sprawdź przesłanki jeszcze raz!',
    messageDuration: 3200,
    duration: 2.35,
    blendIn: 0.18,
    blendOut: 0.28,
    keys: [
      [
        0.38,
        {
          'body.ry': -0.42,
          'hips.px': -0.06,
          'hips.py': -0.06,
          'spine.rz': 0.22,
          'spine.rx': 0.08,
          'neck.rz': 0.1,
          'head.rz': 0.1,
          'head.ry': 0.16,
          'armR.rx': -1.36,
          'armR.rz': -0.28,
          'foreR.rx': -0.14,
          'handR.ry': -1.38,
          gripR: 0.95,
          pointR: 1,
          browTilt: 0.82,
          lids: -0.22,
          mouth: 0.68,
          look: 0,
        },
      ],
      [
        1.78,
        {
          'body.ry': -0.42,
          'hips.px': -0.06,
          'hips.py': -0.05,
          'spine.rz': 0.22,
          'spine.rx': 0.08,
          'neck.rz': 0.1,
          'head.rz': 0.08,
          'head.ry': 0.14,
          'armR.rx': -1.34,
          'armR.rz': -0.26,
          'foreR.rx': -0.14,
          'handR.ry': -1.38,
          gripR: 0.95,
          pointR: 1,
          browTilt: 0.72,
          smile: 0.3,
          look: 0,
        },
      ],
    ],
    events: [
      { t: 0.4, type: 'fx', fx: 'ring', at: 'fingertipR', count: 1 },
      { t: 0.4, type: 'fx', fx: 'stars', at: 'fingertipR', count: 8 },
    ],
  },

  peekWatch: {
    id: 'peekWatch',
    name: 'Wychylenie zza krawędzi — Ostatnia minuta',
    shortLabel: 'Wychylenie: Zegarek',
    category: 'lawyer',
    status: 'nowa',
    lock: true,
    description:
      'Szybkie wychylenie zza prawej krawędzi podczas egzaminu: wyjęcie zegarka kieszonkowego, otwarcie wieczka i ostrzeżenie o kończącym się czasie — dopasowane do czasu wychylenia.',
    trigger: 'ostrzeżenie o ostatniej minucie egzaminu',
    message: 'Uwaga! Została ostatnia minuta na wokandzie!',
    messageDuration: 3200,
    duration: 2.55,
    blendIn: 0.18,
    blendOut: 0.26,
    keys: [
      [0.42, { ...WATCH_GRAB_POSE, 'body.ry': -0.32, 'spine.rz': 0.14 }],
      [
        0.82,
        {
          'body.ry': -0.36,
          'spine.rz': 0.18,
          'spine.rx': 0.12,
          'head.rx': 0.24,
          'head.ry': -0.1,
          watchLid: 1,
          brows: 0.65,
          lids: -0.2,
          mouth: 0.45,
          ikR: 1,
          look: 0,
        },
      ],
      [
        1.75,
        {
          'body.ry': -0.36,
          'spine.rz': 0.18,
          'spine.rx': 0.12,
          'head.rx': 0.12,
          'head.ry': 0.14,
          watchLid: 1,
          browTilt: 0.45,
          ikR: 1,
          look: 0,
        },
      ],
      [2.15, { ...WATCH_GRAB_POSE, 'body.ry': -0.32, 'spine.rz': 0.14, watchLid: 0 }],
    ],
    ik: {
      R: [
        {
          from: 0,
          to: 2.55,
          effector: 'grip',
          pole: [-0.7, -0.3, -0.45],
          target: {
            socket: 'watchHome',
            offset(t) {
              const out = smooth((t - 0.42) / 0.34) * (1 - smooth((t - 1.8) / 0.35));
              return [0.05 * out, 0.17 * out, 0.22 * out];
            },
          },
        },
      ],
    },
    events: [
      { t: 0.42, type: 'attach', prop: 'watch', to: 'gripR', duration: 0.16 },
      { t: 0.82, type: 'fx', fx: 'stars', at: 'gripR', count: 5 },
      { t: 2.15, type: 'attach', prop: 'watch', to: 'watchHome', duration: 0.14 },
    ],
  },

  peekStreak: {
    id: 'peekStreak',
    name: 'Wychylenie zza krawędzi — Seria trafień!',
    shortLabel: 'Wychylenie: Brawo',
    category: 'lawyer',
    status: 'nowa',
    description:
      'Radosne wychylenie zza prawej krawędzi ekranu z kciukiem uniesionym w górę i gwiazdkami uznania po serii poprawnych odpowiedzi.',
    trigger: 'seria min. 4 poprawnych odpowiedzi z rzędu w quizie',
    message: 'Świetna passa! Mecenas bije brawo!',
    messageDuration: 3000,
    duration: 2.25,
    blendIn: 0.18,
    blendOut: 0.28,
    keys: [
      [
        0.38,
        {
          'body.ry': -0.38,
          'hips.px': -0.05,
          'spine.rz': 0.2,
          'head.rz': 0.12,
          'head.ry': 0.14,
          'armR.rx': -1.12,
          'armR.rz': -0.35,
          'foreR.rx': -0.42,
          'handR.ry': -0.95,
          gripR: 0.92,
          thumbR: 1,
          smile: 0.95,
          brows: 0.65,
          look: 0,
        },
      ],
      [
        1.72,
        {
          'body.ry': -0.38,
          'hips.px': -0.05,
          'spine.rz': 0.2,
          'head.rz': 0.1,
          'head.ry': 0.14,
          'armR.rx': -1.1,
          'armR.rz': -0.35,
          'foreR.rx': -0.42,
          'handR.ry': -0.95,
          gripR: 0.92,
          thumbR: 1,
          smile: 0.9,
          brows: 0.55,
          look: 0,
        },
      ],
    ],
    events: [{ t: 0.42, type: 'fx', fx: 'stars', at: 'gripR', count: 10 }],
  },

  sleep: {
    id: 'sleep',
    name: 'Drzemka nad aktami — bezczynność',
    shortLabel: 'Drzemka',
    category: 'core',
    status: 'nowa',
    description:
      'Po dłuższej bezczynności krasnoludek przymyka powieki, opiera brodę na piersi, oddycha głęboko i wypuszcza unoszące się literki „Zzz”.',
    trigger: 'brak aktywności użytkownika przez 75 s lub przycisk „Drzemka”',
    duration: 3.6,
    loop: true,
    holdStart: true,
    holdEnd: true,
    blendIn: 0.6,
    blendOut: 0.25,
    look: 0,
    keys: [
      [
        0,
        {
          'hips.py': -0.04,
          'spine.rx': 0.14,
          'neck.rx': 0.18,
          'head.rx': 0.26,
          'head.rz': 0.1,
          'armR.rz': 0.08,
          'armL.rz': -0.05,
          lids: 0.98,
          brows: -0.18,
          mouth: 0.14,
          look: 0,
        },
      ],
      [
        3.6,
        {
          'hips.py': -0.04,
          'spine.rx': 0.14,
          'neck.rx': 0.18,
          'head.rx': 0.26,
          'head.rz': 0.1,
          'armR.rz': 0.08,
          'armL.rz': -0.05,
          lids: 0.98,
          brows: -0.18,
          mouth: 0.14,
          look: 0,
        },
      ],
    ],
    procedural(t, pose) {
      const p = (t / 3.6) * TAU;
      const breath = Math.sin(p);
      pose['spine.s'] = breath * 0.016;
      pose['spine.rx'] = (pose['spine.rx'] || 0) + breath * 0.03;
      pose['head.rx'] = (pose['head.rx'] || 0) + breath * 0.045;
      pose['mouth'] = 0.12 + Math.max(0, breath) * 0.16;
    },
    events: [
      { t: 0.35, type: 'fx', fx: 'zzz', at: 'head', count: 1 },
      { t: 1.55, type: 'fx', fx: 'zzz', at: 'head', count: 1 },
      { t: 2.75, type: 'fx', fx: 'zzz', at: 'head', count: 1 },
    ],
  },

  wakeUp: {
    id: 'wakeUp',
    name: 'Pobudka! — podskok i poprawienie cylindra',
    shortLabel: 'Pobudka',
    category: 'core',
    status: 'nowa',
    description:
      'Pierwszy ruch kursora wyrywa krasnoludka z drzemki: lekki podskok z szeroko otwartymi oczami, szybkie przytrzymanie ronda cylindra prawą dłonią i powrót do czuwania.',
    trigger: 'ruch kursora / klawisz podczas drzemki lub przycisk „Pobudka”',
    message: 'Już nie śpię, Wysoki Sądzie! Tylko analizowałem z zamkniętymi oczami!',
    messageDuration: 3600,
    duration: 1.75,
    blendIn: 0.14,
    blendOut: 0.3,
    keys: [
      [
        0.24,
        {
          'body.py': 0.13,
          'ftL.y': 0.05,
          'ftR.y': 0.05,
          'spine.rx': -0.08,
          'head.rx': -0.08,
          lids: -0.32,
          brows: 0.85,
          mouth: 0.48,
          look: 0.2,
        },
      ],
      [
        0.55,
        {
          'body.py': 0,
          'hips.py': -0.08,
          ...HAT_GRAB_POSE,
          lids: -0.22,
          brows: 0.7,
          smile: 0.45,
        },
      ],
      [
        1.1,
        {
          ...HAT_GRAB_POSE,
          smile: 0.7,
          brows: 0.45,
        },
      ],
      [1.48, { smile: 0.65, brows: 0.25, look: 0.7 }],
    ],
    ik: {
      R: [
        {
          from: 0,
          to: 1.75,
          effector: 'grip',
          pole: [-0.7, 0.1, -0.5],
          target: { homeOf: 'hat', point: 'hatGrip' },
        },
      ],
    },
  },
};

export const DWARF_CATEGORIES = [
  { id: 'core', label: 'Podstawowe i emocje' },
  { id: 'lawyer', label: 'Prawnicze (nowe)' },
  { id: 'props', label: 'Rekwizyty (cylinder i teczka)' },
  { id: 'locomotion', label: 'Chód kierunkowy' },
  { id: 'dance', label: 'Tańce' },
];

/** Gotowe sekwencje wieloetapowe pokazujące płynne łączenie klipów w kolejkę. */
export const DWARF_PRESET_SEQUENCES = [
  {
    id: 'court-entry',
    label: 'Wejście na salę rozpraw',
    description: 'Podejście do przodu → zdjęcie cylindra z ukłonem → przetarcie monokla.',
    steps: ['walk-forward', 'hatWave', 'monocleInspect'],
    message: 'Mecenas melduje się na sali rozpraw!',
  },
  {
    id: 'trial-verdict',
    label: 'Rozprawa i wyrok',
    description: 'Lektura kodeksu z olśnieniem → dramatyczny „Sprzeciw!” → uderzenie młotkiem.',
    steps: ['readCode', 'objection', 'gavelVerdict'],
    message: 'Na podstawie kodeksu: sprzeciw uwzględniony, wyrok zapadł!',
  },
  {
    id: 'grand-victory',
    label: 'Wygrana sprawa!',
    description: 'Uderzenie młotkiem → celebracja → taniec Conga → ukłon sądowy.',
    steps: ['gavelVerdict', 'celebrate', 'dance-conga', 'courtBow'],
    message: 'Sprawa wygrana w pierwszej instancji! Świętujemy!',
  },
  {
    id: 'busy-counsel',
    label: 'Zabiegany mecenas',
    description: 'Kontrola zegarka → energiczny chód → podrzut i złapanie teczki.',
    steps: ['pocketWatch', 'walk-right', 'tossCatch'],
    message: 'Kolejna wokanda za pięć minut — wszystko pod kontrolą!',
  },
];

/** Gotowe połączenia jednoczesne (warstwa bazowa + nakładka górnej połowy ciała). */
export const DWARF_OVERLAY_PRESETS = [
  {
    id: 'walk-wave',
    label: 'Chód + Machanie',
    base: 'walk-forward',
    overlay: 'wave',
    description: 'Nogi i miednica idą do przodu, a prawa ręka jednocześnie macha na powitanie.',
    message: 'Idę na rozprawę i pozdrawiam po drodze!',
  },
  {
    id: 'walk-objection',
    label: 'Chód + Sprzeciw!',
    base: 'walk-forward',
    overlay: 'objection',
    description: 'Marsz do przodu połączony z dramatycznym wskazaniem palcem.',
    message: 'W biegu zgłaszam sprzeciw!',
  },
  {
    id: 'conga-wave',
    label: 'Conga + Machanie',
    base: 'dance-conga',
    overlay: 'wave',
    description: 'Kroki i wyrzuty nóg La Conga z jednoczesnym machaniem prawą dłonią.',
    message: 'Tańczymy i machamy całej palestrze!',
  },
];
