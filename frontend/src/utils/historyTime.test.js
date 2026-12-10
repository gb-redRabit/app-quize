import { describe, it, expect } from 'vitest';
import { buildAnswerDurations } from './historyTime';

describe('buildAnswerDurations', () => {
  it('liczy delty dla czasów względnych (nowy format)', () => {
    expect(buildAnswerDurations([5, 12, 20], 1760000000)).toEqual([5, 7, 8]);
  });

  it('odejmuje start dla czasów absolutnych (stary format)', () => {
    expect(buildAnswerDurations([1760000005, 1760000012, 1760000020], 1760000000)).toEqual([
      5, 7, 8,
    ]);
  });

  it('zwraca pustą listę dla braku danych lub śmieci', () => {
    expect(buildAnswerDurations([], 0)).toEqual([]);
    expect(buildAnswerDurations(null, 0)).toEqual([]);
    expect(buildAnswerDurations([1, 'x'], 0)).toEqual([]);
  });

  it('nie daje ujemnych czasów po zmianie zegara', () => {
    expect(buildAnswerDurations([10, 8, 15], 0)).toEqual([10, 0, 7]);
  });
});
