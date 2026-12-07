const test = require("node:test");
const assert = require("node:assert/strict");

const state = { restoreCalls: 0, restoredPayload: null, password: "hash", bcryptThrows: false };

const modelPaths = {
  Question: require.resolve("../src/models/Question"),
  User: require.resolve("../src/models/User"),
  AnswerEvent: require.resolve("../src/models/AnswerEvent"),
  QuizSession: require.resolve("../src/models/QuizSession"),
  QuestionChange: require.resolve("../src/models/QuestionChange"),
  Stats: require.resolve("../src/models/Stats"),
  Meta: require.resolve("../src/models/Meta"),
};

for (const modelPath of Object.values(modelPaths)) {
  require.cache[modelPath] = {
    id: modelPath,
    filename: modelPath,
    loaded: true,
    exports: {
      find: () => ({ lean: async () => [] }),
      findById: () => ({
        select: async () => ({ password: state.password }),
      }),
    },
  };
}

const bcryptPath = require.resolve("bcrypt");
require.cache[bcryptPath] = {
  id: bcryptPath,
  filename: bcryptPath,
  loaded: true,
  exports: {
    compare: async (password, hash) => {
      if (state.bcryptThrows) throw new Error("bcrypt failure");
      return password === "admin" && hash === "hash";
    },
  },
};

const restoreServicePath = require.resolve("../src/services/backupRestore");
require.cache[restoreServicePath] = {
  id: restoreServicePath,
  filename: restoreServicePath,
  loaded: true,
  exports: {
    restoreBackupData: async (payload) => {
      state.restoreCalls += 1;
      state.restoredPayload = payload;
      return {
        restored: { questions: 2, users: 1, answer_events: 0, quiz_sessions: 0 },
        version: 123,
      };
    },
  },
};

const controller = require("../src/controllers/backupController");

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

function makeRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

function makeReq(overrides = {}) {
  return {
    user: { id: "u1" },
    body: { password: "admin", confirm: "przywroc" },
    file: { buffer: Buffer.from(JSON.stringify(validBackup())) },
    ...overrides,
  };
}

test("restoreBackup przywraca bazę po poprawnym haśle i frazie", async () => {
  state.restoreCalls = 0;
  state.password = "hash";
  const res = makeRes();
  await controller.restoreBackup(makeReq(), res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
  assert.deepEqual(res.body.restored, {
    questions: 2,
    users: 1,
    answer_events: 0,
    quiz_sessions: 0,
  });
  assert.equal(state.restoreCalls, 1);
  assert.equal(state.restoredPayload.format, "quiz-app-backup");
});

test("restoreBackup odrzuca brak pliku", async () => {
  const res = makeRes();
  await controller.restoreBackup(makeReq({ file: null }), res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /Nie wybrano pliku/);
});

test("restoreBackup odrzuca złą frazę potwierdzenia", async () => {
  const res = makeRes();
  await controller.restoreBackup(makeReq({ body: { password: "admin", confirm: "tak" } }), res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /PRZYWRÓĆ/);
});

test("restoreBackup odrzuca złe hasło administratora", async () => {
  state.password = "inny-hash";
  const res = makeRes();
  await controller.restoreBackup(makeReq(), res);
  assert.equal(res.statusCode, 403);
  assert.match(res.body.message, /Nieprawidłowe hasło/);
  state.password = "hash";
});

test("restoreBackup odrzuca uszkodzony JSON", async () => {
  const res = makeRes();
  await controller.restoreBackup(
    makeReq({ file: { buffer: Buffer.from("{nie-json") } }),
    res
  );
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /Nieprawidłowy plik kopii/);
});

test("restoreBackup: błąd bcrypt zwraca kontrolowane 500", async () => {
  state.bcryptThrows = true;
  const res = makeRes();
  await controller.restoreBackup(makeReq(), res);
  state.bcryptThrows = false;

  assert.equal(res.statusCode, 500);
  assert.match(res.body.message, /Błąd przywracania kopii/);
});
