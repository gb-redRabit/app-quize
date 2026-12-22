const ExcelJS = require("exceljs");

const QUESTION_EXPORT_COLUMNS = [
  { header: "ID", key: "ID", width: 10 },
  { header: "Pytanie", key: "question", width: 50 },
  { header: "Odpowiedź A", key: "answer_a", width: 30 },
  { header: "Poprawna A", key: "isCorret_a", width: 10 },
  { header: "Odpowiedź B", key: "answer_b", width: 30 },
  { header: "Poprawna B", key: "isCorret_b", width: 10 },
  { header: "Odpowiedź C", key: "answer_c", width: 30 },
  { header: "Poprawna C", key: "isCorret_c", width: 10 },
  { header: "Kategoria", key: "category", width: 20 },
  { header: "Opis", key: "description", width: 30 },
  { header: "flagged", key: "flagged", width: 10 },
  { header: "bad", key: "bad", width: 10 },
  { header: "unknown", key: "unknown", width: 10 },
  { header: "note", key: "note", width: 30 },
];

function exportRow(question) {
  return {
    ID: question.ID,
    question: question.question,
    answer_a: question.answer_a?.answer,
    isCorret_a: question.answer_a?.isCorret,
    answer_b: question.answer_b?.answer,
    isCorret_b: question.answer_b?.isCorret,
    answer_c: question.answer_c?.answer,
    isCorret_c: question.answer_c?.isCorret,
    category: question.category,
    description: question.description,
    flagged: question.flagged ?? false,
    bad: question.bad ?? false,
    unknown: question.unknown ?? false,
    note: question.note ?? "",
  };
}

/**
 * Strumieniuje pytania do pliku .xlsx bez budowania całego skoroszytu w pamięci.
 * Przy 30k pytań zwykły `Workbook` trzymałby w RAM wszystkie wiersze naraz.
 * @param {AsyncIterable<object>} questions
 * @param {NodeJS.WritableStream} stream
 */
async function writeQuestionsWorkbook(questions, stream) {
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
    stream,
    useStyles: true,
    useSharedStrings: false,
  });
  const worksheet = workbook.addWorksheet("Questions");
  // W writerze strumieniowym nagłówek dodajemy jawnie jako pierwszy wiersz.
  worksheet.columns = QUESTION_EXPORT_COLUMNS.map(({ key, width }) => ({
    key,
    width,
  }));
  worksheet.addRow(QUESTION_EXPORT_COLUMNS.map((column) => column.header)).commit();

  for await (const question of questions) {
    worksheet.addRow(exportRow(question)).commit();
  }
  worksheet.commit();
  await workbook.commit();
}

module.exports = { writeQuestionsWorkbook, QUESTION_EXPORT_COLUMNS };
