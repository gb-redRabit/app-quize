const test = require("node:test");
const assert = require("node:assert/strict");
const { validateBackup, parseBackupText, describeBackup } = require("../restoreBackup");

function validBackup() {
  return {
    format: "quiz-app-backup",
    formatVersion: 1,
    createdAt: "2026-12-02T10:00:00.000Z",
    collections: {
      questions: [{ ID: 1 }],
      users: [{ _id: "u1" }],
      answer_events: [],
      quiz_sessions: [],
    },
  };
}

test("validateBackup akceptuje poprawny plik", () => {
  const payload = validateBackup(validBackup());
  assert.equal(payload.format, "quiz-app-backup");
  assert.match(describeBackup(payload), /questions: 1/);
  assert.match(describeBackup(payload), /users: 1/);
});

test("validateBackup odrzuca obcy format", () => {
  const payload = validBackup();
  payload.format = "something-else";
  assert.throws(() => validateBackup(payload), /Nieobsługiwany format/);
});

test("validateBackup odrzuca brak wymaganej kolekcji", () => {
  const payload = validBackup();
  delete payload.collections.users;
  assert.throws(() => validateBackup(payload), /Brak lub nieprawidłowa kolekcja w kopii: users/);
});

test("validateBackup odrzuca nowszą wersję formatu", () => {
  const payload = validBackup();
  payload.formatVersion = 2;
  assert.throws(() => validateBackup(payload), /Nieobsługiwana wersja/);
});

test("parseBackupText akceptuje BOM i odrzuca uszkodzony JSON", () => {
  const text = `\uFEFF${JSON.stringify(validBackup())}`;
  assert.equal(parseBackupText(text).format, "quiz-app-backup");
  assert.throws(() => parseBackupText("{nie-json"), /JSON/);
});
