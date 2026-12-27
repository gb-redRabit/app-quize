const mongoose = require("mongoose");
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

const UNIQUE_KEYS = {
  questions: (document) =>
    document.ID != null ? `ID:${String(document.ID)}` : null,
  users: (document) =>
    document.login ? `login:${String(document.login)}` : null,
  answer_events: (document) =>
    document.userId != null && document.questionId != null
      ? `${String(document.userId)}:${String(document.questionId)}`
      : null,
  quiz_sessions: (document) =>
    typeof document.clientId === "string" &&
    document.clientId &&
    document.userId != null
      ? `${String(document.userId)}:${document.clientId}`
      : null,
  category_groups: (document) =>
    document.key ? `key:${String(document.key)}` : null,
};

function validateDocuments(payload) {
  for (const [name, model] of RESTORE_COLLECTIONS) {
    const documents = payload.collections[name];
    if (!Array.isArray(documents)) continue;

    const seen = new Set();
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

      // insertMany przerwałoby się po deleteMany, gdyby klucze się powtarzały.
      const idKey = document._id == null ? null : `_id:${String(document._id)}`;
      const uniqueKey = UNIQUE_KEYS[name]?.(document);
      for (const key of [idKey, uniqueKey]) {
        if (!key) continue;
        if (seen.has(key)) {
          const duplicate = new Error(
            `Zduplikowany klucz w kolekcji ${name}: ${key}`
          );
          duplicate.statusCode = 400;
          throw duplicate;
        }
        seen.add(key);
      }
    }
  }

  const users = payload.collections.users;
  if (
    Array.isArray(users) &&
    users.length > 0 &&
    !users.some((user) => user?.rola === "admin")
  ) {
    const missingAdmin = new Error(
      "Kopia nie zawiera konta administratora — przywrócenie odebrałoby dostęp do panelu."
    );
    missingAdmin.statusCode = 400;
    throw missingAdmin;
  }
}

const INSERT_MAX_DOCS = 5000;
const INSERT_MAX_BYTES = 8 * 1024 * 1024;

function estimateDocumentBytes(document) {
  try {
    return Buffer.byteLength(JSON.stringify(document || {}));
  } catch {
    return 0;
  }
}

/**
 * Dzieli dokumenty na partie ograniczone liczbą dokumentów i przybliżonym
 * rozmiarem BSON/JSON. Dzięki temu 30k małych pytań idzie w kilku partiach
 * (krótsza transakcja na Atlasie), a duże sesje nie przekraczają limitu 16 MB.
 */
function* chunkDocuments(
  documents,
  { maxDocs = INSERT_MAX_DOCS, maxBytes = INSERT_MAX_BYTES } = {}
) {
  const list = Array.isArray(documents) ? documents : [];
  let batch = [];
  let bytes = 0;
  for (const document of list) {
    const size = estimateDocumentBytes(document);
    if (
      batch.length > 0 &&
      (batch.length >= maxDocs || bytes + size > maxBytes)
    ) {
      yield batch;
      batch = [];
      bytes = 0;
    }
    batch.push(document);
    bytes += size;
  }
  if (batch.length > 0) yield batch;
}

async function applyCollections(collections, session = null) {
  const restored = {};
  const options = session ? { session } : {};
  for (const [name, model] of RESTORE_COLLECTIONS) {
    const documents = collections[name];
    if (!Array.isArray(documents)) continue;
    await model.deleteMany({}, options);
    for (const batch of chunkDocuments(documents)) {
      await model.insertMany(batch, { ...options, ordered: true });
    }
    restored[name] = documents.length;
  }
  return restored;
}

/** Czy baza to replica set (Atlas) i wspiera transakcje wielodokumentowe. */
async function transactionsSupported() {
  try {
    const admin = mongoose.connection?.db?.admin?.();
    if (!admin) return false;
    const info = await admin.command({ hello: 1 });
    return Boolean(info?.setName || info?.msg === "isdbgrid");
  } catch {
    return false;
  }
}

async function publishRestore(version, restored) {
  // Statystyki są pochodne — liczymy je od nowa po przywróceniu pytań.
  try {
    await refreshStats();
  } catch (error) {
    console.error("Nie udało się przeliczyć statystyk po restore:", error);
  }
  clearSessionVersionCache();
  // Otwarte karty muszą od razu pobrać nowy snapshot.
  events.emit("questions-changed", {
    type: "bulk",
    action: "restore",
    version,
  });
  return { restored, version };
}

/**
 * Nadpisuje dane z backupu. Najpierw waliduje wszystkie dokumenty (w tym
 * unikalność kluczy). Na replica secie (Atlas) cała podmiana idzie w jednej
 * transakcji — błąd niczego nie zostawia. Na standalone (local dev) robi
 * snapshot kolekcji i próbuje go przywrócić przy błędzie.
 */
async function restoreBackupData(payload) {
  validateBackup(payload);
  validateDocuments(payload);

  const version = Date.now();

  if (await transactionsSupported()) {
    const session = await mongoose.startSession();
    let restored = {};
    try {
      await session.withTransaction(async () => {
        restored = await applyCollections(payload.collections, session);

        // Klienci PWA muszą pobrać pełny snapshot po przywróceniu.
        await QuestionChange.deleteMany({}, { session });
        await Meta.updateOne(
          { key: "questions" },
          { $set: { version, updatedAt: new Date() } },
          { upsert: true, session }
        );

        // Tokeny wydane przed przywróceniem kopii nie mogą pozostać ważne.
        await User.updateMany({}, { $inc: { tokenVersion: 1 } }, { session });
      });
    } finally {
      await session.endSession();
    }

    return publishRestore(version, restored);
  }

  const snapshots = {};
  for (const [name, model] of RESTORE_COLLECTIONS) {
    snapshots[name] = await model.find({}).lean();
  }
  const snapshotChanges = await QuestionChange.find({}).lean().catch(() => null);

  let restored = {};
  try {
    restored = await applyCollections(payload.collections);

    await QuestionChange.deleteMany({});
    await Meta.updateOne(
      { key: "questions" },
      { $set: { version, updatedAt: new Date() } },
      { upsert: true }
    );
    await User.updateMany({}, { $inc: { tokenVersion: 1 } });

    return await publishRestore(version, restored);
  } catch (error) {
    try {
      await applyCollections(snapshots);
      if (Array.isArray(snapshotChanges)) {
        await QuestionChange.deleteMany({});
        if (snapshotChanges.length > 0) {
          await QuestionChange.insertMany(snapshotChanges);
        }
      }
      clearSessionVersionCache();
      console.error("Przywrócono snapshot po nieudanym restore.");
    } catch (rollbackError) {
      console.error("Nie udało się przywrócić snapshotu po błędzie:", rollbackError);
    }
    throw error;
  }
}

module.exports = {
  RESTORE_COLLECTIONS,
  validateDocuments,
  chunkDocuments,
  restoreBackupData,
  transactionsSupported,
};
