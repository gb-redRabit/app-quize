/**
 * Zamienia zapisane czasy odpowiedzi na czasy trwania każdej odpowiedzi.
 * Obsługuje dwa formaty historyczne:
 * - nowsze wpisy: sekundy od startu sesji (np. 5, 12, 20),
 * - starsze wpisy: absolutne sekundy epoch (np. 1760000005).
 */
export function buildAnswerDurations(questionTimes, startedAtSeconds) {
  if (!Array.isArray(questionTimes) || questionTimes.length === 0) return [];
  const times = questionTimes.map(Number);
  if (times.some((time) => !Number.isFinite(time))) return [];

  const start = Number(startedAtSeconds);
  const isAbsolute = times[0] > 1e9;
  const first =
    isAbsolute && Number.isFinite(start) && start > 0
      ? Math.max(0, times[0] - start)
      : Math.max(0, times[0]);

  const durations = [first];
  for (let index = 1; index < times.length; index += 1) {
    durations.push(Math.max(0, times[index] - times[index - 1]));
  }
  return durations;
}
