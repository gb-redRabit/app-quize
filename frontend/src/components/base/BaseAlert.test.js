// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import BaseAlert from './BaseAlert.vue';

async function mountAlert() {
  const wrapper = mount(BaseAlert, { attachTo: document.body });
  await nextTick();
  return wrapper;
}

describe('BaseAlert – pasek postępu operacji', () => {
  it('pokazuje deterministyczny postęp i aktualizuje wartość', async () => {
    const wrapper = await mountAlert();

    wrapper.vm.showProgress('info', 'Importowanie pytań…', 0);
    await nextTick();

    expect(wrapper.find('[role="status"]').exists()).toBe(true);
    expect(wrapper.text()).toContain('Importowanie pytań…');

    const bar = wrapper.find('[role="progressbar"]');
    expect(bar.exists()).toBe(true);
    expect(bar.attributes('aria-valuemin')).toBe('0');
    expect(bar.attributes('aria-valuemax')).toBe('100');
    expect(bar.attributes('aria-valuenow')).toBe('0');

    wrapper.vm.updateProgress(42, 'Przetwarzanie pliku…');
    await nextTick();

    expect(wrapper.find('[role="progressbar"]').attributes('aria-valuenow')).toBe('42');
    expect(wrapper.find('[role="progressbar"]').attributes('aria-valuetext')).toBe('42%');
    expect(wrapper.text()).toContain('Przetwarzanie pliku…');

    wrapper.unmount();
  });

  it('obsługuje tryb nieokreślony i ogranicza wartość do 0–100', async () => {
    const wrapper = await mountAlert();

    wrapper.vm.showProgress('warning', 'Usuwanie…', null);
    await nextTick();

    let bar = wrapper.find('[role="progressbar"]');
    expect(bar.attributes('aria-valuenow')).toBeUndefined();
    expect(bar.attributes('aria-valuetext')).toBe('Przetwarzanie');
    expect(bar.find('.progress-indeterminate').exists()).toBe(true);

    wrapper.vm.updateProgress(140);
    await nextTick();
    expect(wrapper.find('[role="progressbar"]').attributes('aria-valuenow')).toBe('100');

    wrapper.vm.updateProgress(-5);
    await nextTick();
    expect(wrapper.find('[role="progressbar"]').attributes('aria-valuenow')).toBe('0');

    wrapper.unmount();
  });

  it('ukrywa pasek po zakończeniu i ignoruje spóźnione aktualizacje', async () => {
    const wrapper = await mountAlert();

    wrapper.vm.showProgress('info', 'Eksportowanie…', null);
    await nextTick();
    expect(wrapper.find('[role="progressbar"]').exists()).toBe(true);

    wrapper.vm.hideProgress();
    await nextTick();
    expect(wrapper.find('[role="progressbar"]').exists()).toBe(false);
    expect(wrapper.find('[role="status"]').exists()).toBe(false);

    wrapper.vm.updateProgress(50, 'Spóźniona aktualizacja');
    await nextTick();
    expect(wrapper.find('[role="progressbar"]').exists()).toBe(false);
    expect(wrapper.text()).not.toContain('Spóźniona aktualizacja');

    wrapper.unmount();
  });

  it('zwykły toast nie renderuje paska postępu', async () => {
    const wrapper = await mountAlert();

    wrapper.vm.showProgress('info', 'Operacja…', 10);
    await nextTick();
    expect(wrapper.find('[role="progressbar"]').exists()).toBe(true);

    wrapper.vm.show('success', 'Zapisano', 0);
    await nextTick();

    expect(wrapper.find('[role="alert"]').exists()).toBe(true);
    expect(wrapper.find('[role="progressbar"]').exists()).toBe(false);
    expect(wrapper.text()).toContain('Zapisano');

    wrapper.unmount();
  });

  it('hideProgress nie chowa zwykłego toastu pokazanego po zakończeniu operacji', async () => {
    const wrapper = await mountAlert();

    wrapper.vm.showProgress('info', 'Operacja…', null);
    await nextTick();
    wrapper.vm.show('success', 'Zapisano', 0);
    await nextTick();

    wrapper.vm.hideProgress();
    await nextTick();

    expect(wrapper.find('[role="alert"]').exists()).toBe(true);
    expect(wrapper.text()).toContain('Zapisano');
    expect(wrapper.find('[role="progressbar"]').exists()).toBe(false);

    wrapper.unmount();
  });
});
