import apiClient from '@/api';
import { queueQuestionUpdate } from '@/services/offlineSync';
import { isNetworkError } from '@/utils/networkError';

function checkedPayload(question) {
  const payload = {
    ...question,
    flagged: true,
    bad: false,
    unknown: false,
  };
  delete payload._id;
  delete payload.__v;
  delete payload.__pending;
  delete payload.answer_d;
  if (question?.updatedAt) payload.expectedUpdatedAt = question.updatedAt;
  return payload;
}

/**
 * Oznacza pytanie jako sprawdzone (i zdejmuje „Złe”/„Nie wiem”).
 * Online zapisuje od razu, offline odkłada aktualizację do kolejki.
 * Zwraca lokalnie zaktualizowany obiekt, żeby UI mogło od razu pokazać status.
 */
export async function markQuestionChecked(question) {
  if (!question?.ID) return question;

  const local = { ...question, flagged: true, bad: false, unknown: false };
  const payload = checkedPayload(question);

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    queueQuestionUpdate({ ...payload, ID: question.ID });
    return local;
  }

  try {
    const response = await apiClient.silentPut(`/questions/${question.ID}`, payload);
    return response?.data || local;
  } catch (error) {
    if (isNetworkError(error)) {
      queueQuestionUpdate({ ...payload, ID: question.ID });
      return local;
    }
    throw error;
  }
}
