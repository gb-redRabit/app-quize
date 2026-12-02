// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { ADMIN_QUESTION_PREFS_KEY, useAdminQuestionPrefs } from './useAdminQuestionPrefs';

describe('useAdminQuestionPrefs', () => {
  beforeEach(() => {
    localStorage.clear();
    useAdminQuestionPrefs().resetPrefs();
  });

  it('domyślnie ma wyłączone auto-edycję i auto-oznaczanie', () => {
    const { prefs } = useAdminQuestionPrefs();
    expect(prefs.autoEdit).toBe(false);
    expect(prefs.autoMarkChecked).toBe(false);
  });

  it('zapisuje i odczytuje preferencje z localStorage', () => {
    const { prefs, setPref } = useAdminQuestionPrefs();

    setPref('autoEdit', true);
    setPref('autoMarkChecked', true);

    expect(prefs.autoEdit).toBe(true);
    expect(prefs.autoMarkChecked).toBe(true);
    expect(JSON.parse(localStorage.getItem(ADMIN_QUESTION_PREFS_KEY))).toEqual({
      autoEdit: true,
      autoMarkChecked: true,
    });
  });

  it('ignoruje nieznane klucze i resetuje do wartości domyślnych', () => {
    const { prefs, setPref, resetPrefs } = useAdminQuestionPrefs();

    setPref('unknown', true);
    setPref('autoEdit', true);
    resetPrefs();

    expect(prefs.autoEdit).toBe(false);
    expect(prefs.autoMarkChecked).toBe(false);
  });

  it('współdzieli stan między konsumentami', () => {
    const first = useAdminQuestionPrefs();
    const second = useAdminQuestionPrefs();

    first.setPref('autoMarkChecked', true);

    expect(second.prefs.autoMarkChecked).toBe(true);
  });
});
