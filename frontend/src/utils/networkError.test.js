import { describe, expect, it } from 'vitest';
import { isNetworkError } from './networkError';

describe('isNetworkError', () => {
  it('rozpoznaje błąd sieci po request lub kodzie', () => {
    expect(isNetworkError({ request: {} })).toBe(true);
    expect(isNetworkError({ code: 'ERR_NETWORK' })).toBe(true);
  });

  it('nie traktuje odpowiedzi serwera jako błędu sieci', () => {
    expect(isNetworkError({ response: { status: 400 }, request: {} })).toBe(false);
  });

  it('nie traktuje zwykłego błędu kodu jako błędu sieci', () => {
    expect(isNetworkError(new TypeError('boom'))).toBe(false);
  });
});
