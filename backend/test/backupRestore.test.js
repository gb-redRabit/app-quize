const test = require("node:test");
const assert = require("node:assert/strict");
const {
  validateDocuments,
  transactionsSupported,
} = require("../src/services/backupRestore");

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

function validQuestion(ID = 1) {
  return {
    ID,
    question: "Pytanie?",
    answer_a: { answer: "A", isCorret: true },
    answer_b: { answer: "B", isCorret: false },
    answer_c: { answer: "C", isCorret: false },
    category: "Test",
  };
}

function validUser(login = "user") {
  return { login, password: "hash" };
}

test("validateDocuments akceptuje puste kolekcje", () => {
  assert.doesNotThrow(() => validateDocuments(payloadWith()));
});

test("transactionsSupported: bez połączenia z bazą zwraca false (fallback)", async () => {
  assert.equal(await transactionsSupported(), false);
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

test("validateDocuments odrzuca kopię z użytkownikami bez administratora", () => {
  assert.throws(
    () =>
      validateDocuments(
        payloadWith({
          users: [{ login: "user", password: "hash", rola: "user" }],
        })
      ),
    /konta administratora/
  );
  assert.doesNotThrow(() =>
    validateDocuments(
      payloadWith({
        users: [{ login: "admin", password: "hash", rola: "admin" }],
      })
    )
  );
});

test("validateDocuments odrzuca duplikaty kluczy przed czyszczeniem bazy", () => {
  assert.throws(
    () =>
      validateDocuments(
        payloadWith({ questions: [validQuestion(1), validQuestion(1)] })
      ),
    /Zduplikowany klucz w kolekcji questions/
  );

  assert.throws(
    () =>
      validateDocuments(
        payloadWith({ users: [validUser("admin"), validUser("admin")] })
      ),
    /Zduplikowany klucz w kolekcji users/
  );
});
