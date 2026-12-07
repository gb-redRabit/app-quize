const bcrypt = require("bcrypt");
const Question = require("../models/Question");
const User = require("../models/User");
const AnswerEvent = require("../models/AnswerEvent");
const QuizSession = require("../models/QuizSession");
const QuestionChange = require("../models/QuestionChange");
const Stats = require("../models/Stats");
const Meta = require("../models/Meta");
const CategoryGroup = require("../models/CategoryGroup");
const pkg = require("../../package.json");
const {
  BACKUP_FORMAT,
  BACKUP_FORMAT_VERSION,
  parseBackupText,
} = require("../services/backupFormat");
const { restoreBackupData } = require("../services/backupRestore");

const CONFIRM_PHRASE = "PRZYWRÓĆ";

function normalizeConfirm(value) {
  return String(value || "")
    .trim()
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

const BACKUP_COLLECTIONS = [
  ["questions", Question],
  ["users", User],
  ["answer_events", AnswerEvent],
  ["quiz_sessions", QuizSession],
  ["question_changes", QuestionChange],
  ["stats", Stats],
  ["meta", Meta],
  ["category_groups", CategoryGroup],
];

let restoreInProgress = false;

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

async function restoreBackup(req, res) {
  if (restoreInProgress) {
    return res.status(409).json({
      message: "Inne przywracanie kopii jest już w toku. Poczekaj chwilę.",
    });
  }
  restoreInProgress = true;

  try {
    if (!req.file) {
      return res.status(400).json({ message: "Nie wybrano pliku kopii." });
    }

    const confirm = normalizeConfirm(req.body?.confirm);
    if (confirm !== normalizeConfirm(CONFIRM_PHRASE)) {
      return res
        .status(400)
        .json({ message: `Wpisz ${CONFIRM_PHRASE}, aby potwierdzić.` });
    }

    const password = String(req.body?.password || "");
    const admin = await User.findById(req.user.id).select("password");
    const passwordOk =
      admin && password && (await bcrypt.compare(password, admin.password));
    if (!passwordOk) {
      return res
        .status(403)
        .json({ message: "Nieprawidłowe hasło administratora." });
    }

    let payload;
    try {
      payload = parseBackupText(req.file.buffer.toString("utf8"));
    } catch (error) {
      return res.status(400).json({
        message: `Nieprawidłowy plik kopii: ${error.message}`,
      });
    }

    const result = await restoreBackupData(payload);
    console.log("Przywrócono bazę z kopii:", result.restored);
    return res.json({ success: true, ...result });
  } catch (error) {
    console.error("Błąd przywracania kopii:", error);
    const status = error.statusCode || 500;
    return res.status(status).json({
      message:
        status === 400
          ? `Nie udało się przywrócić kopii: ${error.message}`
          : "Błąd przywracania kopii bazy.",
    });
  } finally {
    restoreInProgress = false;
  }
}

module.exports = {
  BACKUP_COLLECTIONS,
  CONFIRM_PHRASE,
  backupFilename,
  buildBackup,
  exportBackup,
  restoreBackup,
};
