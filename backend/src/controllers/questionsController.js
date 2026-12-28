const zlib = require("zlib");
const { promisify } = require("util");
const Question = require("../models/Question");
const Stats = require("../models/Stats");
const gzipAsync = promisify(zlib.gzip);
const { writeQuestionsWorkbook } = require("../utils/excelExport");
const { setCache, getCache, clearCache, CACHE_KEYS } = require("../utils/cache");
const { parseWorkbook } = require("../utils/excelImport");
const { validateQuestionPayload } = require("../utils/validateQuestion");
const events = require("../utils/events");
const {
  bumpQuestionsVersion,
  getQuestionsVersion,
} = require("../utils/questionsVersion");
const { logQuestionChange, logQuestionBulkChange } = require("../utils/questionChanges");
const categoryGroups = require("../services/categoryGroups");
const CACHE_KEY = "stats";

// Cache pełnych list kategorii (krótki TTL, ograniczona liczba wpisów).
const categoryCache = new Map();
const CATEGORY_CACHE_TTL_MS = 60 * 1000;
const CATEGORY_CACHE_MAX = 30;

function getCategoryCache(key) {
  const entry = categoryCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    categoryCache.delete(key);
    return null;
  }
  return entry.data;
}

function setCategoryCache(key, data) {
  if (categoryCache.size >= CATEGORY_CACHE_MAX) {
    const oldestKey = categoryCache.keys().next().value;
    categoryCache.delete(oldestKey);
  }
  categoryCache.set(key, { data, expiresAt: Date.now() + CATEGORY_CACHE_TTL_MS });
}

function invalidateCategoryCache() {
  categoryCache.clear();
}

// Lekki indeks wyszukiwania w pamięci: unika skanu całej kolekcji przy każdej
// frazie. Wpisy `{ ID, questionLower }` (~150 B/pytanie) są ładowane raz i
// unieważniane razem z cache kategorii przy każdej mutacji pytań.
let searchIndex = null;
let searchIndexPromise = null;

function invalidateSearchIndex() {
  searchIndex = null;
  searchIndexPromise = null;
}

/** Punktowa aktualizacja załadowanego indeksu po mutacji jednego pytania. */
function upsertSearchIndexEntry(question) {
  if (!searchIndex || !question || !Number.isSafeInteger(question.ID)) return;
  const questionLower = String(question.question || "").toLowerCase();
  const existing = searchIndex.find((row) => row.ID === question.ID);
  if (existing) existing.question = questionLower;
  else searchIndex.push({ ID: question.ID, question: questionLower });
}

function removeSearchIndexEntry(id) {
  if (!searchIndex) return;
  const index = searchIndex.findIndex((row) => row.ID === id);
  if (index !== -1) searchIndex.splice(index, 1);
}

async function getSearchIndex() {
  if (searchIndex) return searchIndex;
  if (!searchIndexPromise) {
    searchIndexPromise = Question.find({}, { ID: 1, question: 1, _id: 0 })
      .sort({ ID: 1 })
      .lean()
      .then((rows) => {
        searchIndex = rows
          .filter((row) => row && Number.isSafeInteger(row.ID))
          .map((row) => ({
            ID: row.ID,
            question: String(row.question || "").toLowerCase(),
          }));
        return searchIndex;
      })
      .catch((error) => {
        searchIndexPromise = null;
        throw error;
      });
  }
  return searchIndexPromise;
}

// Zabezpieczenie przed równoległym importem (jeden plik na raz).
let importInProgress = false;

// Wersja bazy pytań (publiczna — pokazywana też na ekranie logowania).
exports.getQuestionsVersionInfo = async (req, res) => {
  try {
    const { version, updatedAt } = await getQuestionsVersion();
    const etag = `W/"questions-version-${version}"`;
    if (req.headers["if-none-match"] === etag) {
      return res.status(304).end();
    }
    const count = await Question.estimatedDocumentCount();
    res.setHeader("ETag", etag);
    res.setHeader("Cache-Control", "private, max-age=30");
    res.json({ version, updatedAt, count });
  } catch (e) {
    res.status(500).json({ message: "Błąd pobierania wersji pytań" });
  }
};

// Pełny snapshot pytań dla lokalnego cache PWA.
// Snapshot jest duży (8,5 tys. pytań) — trzymamy gotowy JSON w pamięci do
// najbliższej zmiany wersji bazy, zamiast składać go przy każdym żądaniu.
let snapshotCache = null;
let snapshotBuild = null;

exports.getQuestionsSnapshot = async (req, res) => {
  try {
    const { version, updatedAt } = await getQuestionsVersion();
    const etag = `W/"questions-${version}"`;

    if (req.headers["if-none-match"] === etag) {
      return res.status(304).end();
    }

    if (!snapshotCache || snapshotCache.version !== version) {
      if (!snapshotBuild || snapshotBuild.version !== version) {
        const promise = Question.find({}, { _id: 0, __v: 0 })
          .sort({ ID: 1 })
          .lean()
          .then(async (questions) => {
            const body = JSON.stringify({
              version,
              updatedAt,
              count: questions.length,
              questions,
            });
            // Przy 30k pytań JSON ma ~22 MB — kompresujemy raz na wersję,
            // zamiast gzipować całość przy każdym pobraniu snapshotu.
            const gzipped = await gzipAsync(body, { level: 4 });
            return { version, body, gzipped };
          });
        snapshotBuild = { version, promise };
        const clearBuild = () => {
          if (snapshotBuild?.promise === promise) snapshotBuild = null;
        };
        // Osobny handler na sukces i błąd — `finally()` tworzyłby drugi,
        // nieobsłużony łańcuch przy odrzuconym zapytaniu do bazy.
        promise.then(clearBuild, clearBuild);
      }
      snapshotCache = await snapshotBuild.promise;
    }

    res.setHeader("ETag", etag);
    res.setHeader("Cache-Control", "private, max-age=300");
    res.type("application/json");
    const acceptsGzip = /\bgzip\b/i.test(req.headers?.["accept-encoding"] || "");
    if (acceptsGzip && snapshotCache.gzipped) {
      res.setHeader("Content-Encoding", "gzip");
      res.setHeader("Vary", "Accept-Encoding");
      res.send(snapshotCache.gzipped);
      return;
    }
    res.send(snapshotCache.body);
  } catch (e) {
    console.error("Błąd snapshotu pytań:", e);
    res.status(500).json({ message: "Błąd pobierania snapshotu pytań" });
  }
};

// Pobierz wszystkie pytania (z paginacją)
exports.getAllQuestions = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(
      500,
      Math.max(1, parseInt(req.query.limit, 10) || 100)
    ); // max 500
    // Liczba wszystkich pytań rzadko się zmienia; cache jest czyszczony przy mutacjach.
    let total = getCategoryCache("count:all");
    if (typeof total !== "number") {
      total = await Question.countDocuments();
      setCategoryCache("count:all", total);
    }

    // Strona poza zakresem ma być pusta — wcześniej wracała strona 1.
    const skip = Math.max(0, (page - 1) * limit);
    if (total > 0 && skip >= total) {
      return res.json({
        questions: [],
        total,
        page,
        pages: Math.ceil(total / limit),
        limit,
      });
    }

    const findPromise = Question.find({}, null, {
      sort: { ID: 1 },
      skip,
      limit,
    }).lean();

    let questions;
    if (typeof total === "number") {
      questions = await findPromise;
    } else {
      // Licznik i strona pytania są niezależne — przy zdalnym Atlasie liczymy
      // je równolegle zamiast dokładać drugie opóźnienie sieciowe.
      const [counted, found] = await Promise.all([
        Question.countDocuments(),
        findPromise,
      ]);
      total = counted;
      setCategoryCache("count:all", total);
      if (total > 0 && skip >= total) {
        return res.json({
          questions: [],
          total,
          page,
          pages: Math.ceil(total / limit),
          limit,
        });
      }
      questions = found;
    }

    res.json({
      questions,
      total,
      page,
      pages: Math.ceil(total / limit),
      limit,
    });
  } catch (e) {
    res.status(500).json({ message: "Error fetching questions" });
  }
};

// Dodaj pytanie
exports.addQuestion = async (req, res) => {
  try {
    const { errors, value } = validateQuestionPayload(req.body);
    if (errors.length) {
      return res.status(400).json({ message: errors.join("; ") });
    }

    let question = null;
    let nextID = null;

    // ID nadawane jest przez max+1; przy równoległym dodawaniu retry po E11000.
    for (let attempt = 0; attempt < 5 && !question; attempt += 1) {
      const last = await Question.findOne({}, null, { sort: { ID: -1 } });
      nextID = last && last.ID ? last.ID + 1 : 1;
      try {
        question = await new Question({ ...value, ID: nextID }).save();
      } catch (error) {
        if (error?.code === 11000) continue;
        throw error;
      }
    }
    if (!question) {
      throw new Error("Nie udało się nadać unikalnego ID pytania");
    }

    upsertSearchIndexEntry(question);
    await applyStatsDelta(1, { [categoryKey(question.category)]: 1 });
    const { version } = await bumpQuestionsVersion();
    await logQuestionChange(version, "upsert", nextID);
    events.emit("questions-changed", {
      type: "create",
      ID: nextID,
      question,
      version,
    });

    res.status(201).json({ message: "Question added", ID: nextID });
  } catch (e) {
    res
      .status(500)
      .json({ message: "Error adding question" });
  }
};

const MAX_BATCH_UPDATE_IDS = 30000;

function batchCleanText(value, max) {
  return String(value ?? "")
    // eslint-disable-next-line no-control-regex
    .replace(/\u0000/g, "")
    .trim()
    .slice(0, max);
}

function splitBatchDescription(description) {
  const desc = String(description || "");
  const match = desc.match(/^(.*?)(\s*(art.*))$/i);
  if (match) return [match[1].trim(), match[2].trim()];
  return [desc, ""];
}

function mergeBatchDescription(description, part1Input, part2Input) {
  const [oldPart1, oldPart2] = splitBatchDescription(description);
  const part1 = part1Input !== "" ? part1Input : oldPart1;
  const part2 = part2Input !== "" ? part2Input : oldPart2;
  return [part1, part2].filter(Boolean).join(" ").trim().slice(0, 2000);
}

// Grupowa edycja kategorii/opisu dla wielu pytań (jedno zapytanie zamiast 30k PUT).
exports.batchUpdateQuestions = async (req, res) => {
  try {
    const rawIds = req.body?.ids;
    if (
      !Array.isArray(rawIds) ||
      rawIds.length === 0 ||
      rawIds.length > MAX_BATCH_UPDATE_IDS
    ) {
      return res
        .status(400)
        .json({ message: "Podaj od 1 do 30000 ID pytań" });
    }
    const ids = [];
    const seen = new Set();
    for (const raw of rawIds) {
      const numeric = Number(raw);
      if (!Number.isSafeInteger(numeric) || numeric < 0) {
        return res.status(400).json({ message: "Nieprawidłowe ID pytania" });
      }
      if (!seen.has(numeric)) {
        seen.add(numeric);
        ids.push(numeric);
      }
    }

    const rawCategory = req.body?.category;
    if (
      rawCategory !== undefined &&
      rawCategory !== null &&
      typeof rawCategory !== "string"
    ) {
      return res.status(400).json({ message: "Pole category musi być tekstem" });
    }
    const category = batchCleanText(rawCategory, 200);

    for (const key of ["descriptionPart1", "descriptionPart2"]) {
      const value = req.body?.[key];
      if (value !== undefined && value !== null && typeof value !== "string") {
        return res.status(400).json({ message: `Pole ${key} musi być tekstem` });
      }
    }
    const part1Input = batchCleanText(req.body?.descriptionPart1, 2000);
    const part2Input = batchCleanText(req.body?.descriptionPart2, 2000);
    const hasDescription = part1Input !== "" || part2Input !== "";

    if (!category && !hasDescription) {
      return res.status(400).json({ message: "Brak zmian do zapisania" });
    }

    const questions = await Question.find(
      { ID: { $in: ids } },
      { ID: 1, category: 1, description: 1, _id: 0 }
    ).lean();

    const categoryDeltas = {};
    const movedFromCategories = new Set();
    const updatedAt = new Date();
    const operations = [];
    for (const question of questions) {
      const changes = {};
      if (category && question.category !== category) {
        changes.category = category;
        movedFromCategories.add(question.category);
        const oldKey = categoryKey(question.category);
        categoryDeltas[oldKey] = (categoryDeltas[oldKey] || 0) - 1;
        categoryDeltas[category] = (categoryDeltas[category] || 0) + 1;
      }
      if (hasDescription) {
        const nextDescription = mergeBatchDescription(
          question.description,
          part1Input,
          part2Input
        );
        if (nextDescription !== String(question.description || "")) {
          changes.description = nextDescription;
        }
      }
      if (Object.keys(changes).length > 0) {
        operations.push({
          updateOne: {
            filter: { ID: question.ID },
            update: { $set: { ...changes, updatedAt } },
          },
        });
      }
    }

    if (operations.length === 0) {
      return res.json({ success: true, updatedCount: 0 });
    }

    let modifiedCount = 0;
    for (let index = 0; index < operations.length; index += 1000) {
      const chunk = operations.slice(index, index + 1000);
      const result = await Question.bulkWrite(chunk, { ordered: true });
      modifiedCount += Number(result?.modifiedCount ?? chunk.length);
    }

    if (movedFromCategories.size > 0) {
      await Promise.all(
        [...movedFromCategories].map((oldCategory) =>
          categoryGroups
            .renameCategory(oldCategory, category)
            .catch((error) =>
              console.error("Błąd aktualizacji grup kategorii:", error)
            )
        )
      );
    }
    if (Object.keys(categoryDeltas).length > 0) {
      await applyStatsDelta(0, categoryDeltas);
    } else {
      invalidateCategoryCache();
    }
    const { version } = await bumpQuestionsVersion();
    await logQuestionBulkChange(version, "batch-edit");
    events.emit("questions-changed", {
      type: "bulk",
      action: "batch-edit",
      version,
      count: modifiedCount,
    });
    res.json({ success: true, updatedCount: modifiedCount, version });
  } catch (e) {
    console.error("Błąd grupowej edycji pytań:", e);
    res.status(500).json({ message: "Błąd grupowej edycji pytań" });
  }
};

// Edytuj pytanie
exports.updateQuestion = async (req, res) => {
  try {
    const { errors, value } = validateQuestionPayload(req.body);
    if (errors.length) {
      return res.status(400).json({ message: errors.join("; ") });
    }

    const { id } = req.params;
    const numericId = Number(id);
    if (!Number.isSafeInteger(numericId) || numericId < 0) {
      return res.status(400).json({ message: "Nieprawidłowe ID pytania" });
    }
    const existing = await Question.findOne({ ID: numericId });
    if (!existing) {
      return res.status(404).json({ message: "Question not found" });
    }

    // Optymistyczne wykrywanie konfliktów: klient wysyła wersję, którą edytował.
    const expected = req.body.expectedUpdatedAt;
    if (expected && existing.updatedAt) {
      const expectedTime = new Date(expected).getTime();
      const currentTime = new Date(existing.updatedAt).getTime();
      if (Number.isFinite(expectedTime) && expectedTime !== currentTime) {
        return res.status(409).json({
          message:
            "Pytanie zostało zmienione w innym miejscu. Odśwież dane i spróbuj ponownie.",
          conflict: true,
          question: existing,
        });
      }
    }

    const updateFilter = { ID: numericId };
    if (expected && existing.updatedAt) {
      updateFilter.updatedAt = existing.updatedAt;
    }

    const updatedQuestion = await Question.findOneAndUpdate(
      updateFilter,
      value,
      { returnDocument: "after" }
    );
    if (!updatedQuestion) {
      const current = await Question.findOne({ ID: numericId });
      if (!current) {
        return res.status(404).json({ message: "Question not found" });
      }
      return res.status(409).json({
        message:
          "Pytanie zostało zmienione w innym miejscu. Odśwież dane i spróbuj ponownie.",
        conflict: true,
        question: current,
      });
    }
    const oldCategory = categoryKey(existing.category);
    const newCategory = categoryKey(updatedQuestion.category);
    if (existing.category !== updatedQuestion.category) {
      await categoryGroups
        .renameCategory(existing.category, updatedQuestion.category)
        .catch((error) => console.error("Błąd aktualizacji grup kategorii:", error));
    }
    upsertSearchIndexEntry(updatedQuestion);
    if (oldCategory !== newCategory) {
      await applyStatsDelta(0, { [oldCategory]: -1, [newCategory]: 1 });
    } else {
      // Treść pytania też się zmieniła — cache stron nie może serwować
      // starej wersji przez 60 s.
      invalidateCategoryCache();
    }
    const { version } = await bumpQuestionsVersion();
    await logQuestionChange(version, "upsert", updatedQuestion.ID);
    events.emit("questions-changed", {
      type: "update",
      ID: updatedQuestion.ID,
      question: updatedQuestion,
      version,
    });
    res.json(updatedQuestion);
  } catch (e) {
    res.status(500).json({ message: "Error updating question" });
  }
};

// Masowe oznaczanie/odznaczanie pytań jako sprawdzone (jedno zapytanie zamiast 30k PUT).
exports.setQuestionsFlagged = async (req, res) => {
  try {
    const flagged = req.body?.flagged;
    if (typeof flagged !== "boolean") {
      return res.status(400).json({ message: "Pole flagged musi być boolean" });
    }
    const rawCategory = req.body?.category;
    if (
      rawCategory !== undefined &&
      rawCategory !== null &&
      typeof rawCategory !== "string"
    ) {
      return res.status(400).json({ message: "Pole category musi być tekstem" });
    }
    const category = typeof rawCategory === "string" ? rawCategory.trim() : "";
    const filter =
      category && category !== "all" ? { category } : {};

    const result = await Question.updateMany(
      { ...filter, flagged: { $ne: flagged } },
      { $set: { flagged } }
    );
    const modifiedCount = Number(
      result?.modifiedCount ?? result?.nModified ?? 0
    );
    if (modifiedCount === 0) {
      return res.json({ success: true, modifiedCount: 0, flagged });
    }

    invalidateCategoryCache();
    const { version } = await bumpQuestionsVersion();
    await logQuestionBulkChange(version, "flag");
    events.emit("questions-changed", {
      type: "bulk",
      action: "flag",
      version,
      flagged,
      category: category && category !== "all" ? category : null,
    });
    res.json({ success: true, modifiedCount, version, flagged });
  } catch (e) {
    console.error("Błąd masowego oznaczania pytań:", e);
    res.status(500).json({ message: "Błąd masowego oznaczania pytań" });
  }
};

// Usuń pytanie
exports.deleteQuestion = async (req, res) => {
  try {
    const numericId = Number(req.params.id);
    if (!Number.isSafeInteger(numericId) || numericId < 0) {
      return res.status(400).json({ message: "Nieprawidłowe ID pytania" });
    }
    const deleted = await Question.findOneAndDelete({
      ID: numericId,
    });

    if (!deleted) {
      return res
        .status(404)
        .json({ message: "Nie znaleziono pytania do usunięcia" });
    }

    removeSearchIndexEntry(numericId);
    await applyStatsDelta(-1, { [categoryKey(deleted.category)]: -1 });
    if (typeof deleted.category === "string" && deleted.category.trim()) {
      await categoryGroups
        .pruneMissingCategories(deleted.category)
        .catch((error) => console.error("Błąd porządkowania grup kategorii:", error));
    }

    const { version } = await bumpQuestionsVersion();
    await logQuestionChange(version, "delete", Number(req.params.id));
    events.emit("questions-changed", {
      type: "delete",
      ID: Number(req.params.id),
      version,
    });
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ message: "Błąd usuwania pytania" });
  }
};

// Eksportuj pytania do Excela (strumieniowo — bez 30k wierszy w pamięci)
exports.exportQuestionsToExcel = async (req, res) => {
  try {
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    res.setHeader("Content-Disposition", "attachment; filename=questions.xlsx");

    const cursor = Question.find(
      {},
      "ID question answer_a answer_b answer_c category description flagged bad unknown note",
      { sort: { ID: 1 } }
    )
      .lean()
      .cursor();
    try {
      await writeQuestionsWorkbook(cursor, res);
    } finally {
      await cursor.close?.();
    }
    if (!res.writableEnded) res.end();
  } catch (e) {
    if (!res.headersSent) {
      res.status(500).json({ message: "Error exporting questions" });
    } else {
      res.destroy(e);
    }
  }
};

// Wyczyść wszystkie pytania
exports.clearQuestions = async (req, res) => {
  try {
    await Question.deleteMany({});
    await categoryGroups
      .clearCategoryAssignments()
      .catch((error) => console.error("Błąd czyszczenia grup kategorii:", error));
    await updateStats();
    const { version } = await bumpQuestionsVersion();
    await logQuestionBulkChange(version, "clear");
    events.emit("questions-changed", {
      type: "bulk",
      action: "clear",
      version,
    });
    res.json({ message: "Wyczyszczono wszystkie pytania" });
  } catch (e) {
    res.status(500).json({ message: "Błąd czyszczenia pytań" });
  }
};

// Import pytań z Excela (wiele arkuszy, różne układy kolumn)
exports.importQuestionsFromExcel = async (req, res) => {
  if (importInProgress) {
    return res.status(409).json({
      message: "Import już trwa. Poczekaj na zakończenie poprzedniego importu.",
    });
  }
  importInProgress = true;
  let startId = null;
  let inserted = 0;

  try {
    if (!req.file) {
      return res.status(400).json({ message: "Brak pliku" });
    }

    // Używamy bezpośredniego modelu (bez Agendy) do ustalenia kolejnego ID.
    const last = await Question.findOne({}, null, { sort: { ID: -1 } });
    startId = last && last.ID ? last.ID + 1 : 1;

    const summary = await parseWorkbook(req.file.buffer, {
      startId,
      onBatch: async (docs) => {
        await Question.insertMany(docs, { ordered: true });
        inserted += docs.length;
      },
    });

    if (inserted > 0) {
      await publishBulkChange("import", { count: inserted });
    }

    res.json({
      message: "Zaimportowano pytania z Excela",
      added: inserted,
      skipped: summary.skipped,
      sheets: summary.sheets,
      errors: summary.errors,
      durationMs: summary.durationMs,
    });
  } catch (e) {
    console.error("Błąd importu z Excela:", e);
    // Część partii mogła już trafić do bazy — bez podbicia wersji klienci PWA
    // nie zobaczyliby tych pytań, a powtórny import tworzyłby duplikaty.
    const added = inserted || (startId != null && (await Question.exists({ ID: { $gte: startId } })));
    if (added) {
      await publishBulkChange("import-partial", {
        count: Number(inserted) || 0,
        partial: true,
      }).catch((publishError) =>
        console.error("Błąd publikacji częściowego importu:", publishError)
      );
    }
    const status = e.statusCode || 500;
    res.status(status).json({
      message: status === 400 ? e.message : "Błąd importu z Excela",
    });
  } finally {
    importInProgress = false;
  }
};

// Import pytań wklejonych jako wiersze (bez ID — ID nadaje baza)
exports.importQuestionsFromRows = async (req, res) => {
  if (importInProgress) {
    return res.status(409).json({
      message: "Import już trwa. Poczekaj na zakończenie poprzedniego importu.",
    });
  }

  const rows = Array.isArray(req.body?.rows) ? req.body.rows : null;
  if (!rows || rows.length === 0) {
    return res.status(400).json({ message: "Brak wierszy do importu." });
  }
  if (rows.length > 30000) {
    return res
      .status(400)
      .json({ message: "Maksymalnie 30000 wierszy w jednym imporcie." });
  }

  const normalized = [];
  const errors = [];
  rows.forEach((row, index) => {
    const result = validateQuestionPayload(row);
    if (result.errors.length > 0) {
      errors.push({ row: index + 1, message: result.errors.join("; ") });
    } else {
      normalized.push(result.value);
    }
  });

  if (errors.length > 0) {
    return res.status(400).json({
      message: `Popraw ${errors.length} ${errors.length === 1 ? "wiersz" : "wierszy"} przed importem.`,
      errors,
    });
  }

  importInProgress = true;
  const startedAt = Date.now();
  let startId = null;
  let inserted = 0;
  try {
    const last = await Question.findOne({}, null, { sort: { ID: -1 } });
    startId = last && last.ID ? last.ID + 1 : 1;
    const documents = normalized.map((value, index) => ({
      ...value,
      ID: startId + index,
    }));

    for (let index = 0; index < documents.length; index += 1000) {
      const batch = documents.slice(index, index + 1000);
      await Question.insertMany(batch, { ordered: true });
      inserted += batch.length;
    }

    await publishBulkChange("import-rows", { count: documents.length });

    res.json({
      message: "Zaimportowano pytania z wklejonej tabeli",
      added: documents.length,
      ids: documents.map((doc) => doc.ID),
      durationMs: Date.now() - startedAt,
    });
  } catch (e) {
    console.error("Błąd importu wklejonych pytań:", e);
    const added = inserted || (startId != null && (await Question.exists({ ID: { $gte: startId } })));
    if (added) {
      await publishBulkChange("import-rows-partial", {
        count: Number(inserted) || 0,
        partial: true,
      }).catch((publishError) =>
        console.error("Błąd publikacji częściowego importu:", publishError)
      );
    }
    res.status(500).json({
      message: "Błąd importu wklejonych pytań",
    });
  } finally {
    importInProgress = false;
  }
};

/**
 * Po każdej udanej (także częściowo) zmianie zbiorczej: przelicz statystyki,
 * podbij wersję bazy i powiadom klientów PWA. Bez tego częściowy import
 * zostawia pytania, których klienci nie widzą.
 */
async function publishBulkChange(action, extra = {}) {
  await updateStats();
  const { version } = await bumpQuestionsVersion();
  await logQuestionBulkChange(version, action);
  events.emit("questions-changed", {
    type: "bulk",
    action,
    version,
    ...extra,
  });
  return version;
}

function invalidateStatsCaches() {
  clearCache(CACHE_KEY);
  // Liczba pytań wchodzi do podsumowania panelu admina.
  clearCache(CACHE_KEYS.USERS_STATS);
  invalidateCategoryCache();
}

function categoryKey(category) {
  return typeof category === "string" ? category : "";
}

/**
 * Inkrementalna aktualizacja statystyk po pojedynczej mutacji pytania —
 * zamiast pełnego `countDocuments` + agregacji po całej kolekcji.
 */
async function applyStatsDelta(totalDelta, categoryDeltas) {
  const entries = Object.entries(categoryDeltas).filter(([, delta]) => delta !== 0);
  if (entries.length === 0 && totalDelta === 0) return;

  const branches = entries.map(([name, delta]) => ({
    case: { $eq: ["$$cat.name", name] },
    then: delta,
  }));
  const deltaExpr = branches.length ? { $switch: { branches, default: 0 } } : 0;
  const newEntries = entries
    .filter(([, delta]) => delta > 0)
    .map(([name, delta]) => ({ name, count: delta }));

  const pipeline = [
    {
      $set: {
        totalQuestions: {
          $add: [{ $ifNull: ["$totalQuestions", 0] }, totalDelta],
        },
        updatedAt: "$$NOW",
        categories: {
          $let: {
            vars: { current: { $ifNull: ["$categories", []] } },
            in: {
              $let: {
                vars: {
                  names: {
                    $map: { input: "$$current", as: "cat", in: "$$cat.name" },
                  },
                },
                in: {
                  $concatArrays: [
                    {
                      $filter: {
                        input: {
                          $map: {
                            input: "$$current",
                            as: "cat",
                            in: {
                              name: "$$cat.name",
                              count: {
                                $max: [
                                  0,
                                  {
                                    $add: [
                                      { $ifNull: ["$$cat.count", 0] },
                                      deltaExpr,
                                    ],
                                  },
                                ],
                              },
                            },
                          },
                        },
                        as: "updated",
                        cond: { $gt: ["$$updated.count", 0] },
                      },
                    },
                    {
                      $filter: {
                        input: { $literal: newEntries },
                        as: "entry",
                        cond: { $not: [{ $in: ["$$entry.name", "$$names"] }] },
                      },
                    },
                  ],
                },
              },
            },
          },
        },
      },
    },
  ];

  await Stats.findOneAndUpdate({}, pipeline, {
    upsert: true,
    updatePipeline: true,
  });
  invalidateStatsCaches();
}

// Funkcja do aktualizacji statystyk (agregacja!)
async function updateStats() {
  // Operacje zbiorcze (import, czyszczenie, restore) zmieniają wiele pytań
  // naraz — indeks wyszukiwania trzeba przeładować w całości.
  invalidateSearchIndex();
  const [totalQuestions, categoriesAgg] = await Promise.all([
    Question.countDocuments(),
    Question.aggregate([
      { $group: { _id: "$category", count: { $sum: 1 } } },
    ]),
  ]);
  const categories = categoriesAgg.map((cat) => ({
    name: cat._id,
    count: cat.count,
  }));

  await Stats.findOneAndUpdate(
    {},
    { totalQuestions, categories, updatedAt: new Date() },
    { upsert: true }
  );
  invalidateStatsCaches();
}

// Endpoint statystyk (cache)
exports.getStats = async (req, res) => {
  try {
    let stats = getCache(CACHE_KEY);

    if (!stats) {
      stats = await Stats.findOne({});
      setCache(CACHE_KEY, stats || { totalQuestions: 0, categories: [] });
    }

    const payload = stats || { totalQuestions: 0, categories: [] };
    const updatedAt = payload.updatedAt ? new Date(payload.updatedAt).getTime() : 0;
    const etag = `W/"stats-${updatedAt}"`;

    if (req.headers["if-none-match"] === etag) {
      return res.status(304).end();
    }

    res.setHeader("ETag", etag);
    res.setHeader("Cache-Control", "private, max-age=60");
    res.json(payload);
  } catch (e) {
    console.error("Błąd pobierania statystyk:", e);
    res.status(500).json({ message: "Błąd pobierania statystyk" });
  }
};

// Pobierz ID pytań dla wielu kategorii jednym żądaniem (własny zestaw).
exports.getQuestionIdsByCategories = async (req, res) => {
  try {
    const categories = [
      ...new Set(
        String(req.query.categories || "")
          .split(",")
          .map((category) => category.trim())
          .filter(Boolean)
      ),
    ];

    if (categories.length === 0) {
      return res.status(400).json({ message: "Brak kategorii" });
    }
    if (categories.length > 200) {
      return res.status(400).json({ message: "Za dużo kategorii (maksymalnie 200)" });
    }

    const filter = categories.includes("all") ? {} : { category: { $in: categories } };
    const cacheKey = `ids:${categories.slice().sort().join("\u0001")}`;
    const cached = getCategoryCache(cacheKey);
    if (cached) return res.json({ ids: cached });

    const rows = await Question.find(filter, { ID: 1, _id: 0 })
      .sort({ ID: 1 })
      .lean();
    const ids = rows.map((row) => row.ID);
    setCategoryCache(cacheKey, ids);
    res.json({ ids });
  } catch (e) {
    console.error("Błąd pobierania ID pytań dla kategorii:", e);
    res.status(500).json({ message: "Błąd pobierania ID pytań" });
  }
};

// Pobierz pytania wg kategorii
exports.getQuestionsByCategory = async (req, res) => {
  try {
    // Express dekoduje parametry trasy; ponowne `decodeURIComponent` psuło
    // kategorie z `%` (np. „100%”) i podwójnie dekodowało `%25`.
    const category = req.params.category;
    const filter = category === "all" ? {} : { category };

    // Lekki wariant dla quizu: tylko ID, bez treści i odpowiedzi.
    if (req.query.idsOnly === "1") {
      const cacheKey = `ids:${category}`;
      const cached = getCategoryCache(cacheKey);
      if (cached) return res.json({ ids: cached });

      const rows = await Question.find(filter, { ID: 1, _id: 0 })
        .sort({ ID: 1 })
        .lean();
      const ids = rows.map((row) => row.ID);
      setCategoryCache(cacheKey, ids);
      return res.json({ ids });
    }

    // Pełna lista kategorii nie może trafić do jednej odpowiedzi — przy 8k+
    // pytaniach to megabajty i sekundy. Wymagamy paginowania (limit 1–500).
    const limit = parseInt(req.query.limit, 10);
    if (!Number.isSafeInteger(limit) || limit < 1) {
      return res.status(400).json({
        message: "Wymagane jest paginowanie (limit 1-500)",
      });
    }

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const pageSize = Math.min(500, limit);
    const pageKey = `${category}:${page}:${pageSize}`;
    const cachedPage = getCategoryCache(pageKey);
    if (cachedPage) {
      res.set("X-Total-Count", String(cachedPage.total));
      return res.json(cachedPage.questions);
    }

    let total = getCategoryCache(`count:${category}`);
    const questionsPromise = Question.find(filter, null, {
      sort: { ID: 1 },
      skip: (page - 1) * pageSize,
      limit: pageSize,
    }).lean();
    let questions;
    if (typeof total !== "number") {
      const [counted, found] = await Promise.all([
        Question.countDocuments(filter),
        questionsPromise,
      ]);
      total = counted;
      setCategoryCache(`count:${category}`, total);
      questions = found;
    } else {
      questions = await questionsPromise;
    }
    setCategoryCache(pageKey, { questions, total });
    res.set("X-Total-Count", String(total));
    res.json(questions);
  } catch (e) {
    res.status(500).json({ message: "Error fetching questions by category" });
  }
};

/** Wyszukiwanie pytań po ID (dokładne) lub fragmencie treści (bez względu na wielkość liter). */
exports.searchQuestions = async (req, res) => {
  try {
    const raw = req.query?.query;
    const query = typeof raw === "string" ? raw.trim() : "";
    if (!query) return res.json({ questions: [] });
    if (query.length > 100) {
      return res.status(400).json({ message: "Fraza wyszukiwania jest za długa" });
    }

    const index = await getSearchIndex();
    let matched;
    if (/^\d+$/.test(query)) {
      const numericId = Number(query);
      matched = index.filter((row) => row.ID === numericId);
    } else {
      const needle = query.toLowerCase();
      matched = index.filter((row) => row.question.includes(needle));
    }

    const ids = matched.slice(0, 100).map((row) => row.ID);
    if (ids.length === 0) return res.json({ questions: [] });

    const questions = await Question.find({ ID: { $in: ids } }).lean();
    const byId = new Map(questions.map((question) => [question.ID, question]));
    const ordered = ids.map((id) => byId.get(id)).filter(Boolean);
    res.json({ questions: ordered });
  } catch (err) {
    console.error("Błąd wyszukiwania pytań:", err);
    res.status(500).json({ message: "Błąd wyszukiwania pytań" });
  }
};

exports.invalidateCategoryCache = invalidateCategoryCache;
exports.invalidateSearchIndex = invalidateSearchIndex;
exports.refreshStats = updateStats;
exports.applyStatsDelta = applyStatsDelta;
