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

/** Strumień dokumentów kolekcji: kursor Mongoose albo zwykła tablica (testy). */
async function* iterateDocuments(model) {
  const query = model.find({});
  if (typeof query.cursor === "function") {
    const cursor = query.lean().cursor();
    try {
      let doc = await cursor.next();
      while (doc != null) {
        yield doc;
        doc = await cursor.next();
      }
    } finally {
      await cursor.close?.();
    }
    return;
  }
  const documents = typeof query.lean === "function" ? await query.lean() : await query;
  for (const doc of Array.isArray(documents) ? documents : []) yield doc;
}

/**
 * Eksportuje kopię jako strumień JSON — kolekcja po kolekcji, bez ładowania
 * całej bazy do pamięci (przy dużej `quiz_sessions` to setki MB).
 */
async function exportBackup(req, res) {
  const write = async (chunk) => {
    if (typeof res.write !== "function") {
      res.body = (res.body || "") + chunk;
      return;
    }
    const ok = res.write(chunk);
    if (!ok && typeof res.once === "function" && !res.destroyed) {
      await new Promise((resolve) => {
        res.once("drain", resolve);
        res.once("close", resolve);
      });
    }
  };

  try {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${backupFilename()}"`
    );
    res.setHeader("Cache-Control", "no-store");

    const createdAt = new Date().toISOString();
    await write(
      `{"format":${JSON.stringify(BACKUP_FORMAT)},"formatVersion":${BACKUP_FORMAT_VERSION},` +
        `"createdAt":${JSON.stringify(createdAt)},"appVersion":${JSON.stringify(pkg.version)},` +
        `"collections":{`
    );

    const counts = {};
    let first = true;
    for (const [name, model] of BACKUP_COLLECTIONS) {
      if (!first) await write(",");
      first = false;
      await write(`${JSON.stringify(name)}:[`);
      let count = 0;
      for await (const document of iterateDocuments(model)) {
        if (count > 0) await write(",");
        await write(JSON.stringify(document));
        count += 1;
      }
      await write("]");
      counts[name] = count;
    }

    await write(`},"counts":${JSON.stringify(counts)}}`);
    if (typeof res.end === "function") res.end();
  } catch (error) {
    console.error("Błąd tworzenia kopii bazy:", error);
    if (res.headersSent || typeof res.write === "function") {
      try {
        res.destroy?.(error);
      } catch {
        // ignore
      }
      return;
    }
    res.status(500).json({ message: "Nie udało się utworzyć kopii bazy" });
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
