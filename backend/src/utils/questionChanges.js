const QuestionChange = require("../models/QuestionChange");

const BULK_ACTIONS = new Set([
  "bulk",
  "clear",
  "import",
  "import-rows",
  "delete-category",
  "flag",
  "batch-edit",
]);

/**
 * Czy zmiany wymagają pełnego snapshotu? Każda akcja inna niż punktowy
 * upsert/delete (lub wpis bez ID) unieważnia cały zakres delta sync.
 */
function requiresFullSnapshot(rows = []) {
  return (Array.isArray(rows) ? rows : []).some(
    (row) =>
      !row ||
      row.ID == null ||
      BULK_ACTIONS.has(row.action) ||
      (row.action !== "upsert" && row.action !== "delete")
  );
}

/**
 * Zapisuje wpis dziennika zmian. Nigdy nie wywraca mutacji pytania —
 * przy błędzie logowania klienci po prostu dostaną pełny snapshot.
 */
async function logQuestionChange(version, action, ID = null) {
  if (!Number.isFinite(Number(version)) || !action) return;
  try {
    await QuestionChange.create({
      version: Number(version),
      action,
      ID: ID == null ? null : Number(ID),
    });
  } catch (error) {
    console.warn("Nie udało się zapisać zmiany pytania:", error?.message || error);
  }
}

async function logQuestionBulkChange(version, action = "bulk") {
  return logQuestionChange(version, action || "bulk", null);
}

module.exports = { logQuestionChange, logQuestionBulkChange, requiresFullSnapshot };
