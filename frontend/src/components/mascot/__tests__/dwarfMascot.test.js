import { describe, expect, it } from 'vitest';
import { shallowMount } from '@vue/test-utils';
import * as THREE from 'three';
import { buildDwarf, createGradientMap, DWARF_VARIANTS } from '../dwarfModel';
import { createDwarfAnimator } from '../dwarfAnimator';
import {
  DWARF_CLIPS,
  DWARF_OVERLAY_PRESETS,
  DWARF_PRESET_SEQUENCES,
} from '../dwarfAnimations';
import { evaluateOutfitUnlocks } from '../mascotOutfits';
import AdminMascotTab from '@/components/admin/AdminMascotTab.vue';

function buildTestSystem(variant = 'cognac') {
  const gradientMap = createGradientMap(THREE);
  const rig = buildDwarf(THREE, gradientMap, DWARF_VARIANTS[variant]);
  const animator = createDwarfAnimator(THREE, rig, { clips: DWARF_CLIPS });
  return { rig, animator };
}

describe('dwarfModel — personalizacja', () => {
  it('buduje muszkę i sezonową czapkę bez błędów', () => {
    const gradientMap = createGradientMap(THREE);
    const rig = buildDwarf(THREE, gradientMap, DWARF_VARIANTS.cognac, {
      seasonalHat: true,
      bowTie: true,
    });
    const names = [];
    rig.root.traverse((object) => {
      if (object.name) names.push(object.name);
    });
    expect(names).toContain('prop:hat');
    expect(rig.joints.tie).toBeTruthy();
    expect(rig.props.hat.children.length).toBeGreaterThan(2);
  });
});

function capturePositions(rig) {
  const v = new THREE.Vector3();
  const snap = {};
  for (const jointName of ['head', 'handR', 'handL', 'footR', 'footL']) {
    snap[`joint:${jointName}`] = rig.joints[jointName].getWorldPosition(v).clone();
  }
  for (const [propName, propObj] of Object.entries(rig.props)) {
    if (propObj.visible) {
      snap[`prop:${propName}`] = propObj.getWorldPosition(v).clone();
    }
  }
  return snap;
}

describe('dwarfModel & dwarfAnimator 3D rig', () => {
  it('buduje pełny rig z palcami, twarzą, łańcuszkami i rekwizytami dla każdego wariantu', () => {
    for (const key of Object.keys(DWARF_VARIANTS)) {
      const { rig } = buildTestSystem(key);
      expect(rig.props.hat).toBeTruthy();
      expect(rig.props.monocle).toBeTruthy();
      expect(rig.props.briefcase).toBeTruthy();
      expect(rig.props.watch).toBeTruthy();
      expect(rig.props.book).toBeTruthy();
      expect(rig.props.gavel).toBeTruthy();
      expect(rig.chains.monocle.beads.length).toBeGreaterThan(10);
      expect(rig.chains.watch.beads.length).toBeGreaterThan(10);
      for (const jointName of [
        'hips',
        'spine',
        'neck',
        'head',
        'armL',
        'armR',
        'foreL',
        'foreR',
        'handL',
        'handR',
        'thumbR',
        'indexR',
        'lidL',
        'lidR',
        'browL',
        'browR',
        'mustL',
        'mustR',
        'mouth',
        'beardTip',
        'tailL',
        'tailR',
        'tie',
      ]) {
        expect(rig.joints[jointName]).toBeTruthy();
      }
    }
  });

  it('hatWave faktycznie chwyta rondo cylindra, zdejmuje go z głowy i zakłada bez skoków', () => {
    const { rig, animator } = buildTestSystem();
    const v1 = new THREE.Vector3();
    const v2 = new THREE.Vector3();

    // Przed chwytem cylinder jest na głowie
    animator.seek('hatWave', 0.2);
    expect(animator.info().props.hat).toBe('hatHome');

    // Tuż przed przepięciem prawa dłoń dotyka punktu chwytu na rondzie (< 1 cm)
    animator.seek('hatWave', 0.64);
    const grabGap = rig.sockets.gripR
      .getWorldPosition(v1)
      .distanceTo(rig.propParts.hatGrip.getWorldPosition(v2));
    expect(grabGap).toBeLessThan(0.015);

    // W trakcie ukłonu cylinder faktycznie znajduje się w prawej dłoni
    animator.seek('hatWave', 1.65);
    expect(animator.info().props.hat).toBe('gripR');

    // Po zakończeniu animacji cylinder wraca dokładnie na głowę
    animator.seek('hatWave', 3.6);
    expect(animator.info().props.hat).toBe('hatHome');
  });

  it('wszystkie klipy odtwarzają się płynnie w 60 FPS bez NaN i bez przeskoków pozy lub rekwizytów', () => {
    const { rig, animator } = buildTestSystem();
    const dt = 1 / 60;

    for (const [id, clip] of Object.entries(DWARF_CLIPS)) {
      animator.reset();
      if (id === 'pickup') {
        animator.attachProp('briefcase', 'floor', { duration: 0 });
      }
      animator.play(id, { force: true });
      animator.update(0);
      let prev = capturePositions(rig);
      let maxDelta = 0;

      const totalTime = clip.duration + 0.5;
      for (let t = dt; t <= totalTime; t += dt) {
        animator.update(dt);
        const cur = capturePositions(rig);
        for (const [key, pos] of Object.entries(cur)) {
          expect(Number.isFinite(pos.x)).toBe(true);
          expect(Number.isFinite(pos.y)).toBe(true);
          expect(Number.isFinite(pos.z)).toBe(true);
          if (prev[key]) {
            maxDelta = Math.max(maxDelta, pos.distanceTo(prev[key]));
          }
        }
        prev = cur;
      }

      // Brak skoków animacyjnych (w 60 FPS nawet szybkie machnięcie młotkiem < 0.14 jedn./klatkę)
      expect(maxDelta).toBeLessThan(0.14);

      const propsState = animator.info().props;
      expect(propsState.hat).toBe('hatHome');
      expect(propsState.monocle).toBe('monocleHome');
      expect(propsState.watch).toBe('watchHome');
      expect(rig.props.book.visible).toBe(false);
      expect(rig.props.gavel.visible).toBe(false);
      expect(propsState.briefcase).toBe(id === 'tossDrop' ? 'floor' : 'gripL');
    }
  });

  it('obsługuje zdejmowanie monokla, wyjmowanie zegarka, kodeksu i młotka', () => {
    const { rig, animator } = buildTestSystem();

    animator.seek('monocleInspect', 1.5);
    expect(animator.info().props.monocle).toBe('pinchR');

    animator.seek('pocketWatch', 1.8);
    expect(animator.info().props.watch).toBe('gripR');
    expect(rig.propParts.watchLid.rotation.x).toBeGreaterThan(1.5);

    animator.seek('readCode', 2.6);
    expect(animator.info().props.book).toBe('gripR');
    expect(rig.props.book.visible).toBe(true);
    expect(rig.propParts.bookR.rotation.y).toBeGreaterThan(-0.1);

    animator.seek('gavelVerdict', 1.3);
    expect(animator.info().props.gavel).toBe('gripR');
    expect(rig.props.gavel.visible).toBe(true);

    // Wychylenie z zegarkiem mieści się w 2.55 s i odkłada zegarek przed schowaniem za krawędź
    animator.seek('peekWatch', 1.1);
    expect(animator.info().props.watch).toBe('gripR');
    animator.seek('peekWatch', 2.4);
    expect(animator.info().props.watch).toBe('watchHome');

    // Drzemka wypuszcza literki Zzz nad głową
    animator.seek('sleep', 0.8);
    expect(rig.fx.pools.zzz.some((z) => z.visible)).toBe(true);
  });

  it('odblokowuje prestiżowe stroje crimson i supreme na podstawie postępów użytkownika', () => {
    const start = evaluateOutfitUnlocks({ hquestion: [], history: [], totalQuestions: 100 });
    expect(start.find((o) => o.key === 'cognac').unlocked).toBe(true);
    expect(start.find((o) => o.key === 'crimson').unlocked).toBe(false);
    expect(start.find((o) => o.key === 'supreme').unlocked).toBe(false);

    const fiveSessions = evaluateOutfitUnlocks({
      hquestion: [],
      history: Array.from({ length: 5 }, () => ({ correct: 3, wrong: 2 })),
      totalQuestions: 100,
    });
    expect(fiveSessions.find((o) => o.key === 'crimson').unlocked).toBe(true);
    expect(fiveSessions.find((o) => o.key === 'supreme').unlocked).toBe(false);

    const aceExam = evaluateOutfitUnlocks({
      hquestion: [],
      history: [{ correct: 19, wrong: 1 }],
      totalQuestions: 100,
    });
    expect(aceExam.find((o) => o.key === 'supreme').unlocked).toBe(true);
  });

  it('łączy animacje w wieloetapowe sekwencje i nakładki warstwowe bez przeskoków', () => {
    const { rig, animator } = buildTestSystem();
    const dt = 1 / 60;

    for (const preset of DWARF_PRESET_SEQUENCES) {
      animator.reset();
      animator.sequence(preset.steps, { force: true });
      const total =
        preset.steps.reduce((sum, stepId) => sum + DWARF_CLIPS[stepId].duration, 0) + 0.6;
      animator.update(0);
      let prev = capturePositions(rig);
      let maxDelta = 0;

      for (let t = dt; t <= total; t += dt) {
        animator.update(dt);
        const cur = capturePositions(rig);
        for (const [key, pos] of Object.entries(cur)) {
          if (prev[key]) maxDelta = Math.max(maxDelta, pos.distanceTo(prev[key]));
        }
        prev = cur;
      }

      expect(maxDelta).toBeLessThan(0.14);
      expect(animator.info().clip).toBe('idle');
    }

    for (const ov of DWARF_OVERLAY_PRESETS) {
      animator.reset();
      animator.play(ov.base, { force: true });
      animator.overlay(ov.overlay);
      animator.update(0.5);
      expect(animator.info().clip).toBe(ov.base);
      expect(animator.info().overlay).toBe(ov.overlay);
    }
  });
});

describe('AdminMascotTab', () => {
  it('wyświetla wszystkie nowe animacje, gotowe sekwencje oraz kreator łączenia w zakładce admina', async () => {
    const played = [];
    const sequences = [];
    const overlays = [];

    const wrapper = shallowMount(AdminMascotTab, {
      global: {
        stubs: {
          BaseButton: {
            emits: ['click'],
            template: '<button type="button" @click="$emit(\'click\')"><slot /></button>',
          },
          DwarfLawyerMascot: {
            template: '<div data-testid="dwarf-mascot-stub"></div>',
            methods: {
              playClip(id) {
                played.push(id);
              },
              hatWave() {
                played.push('hatWave');
              },
              celebrate() {
                played.push('celebrate');
              },
              playSequence(steps, opts) {
                sequences.push({ steps, opts });
              },
              playOverlay(base, overlay) {
                overlays.push({ base, overlay });
              },
              setSpeed() {},
              resetPose() {},
            },
          },
        },
      },
    });

    expect(wrapper.text()).toContain('Idle — oddech i mruganie');
    expect(wrapper.text()).toContain('Monokl');
    expect(wrapper.text()).toContain('Zegarek');
    expect(wrapper.text()).toContain('Kodeks');
    expect(wrapper.text()).toContain('Wyrok (młotek)');
    expect(wrapper.text()).toContain('Sprzeciw!');
    expect(wrapper.text()).toContain('Olśnienie');
    expect(wrapper.text()).toContain('Ukłon sądowy');

    const buttons = wrapper.findAll('button');
    await buttons.find((b) => b.text().trim() === 'Kodeks').trigger('click');
    await buttons.find((b) => b.text().trim() === 'Cylinder').trigger('click');
    expect(played).toEqual(['readCode', 'hatWave']);

    await wrapper.get('[data-testid="preset-seq-court-entry"]').trigger('click');
    expect(sequences[0].steps).toEqual(['walk-forward', 'hatWave', 'monocleInspect']);

    await buttons.find((b) => b.text().trim() === 'Chód + Machanie').trigger('click');
    expect(overlays[0]).toEqual({ base: 'walk-forward', overlay: 'wave' });
  });
});
