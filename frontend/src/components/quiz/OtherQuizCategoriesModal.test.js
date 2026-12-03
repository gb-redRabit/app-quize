import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import OtherQuizCategoriesModal from './OtherQuizCategoriesModal.vue';

const categoryStats = {
  A: { correct: 1, wrong: 1, notDone: 2 },
  B: { correct: 2, wrong: 0, notDone: 3 },
};

function mountModal(props = {}) {
  return mount(OtherQuizCategoriesModal, {
    props: {
      show: true,
      categories: ['A', 'B'],
      categoryStats,
      ...props,
    },
    global: {
      stubs: {
        BaseModal: {
          template: '<div><slot name="header" /><slot /><slot name="footer" /></div>',
        },
        BaseButton: {
          props: ['disabled'],
          emits: ['click'],
          template:
            '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
        },
      },
    },
  });
}

function startButton(wrapper) {
  return wrapper.findAll('button').find((button) => button.text().includes('Rozpocznij'));
}

describe('OtherQuizCategoriesModal', () => {
  it('pozwala wybrać wiele kategorii i emituje liczbę pytań', async () => {
    const wrapper = mountModal();
    const checkboxes = wrapper.findAll('input[type="checkbox"]');

    expect(checkboxes).toHaveLength(2);
    expect(startButton(wrapper).attributes('disabled')).toBeDefined();

    await checkboxes[0].setValue(true);
    await checkboxes[1].setValue(true);

    expect(wrapper.text()).toContain('dostępne 6 pytań');
    expect(wrapper.text()).toContain('rozpocznie się 6');

    await startButton(wrapper).trigger('click');
    expect(wrapper.emitted('start-quiz')).toEqual([[['A', 'B'], 6]]);
  });

  it('ogranicza liczbę pytań do dostępnej puli i pozwala ją zmienić', async () => {
    const wrapper = mountModal();
    await wrapper.findAll('input[type="checkbox"]')[0].setValue(true);

    const count = wrapper.find('#custom-set-count');
    expect(await count.element.value).toBe('3');

    await count.setValue('2');
    await startButton(wrapper).trigger('click');
    expect(wrapper.emitted('start-quiz')).toEqual([[['A'], 2]]);
  });

  it('„Zaznacz wszystkie” wybiera całą listę, a „Wyczyść” zeruje wybór', async () => {
    const wrapper = mountModal();
    const buttons = wrapper.findAll('button');
    const selectAll = buttons.find((button) => button.text() === 'Zaznacz wszystkie');
    const clear = buttons.find((button) => button.text() === 'Wyczyść');

    await selectAll.trigger('click');
    expect(wrapper.findAll('input[type="checkbox"]').every((box) => box.element.checked)).toBe(
      true
    );

    await clear.trigger('click');
    expect(
      wrapper.findAll('input[type="checkbox"]').some((box) => box.element.checked)
    ).toBe(false);
    expect(startButton(wrapper).attributes('disabled')).toBeDefined();
  });
});
