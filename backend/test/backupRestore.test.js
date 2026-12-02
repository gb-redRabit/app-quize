const test = require("node:test");
const assert = require("node:assert/strict");
const { validateDocuments } = require("../src/services/backupRestore");

function payloadWith(overrides = {}) {
  return {
    collections: {
      questions: [],
      users: [],
      answer_events: [],
      quiz_sessions: [],
      ...overrides,
    },
  };
}

test("validateDocuments akceptuje puste kolekcje", () => {
  assert.doesNotThrow(() => validateDocuments(payloadWith()));
});

test("validateDocuments odrzuca niepełne pytanie przed czyszczeniem bazy", () => {
  const payload = payloadWith({ questions: [{ ID: 1, question: "Bez odpowiedzi?" }] });
  assert.throws(
    () => validateDocuments(payload),
    /Nieprawidłowy dokument w kolekcji questions/
  );
});

test("validateDocuments odrzuca użytkownika bez hasła", () => {
  const payload = payloadWith({ users: [{ login: "admin" }] });
  assert.throws(
    () => validateDocuments(payload),
    /Nieprawidłowy dokument w kolekcji users/
  );
});
