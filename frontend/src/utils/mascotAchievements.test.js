import { describe, it, expect } from 'vitest';
import { evaluateMascotAchievements } from './mascotAchievements';

const today = new Date();
function dateDaysAgo(days) {
  const date = new Date(today);
  date.setDate(date.getDate() - days);
  date.setHours(10, 0, 0, 0);
  return date.toISOString();
}

function byId(list, id) {
  return list.find((item) => item.id === id);
}

describe('evaluateMascotAchievements', () => {
  it('na starcie wszystkie odznaki są zablokowane poza licznikami', () => {
    const list = evaluateMascotAchievements({ history: [], hquestion: [], totalQuestions: 0 });
    expect(list.length).toBeGreaterThan(5);
    expect(list.every((item) => item.unlocked === false)).toBe(true);
  });

  it('odblokowuje odznaki za serię, liczbę odpowiedzi i egzaminy', () => {
    const history = [
      { data: dateDaysAgo(0), correct: 4, wrong: 1, type: 'quiz' },
      { data: dateDaysAgo(1), correct: 5, wrong: 0, type: 'quiz' },
      { data: dateDaysAgo(2), correct: 4, wrong: 1, type: 'egzamin' },
      { data: dateDaysAgo(3), correct: 18, wrong: 2, type: 'quiz' },
      { data: dateDaysAgo(4), correct: 10, wrong: 2, type: 'quiz' },
      { data: dateDaysAgo(5), correct: 3, wrong: 1, type: 'egzamin' },
      { data: dateDaysAgo(6), correct: 3, wrong: 0, type: 'egzamin' },
      { data: dateDaysAgo(7), correct: 2, wrong: 0, type: 'quiz' },
    ];
    const hquestion = Array.from({ length: 5 }, (_, index) => ({
      id: index + 1,
      correct: true,
      category: 'E2E',
    }));
    const list = evaluateMascotAchievements({ history, hquestion, totalQuestions: 10 });

    expect(byId(list, 'first-session').unlocked).toBe(true);
    expect(byId(list, 'answers-50').unlocked).toBe(true);
    expect(byId(list, 'streak-3').unlocked).toBe(true);
    expect(byId(list, 'mastered-50').unlocked).toBe(true);
    expect(byId(list, 'exam-80').unlocked).toBe(true);
    expect(byId(list, 'perfect-quiz').unlocked).toBe(true);
    expect(byId(list, 'answers-200').unlocked).toBe(false);
  });
});
