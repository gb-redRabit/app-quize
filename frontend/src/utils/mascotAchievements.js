import { getDailyProgress } from './mascotProgress';

const sessionTotal = (entry) =>
  (Number(entry?.correct) || 0) + (Number(entry?.wrong) || 0);

function bestPercent(history, filter) {
  let best = 0;
  for (const entry of history || []) {
    if (!entry || !filter(entry)) continue;
    const total = sessionTotal(entry);
    if (total <= 0) continue;
    const pct = Math.round(((Number(entry.correct) || 0) / total) * 100);
    if (pct > best) best = pct;
  }
  return best;
}

/**
 * Odznaki krasnoludka wyliczane z lokalnej historii i odpowiedzi.
 * Zwraca listę gotową do galerii (unlocked + postęp).
 */
export function evaluateMascotAchievements({
  history = [],
  hquestion = [],
  totalQuestions = 0,
} = {}) {
  const sessions = (history || []).filter((entry) => sessionTotal(entry) > 0);
  const answered = sessions.reduce((sum, entry) => sum + sessionTotal(entry), 0);
  const daily = getDailyProgress(history, new Date());
  const bestExam = bestPercent(history, (entry) =>
    String(entry.type || '').toLowerCase().includes('egzamin')
  );
  const bestQuiz = bestPercent(history, (entry) =>
    String(entry.type || '').toLowerCase().includes('quiz')
  );

  const correctIds = new Set();
  for (const item of hquestion || []) {
    if (item && item.correct === true && item.id != null) correctIds.add(String(item.id));
  }
  const mastered =
    totalQuestions > 0
      ? Math.min(100, Math.round((correctIds.size / totalQuestions) * 100))
      : 0;

  return [
    {
      id: 'first-session',
      label: 'Pierwsza sprawa',
      description: 'Ukończ pierwszą sesję quizu lub egzaminu.',
      unlocked: sessions.length >= 1,
      progress: Math.min(sessions.length, 1),
      goal: 1,
      progressText: `${Math.min(sessions.length, 1)}/1 sesji`,
    },
    {
      id: 'answers-50',
      label: 'Pięćdziesiąt akt',
      description: 'Odpowiedz łącznie na 50 pytań.',
      unlocked: answered >= 50,
      progress: Math.min(answered, 50),
      goal: 50,
      progressText: `${Math.min(answered, 50)}/50 pytań`,
    },
    {
      id: 'answers-200',
      label: 'Archiwum mecenasa',
      description: 'Odpowiedz łącznie na 200 pytań.',
      unlocked: answered >= 200,
      progress: Math.min(answered, 200),
      goal: 200,
      progressText: `${Math.min(answered, 200)}/200 pytań`,
    },
    {
      id: 'streak-3',
      label: 'Trzy dni wokandy',
      description: 'Ucz się przez 3 dni z rzędu.',
      unlocked: daily.streak >= 3,
      progress: Math.min(daily.streak, 3),
      goal: 3,
      progressText: `${Math.min(daily.streak, 3)}/3 dni`,
    },
    {
      id: 'streak-7',
      label: 'Tydzień bez przerwy',
      description: 'Ucz się przez 7 dni z rzędu.',
      unlocked: daily.streak >= 7,
      progress: Math.min(daily.streak, 7),
      goal: 7,
      progressText: `${Math.min(daily.streak, 7)}/7 dni`,
    },
    {
      id: 'streak-30',
      label: 'Miesiąc na sali',
      description: 'Ucz się przez 30 dni z rzędu.',
      unlocked: daily.streak >= 30,
      progress: Math.min(daily.streak, 30),
      goal: 30,
      progressText: `${Math.min(daily.streak, 30)}/30 dni`,
    },
    {
      id: 'mastered-50',
      label: 'Pół bazy opanowane',
      description: 'Opanuj co najmniej 50% bazy pytań.',
      unlocked: mastered >= 50,
      progress: Math.min(mastered, 50),
      goal: 50,
      progressText: `${Math.min(mastered, 50)}%/50%`,
    },
    {
      id: 'exam-80',
      label: 'Zdany egzamin',
      description: 'Uzyskaj minimum 80% w egzaminie.',
      unlocked: bestExam >= 80,
      progress: Math.min(bestExam, 80),
      goal: 80,
      progressText: `${Math.min(bestExam, 80)}%/80%`,
    },
    {
      id: 'perfect-quiz',
      label: 'Bezbłędna opinia',
      description: 'Zdobądź 100% w quizie (min. 5 pytań).',
      unlocked: bestQuiz >= 100,
      progress: Math.min(bestQuiz, 100),
      goal: 100,
      progressText: `${Math.min(bestQuiz, 100)}%/100%`,
    },
  ];
}
