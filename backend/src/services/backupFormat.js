const BACKUP_FORMAT = "quiz-app-backup";
const BACKUP_FORMAT_VERSION = 1;
const REQUIRED_COLLECTIONS = [
  "questions",
  "users",
  "answer_events",
  "quiz_sessions",
];

function validationError(message) {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
}

function validateBackup(payload) {
  if (!payload || typeof payload !== "object") {
    throw validationError("Plik nie zawiera obiektu kopii zapasowej.");
  }
  if (payload.format !== BACKUP_FORMAT) {
    throw validationError(
      `Nieobsługiwany format kopii: ${payload.format || "(brak)"}.`
    );
  }
  if (payload.formatVersion !== BACKUP_FORMAT_VERSION) {
    throw validationError(
      `Nieobsługiwana wersja kopii: ${payload.formatVersion ?? "(brak)"}.`
    );
  }
  if (!payload.collections || typeof payload.collections !== "object") {
    throw validationError("Kopia nie zawiera sekcji collections.");
  }
  for (const name of REQUIRED_COLLECTIONS) {
    if (!Array.isArray(payload.collections[name])) {
      throw validationError(
        `Brak lub nieprawidłowa kolekcja w kopii: ${name}.`
      );
    }
  }
  return payload;
}

function parseBackupText(text) {
  const normalized = String(text || "").replace(/^\uFEFF/, "");
  return validateBackup(JSON.parse(normalized));
}

function describeBackup(payload) {
  return REQUIRED_COLLECTIONS.map(
    (name) => `${name}: ${payload.collections[name].length}`
  ).join(", ");
}

module.exports = {
  BACKUP_FORMAT,
  BACKUP_FORMAT_VERSION,
  REQUIRED_COLLECTIONS,
  validateBackup,
  parseBackupText,
  describeBackup,
};
