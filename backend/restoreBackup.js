require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");
const mongoose = require("mongoose");
const connectDB = require("./src/config/database");
const Question = require("./src/models/Question");
const User = require("./src/models/User");
const AnswerEvent = require("./src/models/AnswerEvent");
const QuizSession = require("./src/models/QuizSession");
const QuestionChange = require("./src/models/QuestionChange");
const Meta = require("./src/models/Meta");
const { refreshStats } = require("./src/controllers/questionsController");
const {
  BACKUP_FORMAT,
  BACKUP_FORMAT_VERSION,
} = require("./src/controllers/backupController");

// Kolejność nie ma znaczenia (brak kluczy obcych), ale trzymamy ją jawnie.
const RESTORE_COLLECTIONS = [
  ["questions", Question],
  ["users", User],
  ["answer_events", AnswerEvent],
  ["quiz_sessions", QuizSession],
];

function usage() {
  console.log(
    [
      "Użycie:",
      "  node restoreBackup.js <plik.json> --dry-run",
      "  node restoreBackup.js <plik.json> --yes",
      "",
      "  --dry-run  tylko sprawdza plik i pokazuje liczbę dokumentów",
      "  --yes      potwierdza nadpisanie danych w bazie (wymagane)",
    ].join("\n")
  );
}

function validateBackup(payload) {  if (!payload || typeof payload !== "object") {
    throw new Error("Plik nie zawiera obiektu kopii zapasowej.");
  }
  if (payload.format !== BACKUP_FORMAT) {
    throw new Error(`Nieobsługiwany format kopii: ${payload.format || "(brak)"}.`);
  }
  if (payload.formatVersion !== BACKUP_FORMAT_VERSION) {
    throw new Error(
      `Nieobsługiwana wersja kopii: ${payload.formatVersion ?? "(brak)"}.`
    );
  }
  if (!payload.collections || typeof payload.collections !== "object") {
    throw new Error("Kopia nie zawiera sekcji collections.");
  }
  for (const [name] of RESTORE_COLLECTIONS) {
    if (!Array.isArray(payload.collections[name])) {
      throw new Error(`Brak lub nieprawidłowa kolekcja w kopii: ${name}.`);
    }
  }
  return payload;
}

function parseBackupText(text) {
  const normalized = String(text || "").replace(/^\uFEFF/, "");
  return validateBackup(JSON.parse(normalized));
}

function describeBackup(payload) {
  return RESTORE_COLLECTIONS.map(
    ([name]) => `${name}: ${payload.collections[name].length}`
  ).join(", ");
}

async function restoreCollections(payload) {
  for (const [name, model] of RESTORE_COLLECTIONS) {
    const documents = payload.collections[name];
    await model.deleteMany({});
    if (documents.length > 0) await model.insertMany(documents);
    console.log(`Przywrócono ${name}: ${documents.length}`);
  }

  // Kolejna wersja pytań musi być większa niż u klientów, żeby PWA pobrała
  // pełny snapshot zamiast polegać na nieaktualnej delcie.
  await QuestionChange.deleteMany({});
  await Meta.updateOne(
    { key: "questions" },
    { $set: { version: Date.now(), updatedAt: new Date() } },
    { upsert: true }
  );

  // Statystyki są pochodne — liczymy je od nowa po przywróceniu pytań.
  await refreshStats();

  // Tokeny wydane przed przywróceniem kopii nie mogą pozostać ważne.
  await User.updateMany({}, { $inc: { tokenVersion: 1 } });
}

async function main() {
  const args = process.argv.slice(2);
  const file = args.find((arg) => !arg.startsWith("--"));
  const confirmed = args.includes("--yes");
  const dryRun = args.includes("--dry-run");

  if (!file) {
    usage();
    process.exit(1);
  }
  if (!process.env.MONGO_URI) {
    console.error("Brak MONGO_URI w backend/.env.");
    process.exit(1);
  }

  const absolutePath = path.resolve(file);
  let payload;
  try {
    payload = parseBackupText(fs.readFileSync(absolutePath, "utf8"));
  } catch (error) {
    console.error(`Nie można wczytać kopii: ${error.message}`);
    process.exit(1);
  }

  console.log(`Kopia: ${absolutePath}`);
  console.log(`Utworzona: ${payload.createdAt || "nieznana data"}`);
  console.log(`Zawartość: ${describeBackup(payload)}`);

  if (dryRun) {
    console.log("--dry-run: nic nie zmieniono.");
    return;
  }
  if (!confirmed) {
    console.error(
      "Przerwano: przywrócenie NADPISZE dane w bazie. Dodaj --yes, aby potwierdzić."
    );
    process.exit(1);
  }

  await connectDB();
  try {
    await restoreCollections(payload);
    console.log("Przywracanie zakończone. Zaloguj się ponownie w aplikacji.");
  } finally {
    await mongoose.disconnect();
  }
}

module.exports = { validateBackup, parseBackupText, describeBackup, restoreCollections };

if (require.main === module) {
  main().catch((error) => {
    console.error("Błąd przywracania kopii:", error);
    process.exit(1);
  });
}
