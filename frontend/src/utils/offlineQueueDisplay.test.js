import { describe, it, expect } from 'vitest';
import {
  describeQueueOperation,
  formatQueueBytes,
  formatQueueTimestamp,
  getQueueSummary,
  truncateQueueText,
} from './offlineQueueDisplay';

const queuedAt = new Date('2026-12-02T10:15:00.000Z').getTime();

describe('offlineQueueDisplay', () => {
  it('podsumowuje liczbę i rozmiar operacji według typu', () => {
    const entries = [
      { type: 'hquestion', payload: { id: 1 }, queuedAt },
      { type: 'hquestion', payload: { id: 2 }, queuedAt },
      { type: 'question-create', payload: { question: 'Nowe?' }, queuedAt },
    ];

    const summary = getQueueSummary(entries);

    expect(summary.total).toBe(3);
    expect(summary.byType).toEqual({ hquestion: 2, 'question-create': 1 });
    expect(summary.bytes).toBeGreaterThan(0);
  });

  it('opisuje odpowiedź na pytanie', () => {
    const result = describeQueueOperation({
      type: 'hquestion',
      payload: { id: 42, correct: false, category: 'Prawo karne' },
    });

    expect(result.label).toBe('Odpowiedź');
    expect(result.title).toBe('Odpowiedź na pytanie #42');
    expect(result.detail).toContain('Prawo karne');
    expect(result.detail).toContain('błędna');
  });

  it('opisuje wynik quizu i egzaminu', () => {
    const quiz = describeQueueOperation({
      type: 'history',
      payload: {
        type: 'quiz',
        category: 'all',
        correct: 8,
        wrong: 2,
        data: '2026-12-01T12:00:00.000Z',
      },
    });
    const exam = describeQueueOperation({
      type: 'history',
      payload: { type: 'exam', category: 'Test', correct: 5, wrong: 1 },
    });

    expect(quiz.title).toBe('Wynik quizu: 8/10');
    expect(quiz.detail).toContain('wszystkie kategorie');
    expect(exam.title).toBe('Wynik egzaminu: 5/6');
    expect(exam.detail).toContain('Test');
  });

  it('opisuje operacje na pytaniach i import Excel', () => {
    const created = describeQueueOperation({
      type: 'question-create',
      payload: { question: '  Nowe   pytanie?  ', category: 'Test' },
    });
    const updated = describeQueueOperation({
      type: 'question-update',
      payload: { ID: 7, question: 'Zmienione?', category: 'Test' },
    });
    const deleted = describeQueueOperation({
      type: 'question-delete',
      payload: { ID: 8 },
    });
    const imported = describeQueueOperation({
      type: 'import-excel',
      payload: { name: 'pytania.xlsx', size: 2048 },
    });

    expect(created.title).toBe('Nowe pytanie: Nowe pytanie?');
    expect(updated.title).toBe('Edycja pytania #7: Zmienione?');
    expect(deleted.title).toBe('Usunięcie pytania #8');
    expect(imported.title).toBe('Import Excel: pytania.xlsx');
    expect(imported.detail).toContain('2.0 KB');
  });

  it('opisuje nowe typy kolejki: import z arkusza i grupy kategorii', () => {
    const rows = describeQueueOperation({
      type: 'import-rows',
      payload: { name: 'wklejone-3-pytan.json', count: 3, size: 2048 },
    });
    const groups = describeQueueOperation({
      type: 'category-groups-update',
      payload: { groups: [{ key: 'a' }, { key: 'b' }] },
    });
    const profile = describeQueueOperation({
      type: 'profile-update',
      payload: { option: 'dark', settings: { examLength: 100 } },
    });
    const categoryHistory = describeQueueOperation({
      type: 'clear-category-history',
      payload: { category: 'Prawo karne' },
    });
    const clearHistory = describeQueueOperation({
      type: 'clear-history',
      payload: { clearHistory: true },
    });

    expect(rows.label).toBe('Import z arkusza');
    expect(rows.title).toBe('Import z arkusza: wklejone-3-pytan.json');
    expect(rows.detail).toContain('Pytania: 3');
    expect(groups.label).toBe('Grupy kategorii');
    expect(groups.detail).toBe('Grupy: 2');
    expect(profile.title).toContain('motyw');
    expect(profile.title).toContain('preferencje nauki');
    expect(categoryHistory.title).toBe('Czyszczenie historii: Prawo karne');
    expect(clearHistory.title).toBe('Czyszczenie całej historii');
  });

  it('nie wywraca się na uszkodzonym wpisie', () => {
    const result = describeQueueOperation({ type: 'question-update', payload: null });

    expect(result.title).toBe('Edycja pytania #?');
    expect(result.label).toBe('Edycja pytania');
  });

  it('formatuje rozmiar i datę kolejki', () => {
    expect(formatQueueBytes(0)).toBe('0 B');
    expect(formatQueueBytes(900)).toBe('900 B');
    expect(formatQueueBytes(1536)).toBe('1.5 KB');
    expect(formatQueueBytes(2 * 1024 * 1024)).toBe('2.0 MB');
    expect(formatQueueTimestamp(queuedAt)).not.toBe('nieznany czas');
    expect(formatQueueTimestamp(null)).toBe('nieznany czas');
  });

  it('skraca długie treści i normalizuje spacje', () => {
    expect(truncateQueueText('  a   b  ')).toBe('a b');
    expect(truncateQueueText('x'.repeat(20), 10)).toHaveLength(10);
    expect(truncateQueueText('x'.repeat(20), 10).endsWith('…')).toBe(true);
    expect(truncateQueueText(null)).toBe('');
  });
});
