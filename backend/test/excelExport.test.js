const test = require("node:test");
const assert = require("node:assert/strict");
const { PassThrough } = require("node:stream");
const ExcelJS = require("exceljs");
const { writeQuestionsWorkbook } = require("../src/utils/excelExport");

async function* questions() {
  yield {
    ID: 1,
    question: "Pytanie pierwsze?",
    answer_a: { answer: "A1", isCorret: true },
    answer_b: { answer: "B1", isCorret: false },
    answer_c: { answer: "C1", isCorret: false },
    category: "Cywilne",
    description: "Opis",
    flagged: true,
    bad: false,
    unknown: true,
    note: "notatka",
  };
  yield {
    ID: 2,
    question: "Pytanie drugie?",
    answer_a: { answer: "A2", isCorret: false },
    answer_b: { answer: "B2", isCorret: true },
    answer_c: { answer: "C2", isCorret: false },
    category: "Karne",
  };
}

test("writeQuestionsWorkbook strumieniuje nagłówki i wiersze do xlsx", async () => {
  const chunks = [];
  const stream = new PassThrough();
  stream.on("data", (chunk) => chunks.push(chunk));
  const ended = new Promise((resolve, reject) => {
    stream.on("end", resolve);
    stream.on("error", reject);
  });

  await writeQuestionsWorkbook(questions(), stream);
  stream.end();
  await ended;

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.concat(chunks));
  const sheet = workbook.getWorksheet("Questions");

  assert.ok(sheet);
  assert.equal(sheet.rowCount, 3);
  assert.equal(sheet.getRow(1).getCell(2).text, "Pytanie");
  assert.equal(sheet.getRow(2).getCell(1).value, 1);
  assert.equal(sheet.getRow(2).getCell(2).value, "Pytanie pierwsze?");
  assert.equal(sheet.getRow(2).getCell(4).value, true);
  assert.equal(sheet.getRow(2).getCell(11).value, true);
  assert.equal(sheet.getRow(2).getCell(14).value, "notatka");
  assert.equal(sheet.getRow(3).getCell(1).value, 2);
  assert.equal(sheet.getRow(3).getCell(2).value, "Pytanie drugie?");
  assert.equal(sheet.getRow(3).getCell(10).value, null);
});
