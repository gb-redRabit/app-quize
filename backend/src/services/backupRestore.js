const Question = require("../models/Question");
const User = require("../models/User");
const AnswerEvent = require("../models/AnswerEvent");
const QuizSession = require("../models/QuizSession");
const QuestionChange = require("../models/QuestionChange");
const Meta = require("../models/Meta");
const CategoryGroup = require("../models/CategoryGroup");
const { refreshStats } = require("../controllers/questionsController");
const { validateBackup } = require("./backupFormat");
const { clearSessionVersionCache } = require("../utils/sessionVersion");
const events = require("../utils/events");

const RESTORE_COLLECTIONS = [
  ["questions", Question],
  ["users", User],
  ["answer_events", AnswerEvent],
  ["quiz_sessions", QuizSession],
  ["category_groups", CategoryGroup],
];

function validateDocuments(payload) {
  for (const [name, model] of RESTORE_COLLECTIONS) {
    const documents = payload.collections[name];
    if (!Array.isArray(documents)) continue;
    for (const document of documents) {
      const error = new model(document).validateSync();
      if (error) {
        const message = Object.values(error.errors || {})
          .map((item) => item.message)
          .join(", ");
        const validation = new Error(
          `Nieprawidłowy dokument w kolekcji ${name}: ${message || error.message}`
        );
        validation.statusCode = 400;
        throw validation;
      }
    }
  }
}

/**
 * Nadpisuje dane z backupu. Najpierw waliduje wszystkie dokumenty, dopiero
 * potem usuwa istniejące kolekcje — dzięki temu zły plik nie czyści bazy.
 */
async function restoreBackupData(payload) {
  validateBackup(payload);
  validateDocuments(payload);

  const restored = {};
  for (const [name, model] of RESTORE_COLLECTIONS) {
    const documents = payload.collections[name];
    if (!Array.isArray(documents)) continue;
    await model.deleteMany({});
    if (documents.length > 0) await model.insertMany(documents);
    restored[name] = documents.length;
  }

  // Klienci PWA muszą pobrać pełny snapshot po przywróceniu.
  await QuestionChange.deleteMany({});
  const version = Date.now();
  await Meta.updateOne(
    { key: "questions" },
    { $set: { version, updatedAt: new Date() } },
    { upsert: true }
  );

  // Statystyki są pochodne — liczymy je od nowa po przywróceniu pytań.
  await refreshStats();

  // Tokeny wydane przed przywróceniem kopii nie mogą pozostać ważne.
  await User.updateMany({}, { $inc: { tokenVersion: 1 } });
  clearSessionVersionCache();

  // Otwarte karty muszą od razu pobrać nowy snapshot.
  events.emit("questions-changed", {
    type: "bulk",
    action: "restore",
    version,
  });

  return { restored, version };
}

module.exports = { RESTORE_COLLECTIONS, validateDocuments, restoreBackupData };
