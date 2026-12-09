import { describe, it, expect } from 'vitest';
import { dayKey, getDailyProgress, getWeakestCategory } from './mascotProgress';

const now = new Date(2026, 11, 9, 12, 0, 0); // 9 grudnia 2026, lokalnie

function at(daysAgo, hour = 10) {
  const date = new Date(now);
  date.setDate(date.getDate() - daysAgo);
  date.setHours(hour, 0, 0, 0);
  return date.toISOString();
}

describe('dayKey', () => {
  it('zwraca lokalny klucz dnia', () => {
    expect(dayKey(now)).toBe('2026-12-09');
    expect(dayKey('niepoprawna data')).toBeNull();
  });
});

describe('getDailyProgress', () => {
  it('liczy dzisiejsze odpowiedzi i serię dni', () => {
    const history = [
      { data: at(0), correct: 4, wrong: 1 },
      { data: at(1), correct: 2, wrong: 2 },
      { data: at(2), correct: 1, wrong: 0 },
      { data: at(4), correct: 3, wrong: 0 },
    ];
    expect(getDailyProgress(history, now)).toEqual({
      answered: 5,
      streak: 3,
      activeToday: true,
    });
  });

  it('przed pierwszą sesją dnia podtrzymuje wczorajszą serię', () => {
    const history = [{ data: at(1), correct: 2, wrong: 1 }];
    expect(getDailyProgress(history, now)).toEqual({
      answered: 0,
      streak: 1,
      activeToday: false,
    });
  });

  it('pomija sesje bez odpowiedzi i błędne daty', () => {
    const history = [
      { data: at(0), correct: 0, wrong: 0 },
      { data: 'zły-format', correct: 3, wrong: 1 },
      null,
    ];
    expect(getDailyProgress(history, now)).toEqual({
      answered: 0,
      streak: 0,
      activeToday: false,
    });
  });
});

describe('getWeakestCategory', () => {
  it('zwraca kategorię z najniższą skutecznością', () => {
    expect(
      getWeakestCategory({
        'Prawo karne': { correct: 4, total: 5 },
        'Prawo cywilne': { correct: 1, total: 4 },
      })
    ).toMatchObject({ category: 'Prawo cywilne', correct: 1, total: 4 });
  });

  it('ignoruje kategorie bez odpowiedzi', () => {
    expect(getWeakestCategory({ Puste: { correct: 0, total: 0 } })).toBeNull();
    expect(getWeakestCategory({})).toBeNull();
  });
});
