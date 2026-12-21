import { describe, expect, it } from 'vitest';
import { safeJsonParse } from './safeJson';

describe('safeJsonParse', () => {
  it('parsuje poprawny JSON', () => {
    expect(safeJsonParse('{"a":1}', null)).toEqual({ a: 1 });
    expect(safeJsonParse('[1,2]', null)).toEqual([1, 2]);
  });

  it('zwraca fallback przy uszkodzonym wpisie i pustej wartości', () => {
    expect(safeJsonParse('{zepsuty', {})).toEqual({});
    expect(safeJsonParse('', [])).toEqual([]);
    expect(safeJsonParse(null, null)).toBeNull();
  });
});
