const test = require("node:test");
const assert = require("node:assert/strict");
const ExcelJS = require("exceljs");
const {
  parseWorkbook,
  MAX_ROWS_PER_SHEET,
  MAX_UNCOMPRESSED_BYTES,
  canUseStreamingReader,
} = require("../src/utils/excelImport");

async function buildWorkbook(sheets) {
  const workbook = new ExcelJS.Workbook();
  for (const [name, rows] of sheets) {
    const worksheet = workbook.addWorksheet(name);
    for (const row of rows) worksheet.addRow(row);
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

test("limity importu Excela pozwalają na bazę 30k pytań", () => {
  assert.ok(MAX_ROWS_PER_SHEET > 30000);
  assert.ok(MAX_UNCOMPRESSED_BYTES >= 160 * 1024 * 1024);
});

async function reorderWorkbookForStreaming(buffer) {
  const JSZip = require("jszip");
  const source = await JSZip.loadAsync(buffer);
  const target = new JSZip();
  const names = Object.keys(source.files).filter((name) => !source.files[name].dir);
  const priority = [
    "xl/workbook.xml",
    "xl/_rels/workbook.xml.rels",
    "xl/sharedStrings.xml",
    "xl/styles.xml",
  ];
  const ordered = [
    ...priority.filter((name) => names.includes(name)),
    ...names.filter((name) => !priority.includes(name)),
  ];
  for (const name of ordered) {
    target.file(name, await source.files[name].async("nodebuffer"));
  }
  return target.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

test("canUseStreamingReader: stabilne układy ZIP", () => {
  const directory = (paths) => ({ files: paths.map((path) => ({ path })) });
  assert.equal(
    canUseStreamingReader(
      directory([
        "xl/workbook.xml",
        "xl/_rels/workbook.xml.rels",
        "xl/sharedStrings.xml",
        "xl/worksheets/sheet1.xml",
      ])
    ),
    true
  );
  assert.equal(
    canUseStreamingReader(
      directory([
        "xl/workbook.xml",
        "xl/_rels/workbook.xml.rels",
        "xl/worksheets/sheet1.xml",
        "xl/sharedStrings.xml",
      ])
    ),
    false
  );
  assert.equal(
    canUseStreamingReader(
      directory([
        "xl/_rels/workbook.xml.rels",
        "xl/sharedStrings.xml",
        "xl/worksheets/sheet1.xml",
        "xl/workbook.xml",
      ])
    ),
    false
  );
  // Nasz eksport: jeden arkusz, bez sharedStrings, workbook.xml na końcu.
  assert.equal(
    canUseStreamingReader(
      directory(["xl/_rels/workbook.xml.rels", "xl/worksheets/sheet1.xml", "xl/workbook.xml"])
    ),
    true
  );
  // Wieloarkuszowy eksport ExcelJS: workbook.xml na końcu -> klasyczny fallback.
  assert.equal(
    canUseStreamingReader(
      directory([
        "xl/_rels/workbook.xml.rels",
        "xl/worksheets/sheet1.xml",
        "xl/worksheets/sheet2.xml",
        "xl/workbook.xml",
      ])
    ),
    false
  );
  assert.equal(canUseStreamingReader(directory(["xl/workbook.xml"])), true);
  assert.equal(canUseStreamingReader(directory(["xl/worksheets/sheet1.xml"])), false);
});

test("parseWorkbook strumieniowo czyta eksport ExcelJS (bez sharedStrings)", async () => {
  const { PassThrough } = require("node:stream");
  const unzipper = require("unzipper");
  const { writeQuestionsWorkbook } = require("../src/utils/excelExport");
  const chunks = [];
  const stream = new PassThrough();
  stream.on("data", (chunk) => chunks.push(chunk));
  const ended = new Promise((resolve, reject) => {
    stream.on("end", resolve);
    stream.on("error", reject);
  });

  async function* rows() {
    yield {
      ID: 50,
      question: "Eksportowane pytanie?",
      answer_a: { answer: "A", isCorret: true },
      answer_b: { answer: "B", isCorret: false },
      answer_c: { answer: "C", isCorret: false },
      category: "Eksport",
      description: "Opis",
      flagged: false,
      bad: false,
      unknown: false,
      note: "",
    };
  }

  await writeQuestionsWorkbook(rows(), stream);
  stream.end();
  await ended;
  const buffer = Buffer.concat(chunks);
  const directory = await unzipper.Open.buffer(buffer);
  assert.equal(canUseStreamingReader(directory), true);

  const docs = [];
  const summary = await parseWorkbook(buffer, {
    onBatch: async (batch) => docs.push(...batch),
    startId: 10,
  });
  assert.equal(summary.added, 1);
  assert.equal(docs[0].ID, 10);
  assert.equal(docs[0].question, "Eksportowane pytanie?");
  assert.equal(docs[0].category, "Eksport");
  assert.equal(docs[0].answer_a.isCorret, true);
});

test("parseWorkbook czyta strumieniowo plik z workbook.xml na początku", async () => {
  const buffer = await reorderWorkbookForStreaming(
    await buildWorkbook([
      [
        "Strumień",
        [
          ["pytanie", "odpowiedz a", "odpowiedz b", "odpowiedz c", "kategoria", "opis", "poprawna"],
          ["Pytanie strumieniowe?", "A", "B", "C", "Cywilne", "Opis", "A"],
          ["Pytanie z flagami?", "A", "B", "C", "Cywilne", "Opis", "B"],
        ],
      ],
    ])
  );

  const docs = [];
  const summary = await parseWorkbook(buffer, {
    onBatch: async (batch) => docs.push(...batch),
  });

  assert.equal(summary.added, 2);
  assert.equal(summary.sheets[0].name, "Strumień");
  assert.equal(docs[0].question, "Pytanie strumieniowe?");
  assert.equal(docs[1].answer_b.isCorret, true);
});

test("parseWorkbook czyta kolumnę odpowiedzi i flagi, pomija niejednoznaczne wiersze", async () => {
  const buffer = await buildWorkbook([
    [
      "Egzamin",
      [
        ["question", "answer_a", "answer_b", "answer_c", "category", "description", "poprawna"],
        ["Pytanie pierwsze?", "A", "B", "C", "Cywilne", "Opis", "A"],
        ["Pytanie drugie?", "A", "B", "C", "Cywilne", "", "B"],
      ],
    ],
    [
      "Flagi",
      [
        [
          "pytanie",
          "odpowiedz a",
          "odpowiedz b",
          "odpowiedz c",
          "poprawna a",
          "poprawna b",
          "poprawna c",
        ],
        ["Pytanie trzecie?", "A", "B", "C", "tak", "", ""],
        ["Pytanie czwarte?", "A", "B", "C", "tak", "tak", ""],
      ],
    ],
  ]);

  const docs = [];
  const summary = await parseWorkbook(buffer, {
    onBatch: async (batch) => docs.push(...batch),
  });

  assert.equal(summary.added, 3);
  assert.equal(summary.skipped, 1);
  assert.equal(summary.sheets.length, 2);
  assert.equal(docs[0].ID, 1);
  assert.equal(docs[2].ID, 3);
  assert.deepEqual(docs[0].answer_a, { answer: "A", isCorret: true });
  assert.deepEqual(docs[0].answer_b, { answer: "B", isCorret: false });
  assert.deepEqual(docs[1].answer_b, { answer: "B", isCorret: true });
  assert.equal(summary.errors[0].reason, "Brak jednoznacznej poprawnej odpowiedzi");
});
