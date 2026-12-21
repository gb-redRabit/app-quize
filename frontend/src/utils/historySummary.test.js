import { describe, expect, it } from 'vitest';
import {
  toHistorySummary,
  needsHistoryDetails,
  mergeHistoryWithLocalDetails,
} from './historySummary';

describe('toHistorySummary', () => {
  it('usuwa listę odpowiedzi i czasy, zachowując resztę pól i znacznik summary', () => {
    const entry = {
      sessionId: 's1',
      clientId: 'c1',
      type: 'quiz',
      category: 'Prawo',
      correct: 8,
      wrong: 2,
      data: '2026-11-26T10:00:00.000Z',
      list: [{ id_questions: 1, answer: 'answer_a' }],
      questionTimes: [1, 2, 3],
    };

    expect(toHistorySummary(entry)).toEqual({
      sessionId: 's1',
      clientId: 'c1',
      type: 'quiz',
      category: 'Prawo',
      correct: 8,
      wrong: 2,
      data: '2026-11-26T10:00:00.000Z',
      summary: true,
    });
  });

  it('nie tworzy kopii listy/czasów (nie mutuje wejścia)', () => {
    const entry = { type: 'egzamin', list: [{ id_questions: 1 }], questionTimes: [1] };
    toHistorySummary(entry);

    expect(entry.list).toHaveLength(1);
    expect(entry.questionTimes).toHaveLength(1);
  });

  it('przepuszcza wartości puste i niepoprawne', () => {
    expect(toHistorySummary(null)).toBeNull();
    expect(toHistorySummary(undefined)).toBeUndefined();
    expect(toHistorySummary('x')).toBe('x');
  });
});

describe('needsHistoryDetails', () => {
  it('wymaga doczytania dla wpisu summary i lokalnego podsumowania z ID', () => {
    expect(needsHistoryDetails({ summary: true, list: [] })).toBe(true);
    expect(needsHistoryDetails({ sessionId: 's1' })).toBe(true);
    expect(needsHistoryDetails({ clientId: 'c1' })).toBe(true);
  });

  it('nie wymaga doczytania, gdy wpis ma pełną listę', () => {
    expect(needsHistoryDetails({ list: [{ id_questions: 1 }], sessionId: 's1' })).toBe(false);
    expect(needsHistoryDetails(null)).toBe(false);
  });
});

describe('mergeHistoryWithLocalDetails', () => {
  it('zachowuje lokalne pełne szczegóły przy odświeżeniu podsumowań z serwera', () => {
    const previous = [
      {
        sessionId: 's1',
        clientId: 'c1',
        type: 'quiz',
        list: [{ id_questions: 1, answer: 'answer_a', correct: true }],
        questionTimes: [4],
      },
    ];
    const incoming = [
      {
        sessionId: 's1',
        clientId: 'c1',
        type: 'quiz',
        correct: 1,
        summary: true,
        list: [{ id_questions: 1, correct: true }],
      },
    ];

    const merged = mergeHistoryWithLocalDetails(incoming, previous);

    expect(merged[0].summary).toBe(false);
    expect(merged[0].list[0].answer).toBe('answer_a');
    expect(merged[0].questionTimes).toEqual([4]);
    expect(merged[0].correct).toBe(1);
  });

  it('dopasowuje optymistyczny wpis po clientId i dodaje sessionId z serwera', () => {
    const previous = [
      {
        clientId: 'c1',
        type: 'quiz',
        list: [{ id_questions: 2, answer: 'answer_b', correct: false }],
        questionTimes: [7],
      },
    ];
    const incoming = [
      {
        sessionId: 's9',
        clientId: 'c1',
        type: 'quiz',
        summary: true,
        list: [{ id_questions: 2, correct: false }],
      },
    ];

    const merged = mergeHistoryWithLocalDetails(incoming, previous);

    expect(merged[0].sessionId).toBe('s9');
    expect(merged[0].list[0].answer).toBe('answer_b');
    expect(merged[0].questionTimes).toEqual([7]);
  });

  it('zostawia podsumowanie bez lokalnych szczegółów', () => {
    const incoming = [
      { sessionId: 's1', summary: true, list: [{ id_questions: 1, correct: true }] },
    ];
    expect(mergeHistoryWithLocalDetails(incoming, [])).toEqual(incoming);
  });
});
