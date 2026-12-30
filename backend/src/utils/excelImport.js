const ExcelJS = require("exceljs");
const unzipper = require("unzipper");
const { Readable } = require("stream");

const BATCH_SIZE = 1000;
const MAX_ERRORS = 10;
// Limit rozpakowanego archiwum chroni proces przed zip-bombą.
// 160 MB pozwala na arkusz z 30k pytań w formacie .xlsx.
const MAX_UNCOMPRESSED_BYTES = 160 * 1024 * 1024;
const MAX_ROWS_PER_SHEET = 35000;

function badRequest(message) {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
}

/**
 * Sprawdza sumaryczny rozmiar po rozpakowaniu, zanim parser wczyta arkusz.
 * `unzipper.Open.buffer` czyta tylko katalog archiwum.
 */
async function inspectArchive(buffer) {
  let directory;
  try {
    directory = await unzipper.Open.buffer(buffer);
  } catch {
    throw badRequest("Nieprawidłowy plik .xlsx");
  }

  const total = directory.files.reduce(
    (sum, file) => sum + (file.uncompressedSize || 0),
    0
  );
  if (total > MAX_UNCOMPRESSED_BYTES) {
    throw badRequest("Arkusz rozpakowuje się do zbyt dużego rozmiaru");
  }
  return directory;
}

/**
 * Wybiera ścieżkę strumieniową tylko dla układów ZIP, które WorkbookReader
 * obsługuje stabilnie:
 * 1. workbook.xml, rels i sharedStrings przed pierwszym arkuszem (typowy Excel),
 * 2. pojedynczy arkusz bez sharedStrings z workbook.xml na końcu (nasz eksport).
 * W innych układach (np. wieloarkuszowy eksport ExcelJS z workbook.xml na końcu)
 * reader wywraca się na brakującym modelu — wtedy zostaje klasyczny `xlsx.load`.
 */
function canUseStreamingReader(directory) {
  const names = (directory?.files || []).map((file) =>
    String(file?.path || file?.name || "").replace(/^\/+/, "")
  );
  const workbookIndex = names.indexOf("xl/workbook.xml");
  if (workbookIndex === -1) return false;
  const relsIndex = names.indexOf("xl/_rels/workbook.xml.rels");
  const sharedStringsIndex = names.indexOf("xl/sharedStrings.xml");
  const sheetIndexes = names
    .map((name, index) => (/^xl\/worksheets\/sheet\d+\.xml$/.test(name) ? index : -1))
    .filter((index) => index !== -1);
  if (sheetIndexes.length === 0) return true;

  const firstSheetIndex = sheetIndexes[0];
  const standardOrder =
    workbookIndex < firstSheetIndex &&
    relsIndex !== -1 &&
    relsIndex < firstSheetIndex &&
    (sharedStringsIndex === -1 || sharedStringsIndex < firstSheetIndex);
  if (standardOrder) return true;

  const singleSheetExport =
    sheetIndexes.length === 1 &&
    workbookIndex > firstSheetIndex &&
    (sharedStringsIndex === -1 || sharedStringsIndex > firstSheetIndex);
  return singleSheetExport;
}

function normalizeHeader(value) {
  return String(value || "")
    .replace(/ł/g, "l")
    .replace(/Ł/g, "L")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

const ALIASES = {
  question: ["question", "pytanie", "tresc pytania", "tresc"],
  answer_a: ["answer_a", "odpowiedz a", "odpowiedz_a", "a"],
  answer_b: ["answer_b", "odpowiedz b", "odpowiedz_b", "b"],
  answer_c: ["answer_c", "odpowiedz c", "odpowiedz_c", "c"],
  category: ["category", "kategoria", "nr pytania"],
  description: ["description", "opis", "podstawa prawna", "podstawa"],
  letter: [
    "odpowiedz",
    "prawidlowa odpowiedz",
    "incorect",
    "incorrect",
    "correct",
    "poprawna",
  ],
  correct_a: ["poprawna a", "correct a", "is_correct_a", "is_corret_a", "iscorret_a"],
  correct_b: ["poprawna b", "correct b", "is_correct_b", "is_corret_b", "iscorret_b"],
  correct_c: ["poprawna c", "correct c", "is_correct_c", "is_corret_c", "iscorret_c"],
};

function detectColumns(headerRow) {
  const byName = new Map();
  headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    byName.set(normalizeHeader(cell.text), colNumber);
  });

  const cols = {};
  for (const [key, aliases] of Object.entries(ALIASES)) {
    for (const alias of aliases) {
      if (byName.has(alias)) {
        cols[key] = byName.get(alias);
        break;
      }
    }
  }

  if (!cols.question || !cols.answer_a || !cols.answer_b || !cols.answer_c) {
    return null;
  }
  if (!cols.letter && !cols.correct_a && !cols.correct_b && !cols.correct_c) {
    return null;
  }
  return cols;
}

function cellText(row, columnNumber) {
  if (!columnNumber) return "";
  const cell = row.getCell(columnNumber);
  const text = typeof cell.text === "string" ? cell.text : String(cell.value ?? "");
  // Usuwamy NUL z arkusza — świadomie dopasowujemy znak kontrolny.
  // eslint-disable-next-line no-control-regex
  return text.replace(/\u0000/g, "").trim();
}

function parseBoolean(value) {
  const normalized = normalizeHeader(value);
  return ["true", "1", "tak", "prawda", "x", "yes"].includes(normalized);
}

function normalizeString(value, maxLength) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  return maxLength ? text.slice(0, maxLength) : text;
}

function answersFromFlags(row, cols) {
  const flags = {
    a: cols.correct_a ? parseBoolean(cellText(row, cols.correct_a)) : false,
    b: cols.correct_b ? parseBoolean(cellText(row, cols.correct_b)) : false,
    c: cols.correct_c ? parseBoolean(cellText(row, cols.correct_c)) : false,
  };
  const count = Number(flags.a) + Number(flags.b) + Number(flags.c);
  return count === 1 ? flags : null;
}

function answersFromLetter(row, cols) {
  const letter = cellText(row, cols.letter).toUpperCase().charAt(0);
  if (!["A", "B", "C"].includes(letter)) return null;
  return {
    a: letter === "A",
    b: letter === "B",
    c: letter === "C",
  };
}

function createImportAccumulator({ onBatch, startId }) {
  let nextId = startId;
  let added = 0;
  let skipped = 0;
  let batch = [];
  const sheets = [];
  const errors = [];

  const flush = async () => {
    if (!batch.length) return;
    await onBatch(batch);
    added += batch.length;
    batch = [];
  };

  const recordError = (sheet, rowNumber, reason, question) => {
    if (errors.length >= MAX_ERRORS) return;
    errors.push({ sheet, row: rowNumber, reason, question: String(question || "").slice(0, 120) });
  };

  const beginSheet = (name) => {
    const current = { name, rows: 0, added: 0, skipped: 0 };
    sheets.push(current);
    return { current, cols: null, headerSeen: false };
  };

  const handleRow = async (state, row) => {
    const { current } = state;
    const sheetName = current.name;

    if (!state.headerSeen) {
      state.headerSeen = true;
      state.cols = detectColumns(row);
      return;
    }

    const cols = state.cols;
    if (!cols) return;

    current.rows += 1;

    const question = normalizeString(cellText(row, cols.question), 5000);
    const answerA = normalizeString(cellText(row, cols.answer_a), 2000);
    const answerB = normalizeString(cellText(row, cols.answer_b), 2000);
    const answerC = normalizeString(cellText(row, cols.answer_c), 2000);

    if (!question || !answerA || !answerB || !answerC) {
      skipped += 1;
      current.skipped += 1;
      return;
    }

    const correct = cols.letter
      ? answersFromLetter(row, cols)
      : answersFromFlags(row, cols);

    if (!correct) {
      skipped += 1;
      current.skipped += 1;
      recordError(sheetName, row.number, "Brak jednoznacznej poprawnej odpowiedzi", question);
      return;
    }

    const category =
      normalizeString(cellText(row, cols.category), 200) || normalizeString(sheetName, 200);
    const description = normalizeString(cellText(row, cols.description), 2000);

    batch.push({
      ID: nextId++,
      question,
      answer_a: { answer: answerA, isCorret: correct.a },
      answer_b: { answer: answerB, isCorret: correct.b },
      answer_c: { answer: answerC, isCorret: correct.c },
      category,
      description,
      flagged: false,
      bad: false,
      unknown: false,
      note: "",
    });
    current.added += 1;

    if (batch.length >= BATCH_SIZE) {
      await flush();
    }
  };

  return {
    beginSheet,
    handleRow,
    flush,
    getResult: () => ({ added, skipped, sheets, errors }),
  };
}

async function parseWithFullWorkbook(workbook, accumulator) {
  let sheetIndex = 0;
  for (const worksheet of workbook.worksheets) {
    sheetIndex += 1;
    const sheetName = worksheet.name || `Sheet${sheetIndex}`;
    if ((worksheet.rowCount || 0) > MAX_ROWS_PER_SHEET) {
      throw badRequest(`Arkusz "${sheetName}" ma zbyt wiele wierszy`);
    }
    const state = accumulator.beginSheet(sheetName);
    const rowCount = worksheet.rowCount || 0;
    for (let rowNumber = 1; rowNumber <= rowCount; rowNumber += 1) {
      await accumulator.handleRow(state, worksheet.getRow(rowNumber));
    }
  }
}

async function parseWithStreamingReader(buffer, accumulator) {
  const stream = Readable.from([buffer]);
  const reader = new ExcelJS.stream.xlsx.WorkbookReader(stream, {
    worksheets: "emit",
    sharedStrings: "cache",
    styles: "ignore",
    hyperlinks: "ignore",
    entries: "ignore",
  });

  let sheetIndex = 0;
  for await (const worksheet of reader) {
    sheetIndex += 1;
    const sheetName = worksheet.name || `Sheet${sheetIndex}`;
    const state = accumulator.beginSheet(sheetName);
    let rowsSeen = 0;
    for await (const row of worksheet) {
      rowsSeen += 1;
      if (rowsSeen > MAX_ROWS_PER_SHEET) {
        throw badRequest(`Arkusz "${sheetName}" ma zbyt wiele wierszy`);
      }
      await accumulator.handleRow(state, row);
    }
  }
}

/**
 * Wczytuje XLSX i zwraca podsumowanie importu.
 *
 * Dla plików z `xl/workbook.xml` przed arkuszami używamy strumieniowego
 * WorkbookReader (niskie zużycie RAM). Pliki z workbook.xml na końcu
 * (m.in. eksport ExcelJS) idą ścieżką klasyczną — tam reader ExcelJS
 * wywraca się na brakującym modelu. Rozmiar rozpakowania jest ograniczony
 * osobnym guardem, a plik wejściowy ma limit 25 MB na poziomie Multera.
 *
 * @param {Buffer} buffer
 * @param {{ onBatch: (docs: object[]) => Promise<void>, startId?: number }} options
 */
async function parseWorkbook(buffer, { onBatch, startId = 1 }) {
  const startedAt = Date.now();
  const directory = await inspectArchive(buffer);
  const accumulator = createImportAccumulator({ onBatch, startId });

  if (canUseStreamingReader(directory)) {
    await parseWithStreamingReader(buffer, accumulator);
  } else {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    await parseWithFullWorkbook(workbook, accumulator);
  }

  await accumulator.flush();
  const summary = accumulator.getResult();
  return {
    ...summary,
    durationMs: Date.now() - startedAt,
  };
}

module.exports = {
  parseWorkbook,
  MAX_ROWS_PER_SHEET,
  MAX_UNCOMPRESSED_BYTES,
  canUseStreamingReader,
};
