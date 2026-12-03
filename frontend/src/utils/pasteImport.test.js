import { describe, expect, it } from 'vitest';
import {
  duplicateRowIds,
  markDuplicateGroups,
  parsePastedTable,
  rowsToApiPayload,
} from './pasteImport';

describe('pasteImport', () => {
  it('parsuje TSV z nagłówkami i flagami poprawnych odpowiedzi', () => {
    const text = [
      'Pytanie\tOdp A\tPoprawna A\tOdp B\tPoprawna B\tOdp C\tPoprawna C\tKategoria\tOpis',
      'Pytanie 1?\tA1\ttrue\tB1\tfalse\tC1\tfalse\tTest\tOpis 1',
      'Pytanie 2?\tA2\tfalse\tB2\ttrue\tC2\tfalse\tTest\tOpis 2',
    ].join('\n');

    const { rows, hasHeader } = parsePastedTable(text);

    expect(hasHeader).toBe(true);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      question: 'Pytanie 1?',
      a: 'A1',
      b: 'B1',
      c: 'C1',
      correct: 'a',
      category: 'Test',
      description: 'Opis 1',
    });
    expect(rows[1].correct).toBe('b');
  });

  it('parsuje CSV z polami w cudzysłowach i przecinkami', () => {
    const text =
      'question,a,correct a,b,correct b,c,correct c,category,description\n' +
      '"Pytanie, z przecinkiem?",A,true,B,false,C,false,Test,"Opis, też"';

    const { rows } = parsePastedTable(text);

    expect(rows).toHaveLength(1);
    expect(rows[0].question).toBe('Pytanie, z przecinkiem?');
    expect(rows[0].description).toBe('Opis, też');
    expect(rows[0].correct).toBe('a');
  });

  it('obsługuje wklejenie bez nagłówków w ustalonej kolejności', () => {
    const { rows, hasHeader } = parsePastedTable(
      'Pytanie?\tA\ttrue\tB\tfalse\tC\tfalse\tTest\tOpis'
    );

    expect(hasHeader).toBe(false);
    expect(rows[0]).toMatchObject({
      question: 'Pytanie?',
      correct: 'a',
      category: 'Test',
    });
  });

  it('oznacza duplikaty tylko po wybranych kolumnach', () => {
    const rows = [
      { id: '1', question: 'To samo?', a: 'A', b: 'B', c: 'C' },
      { id: '2', question: 'To samo?', a: 'X', b: 'Y', c: 'Z' },
      { id: '3', question: 'Inne?', a: 'A', b: 'B', c: 'C' },
      { id: '4', question: 'Inne?', a: 'A', b: 'B', c: 'C' },
    ];

    const byQuestion = markDuplicateGroups(rows, ['question']);
    expect(byQuestion.groups).toHaveLength(2);
    expect(byQuestion.colors['1']).toBe(byQuestion.colors['2']);
    expect(byQuestion.colors['3']).toBe(byQuestion.colors['4']);
    expect(byQuestion.colors['1']).not.toBe(byQuestion.colors['3']);

    const byQuestionAndAnswer = markDuplicateGroups(rows, ['question', 'a']);
    expect(byQuestionAndAnswer.groups).toHaveLength(1);
    expect(byQuestionAndAnswer.colors['3']).toBe(byQuestionAndAnswer.colors['4']);
    expect(byQuestionAndAnswer.colors['1']).toBeUndefined();

    expect(duplicateRowIds(byQuestion.groups).size).toBe(4);
  });

  it('normalizuje duplikaty ignorując wielkość liter i interpunkcję', () => {
    const rows = [
      { id: '1', question: 'Czy to samo?!', a: '', b: '', c: '' },
      { id: '2', question: 'czy TO samo', a: '', b: '', c: '' },
    ];
    const result = markDuplicateGroups(rows, ['question']);
    expect(result.groups).toHaveLength(1);
  });

  it('mapuje wiersze na payload API bez ID', () => {
    const payload = rowsToApiPayload([
      {
        question: 'Pytanie?',
        a: 'A',
        b: 'B',
        c: 'C',
        correct: 'c',
        category: 'Test',
        description: 'Opis',
        note: 'Notatka',
      },
    ]);

    expect(payload[0]).toEqual({
      question: 'Pytanie?',
      answer_a: { answer: 'A', isCorret: false },
      answer_b: { answer: 'B', isCorret: false },
      answer_c: { answer: 'C', isCorret: true },
      category: 'Test',
      description: 'Opis',
      note: 'Notatka',
    });
    expect(payload[0]).not.toHaveProperty('ID');
  });
});
