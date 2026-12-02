const Question = require("../models/Question");
const User = require("../models/User");
const AnswerEvent = require("../models/AnswerEvent");
const QuizSession = require("../models/QuizSession");
const QuestionChange = require("../models/QuestionChange");
const Stats = require("../models/Stats");
const Meta = require("../models/Meta");
const pkg = require("../../package.json");

const BACKUP_FORMAT = "quiz-app-backup";
const BACKUP_FORMAT_VERSION = 1;

/**
 * Kolekcje objęte kopią. Statystyki są pochodne, ale je zostawiamy, żeby
 * przywrócenie działało także bez ponownego liczenia; skrypt restore i tak
 * je odświeża.
 */
const BACKUP_COLLECTIONS = [
  ["questions", Question],
  ["users", User],
  ["answer_events", AnswerEvent],
  ["quiz_sessions", QuizSession],
  ["question_changes", QuestionChange],
  ["stats", Stats],
  ["meta", Meta],
];

function backupFilename(date = new Date()) {
  const stamp = date.toISOString().replace(/[:.]/g, "-");
  return `quiz-backup-${stamp}.json`;
}

async function buildBackup() {
  const collections = {};
  const counts = {};

  for (const [name, model] of BACKUP_COLLECTIONS) {
    const documents = await model.find({}).lean();
    collections[name] = documents;
    counts[name] = documents.length;
  }

  return {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    createdAt: new Date().toISOString(),
    appVersion: pkg.version,
    counts,
    collections,
  };
}

async function exportBackup(req, res) {
  try {
    const payload = await buildBackup();
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${backupFilename()}"`
    );
    res.setHeader("Cache-Control", "no-store");
    return res.json(payload);
  } catch (error) {
    console.error("Błąd tworzenia kopii bazy:", error);
    return res
      .status(500)
      .json({ message: "Nie udało się utworzyć kopii bazy" });
  }
}

module.exports = {
  BACKUP_COLLECTIONS,
  BACKUP_FORMAT,
  BACKUP_FORMAT_VERSION,
  backupFilename,
  buildBackup,
  exportBackup,
};
