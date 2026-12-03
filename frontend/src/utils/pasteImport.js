/**
 * Parser i narzędzia do importu pytań wklejonych z Excela / Google Sheets.
 * Obsługuje TSV (schowek arkusza) oraz CSV z polami w cudzysłowach.
 */

const COLUMN_ALIASES = {
  question: ['pytanie', 'question', 'tresc', 'treść', 'tresc pytania'],
  a: ['odp a', 'odpowiedz a', 'odpowiedź a', 'answer a', 'a'],
  correctA: ['poprawna a', 'correct a', 'czy poprawna a'],
  b: ['odp b', 'odpowiedz b', 'odpowiedź b', 'answer b', 'b'],
  correctB: ['poprawna b', 'correct b', 'czy poprawna b'],
  c: ['odp c', 'odpowiedz c', 'odpowiedź c', 'answer c', 'c'],
  correctC: ['poprawna c', 'correct c', 'czy poprawna c'],
  category: ['kategoria', 'category'],
  description: ['opis', 'description', 'podstawa', 'podstawa prawna', 'opis / podstawa prawna'],
  note: ['notatka', 'note'],
};

const HEADER_ONLY_ALIASES = new Set([
  ...COLUMN_ALIASES.question,
  ...COLUMN_ALIASES.correctA,
  ...COLUMN_ALIASES.correctB,
  ...COLUMN_ALIASES.correctC,
  ...COLUMN_ALIASES.category,
  ...COLUMN_ALIASES.description,
  ...COLUMN_ALIASES.note,
]);

function isHeaderRow(values) {
  const normalized = values.map(normalizeHeader);
  const matches = normalized.filter((value) => HEADER_ONLY_ALIASES.has(value));
  return (
    matches.length >= 2 ||
    normalized.some((value) => ['pytanie', 'question'].includes(value))
  );
}

export const DUPLICATE_COLUMNS = [
  { key: 'question', label: 'Pytanie' },
  { key: 'a', label: 'Odpowiedź A' },
  { key: 'b', label: 'Odpowiedź B' },
  { key: 'c', label: 'Odpowiedź C' },
  { key: 'category', label: 'Kategoria' },
  { key: 'description', label: 'Opis' },
];

export const DUPLICATE_COLORS = [
  'bg-rose-100 border-rose-300 dark:bg-rose-900/40 dark:border-rose-700',
  'bg-amber-100 border-amber-300 dark:bg-amber-900/40 dark:border-amber-700',
  'bg-emerald-100 border-emerald-300 dark:bg-emerald-900/40 dark:border-emerald-700',
  'bg-sky-100 border-sky-300 dark:bg-sky-900/40 dark:border-sky-700',
  'bg-violet-100 border-violet-300 dark:bg-violet-900/40 dark:border-violet-700',
  'bg-orange-100 border-orange-300 dark:bg-orange-900/40 dark:border-orange-700',
  'bg-teal-100 border-teal-300 dark:bg-teal-900/40 dark:border-teal-700',
  'bg-fuchsia-100 border-fuchsia-300 dark:bg-fuchsia-900/40 dark:border-fuchsia-700',
];

function normalizeHeader(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function detectDelimiter(text) {
  const firstLine = String(text || '').split(/\r?\n/)[0] || '';
  if (firstLine.includes('\t')) return '\t';
  if (firstLine.includes(';')) return ';';
  return ',';
}

/** Rozbija tekst z polami w cudzysłowach; obsługuje też \n w polach. */
export function parseDelimited(text, delimiter = detectDelimiter(text)) {
  const source = String(text || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"' && source[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      quoted = true;
    } else if (char === delimiter) {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (char !== '\r') {
      field += char;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

function findHeaderMapping(headerRow) {
  const normalized = headerRow.map(normalizeHeader);
  const mapping = {};
  for (const [field, aliases] of Object.entries(COLUMN_ALIASES)) {
    const index = normalized.findIndex((value) => aliases.includes(value));
    if (index !== -1) mapping[field] = index;
  }
  return mapping;
}

export function parseCorrectValue(value) {
  const normalized = normalizeHeader(value);
  return ['true', '1', 'tak', 'yes', 'x', 'poprawna'].includes(normalized);
}

function pickCorrect(flags) {
  if (flags.correctA) return 'a';
  if (flags.correctB) return 'b';
  if (flags.correctC) return 'c';
  return '';
}

export function parsePastedTable(text) {
  const parsed = parseDelimited(text).filter((row) =>
    row.some((value) => String(value || '').trim() !== '')
  );
  if (parsed.length === 0) return { rows: [], hasHeader: false };

  const hasHeader = isHeaderRow(parsed[0]);
  const mapping = hasHeader ? findHeaderMapping(parsed[0]) : {};
  let dataRows = parsed;
  if (hasHeader) dataRows = parsed.slice(1);

  const rows = dataRows.map((values, index) => {
    const get = (field, fallbackIndex) => {
      const indexToUse = mapping[field] ?? fallbackIndex;
      return String(values[indexToUse] ?? '').trim();
    };

    const flags = {
      correctA: parseCorrectValue(get('correctA', 2)),
      correctB: parseCorrectValue(get('correctB', 4)),
      correctC: parseCorrectValue(get('correctC', 6)),
    };

    return {
      id: `paste-${index + 1}`,
      question: get('question', 0),
      a: get('a', 1),
      b: get('b', 3),
      c: get('c', 5),
      correct: pickCorrect(flags),
      category: get('category', 7),
      description: get('description', 8),
      note: get('note', 9),
    };
  });

  return { rows, hasHeader };
}

export function normalizeDuplicateValue(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Zwraca mapę rowId -> kolor oraz listę grup duplikatów.
 * Duplikaty liczone są tylko po wybranych kolumnach.
 */
export function markDuplicateGroups(rows, columns) {
  const selected = Array.isArray(columns) ? columns : [];
  if (selected.length === 0) return { colors: {}, groups: [] };

  const buckets = new Map();
  for (const row of rows) {
    const values = selected.map((column) => normalizeDuplicateValue(row?.[column]));
    if (values.every((value) => !value)) continue;
    const key = values.join('\u0001');
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(String(row.id));
  }

  const colors = {};
  const groups = [];
  let colorIndex = 0;
  for (const ids of buckets.values()) {
    if (ids.length < 2) continue;
    const color = colorIndex % DUPLICATE_COLORS.length;
    colorIndex += 1;
    groups.push({ ids, color });
    for (const id of ids) colors[id] = color;
  }

  return { colors, groups };
}

export function duplicateRowIds(groups) {
  const ids = new Set();
  for (const group of groups || []) {
    for (const id of group.ids || []) ids.add(String(id));
  }
  return ids;
}

export function rowsToApiPayload(rows) {
  return (rows || []).map((row) => {
    const correct = ['a', 'b', 'c'].includes(row.correct) ? row.correct : 'a';
    return {
      question: row.question,
      answer_a: { answer: row.a, isCorret: correct === 'a' },
      answer_b: { answer: row.b, isCorret: correct === 'b' },
      answer_c: { answer: row.c, isCorret: correct === 'c' },
      category: row.category,
      description: row.description,
      note: row.note,
    };
  });
}
