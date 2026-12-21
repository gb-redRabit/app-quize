const test = require("node:test");
const assert = require("node:assert/strict");

const collections = {
  Question: [{ ID: 1, question: "Q?" }],
  User: [{ _id: "u1", login: "admin" }],
  AnswerEvent: [{ userId: "u1", questionId: 1 }],
  QuizSession: [{ userId: "u1", correct: 1 }],
  QuestionChange: [{ version: 1, action: "upsert" }],
  Stats: [{ totalQuestions: 1 }],
  Meta: [{ key: "questions", version: 1 }],
  CategoryGroup: [{ key: "pozostale", name: "Pozostałe", isFallback: true }],
};

const modelPaths = {
  Question: require.resolve("../src/models/Question"),
  User: require.resolve("../src/models/User"),
  AnswerEvent: require.resolve("../src/models/AnswerEvent"),
  QuizSession: require.resolve("../src/models/QuizSession"),
  QuestionChange: require.resolve("../src/models/QuestionChange"),
  Stats: require.resolve("../src/models/Stats"),
  Meta: require.resolve("../src/models/Meta"),
  CategoryGroup: require.resolve("../src/models/CategoryGroup"),
};

for (const [name, modelPath] of Object.entries(modelPaths)) {
  require.cache[modelPath] = {
    id: modelPath,
    filename: modelPath,
    loaded: true,
    exports: {
      find: () => ({ lean: async () => collections[name] }),
    },
  };
}

const controller = require("../src/controllers/backupController");

function makeRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    chunks: [],
    ended: false,
    setHeader(key, value) {
      this.headers[key] = value;
      return this;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    write(chunk) {
      this.chunks.push(chunk);
      return true;
    },
    end() {
      this.ended = true;
      this.body = JSON.parse(this.chunks.join(""));
      return this;
    },
  };
}

test("buildBackup zwraca manifest i wszystkie kolekcje", async () => {
  const payload = await controller.buildBackup();

  assert.equal(payload.format, "quiz-app-backup");
  assert.equal(payload.formatVersion, 1);
  assert.equal(typeof payload.createdAt, "string");
  assert.equal(payload.counts.questions, 1);
  assert.equal(payload.counts.users, 1);
  assert.deepEqual(payload.collections.questions, collections.Question);
  assert.deepEqual(payload.collections.meta, collections.Meta);
});

test("exportBackup ustawia nagłówki pobierania i zwraca JSON", async () => {
  const res = makeRes();
  await controller.exportBackup({}, res);

  assert.equal(res.statusCode, 200);
  assert.match(res.headers["Content-Type"], /application\/json/);
  assert.match(
    res.headers["Content-Disposition"],
    /^attachment; filename="quiz-backup-.+\.json"$/
  );
  assert.equal(res.headers["Cache-Control"], "no-store");
  assert.equal(res.ended, true);
  assert.equal(res.body.format, "quiz-app-backup");
  assert.equal(res.body.counts.questions, 1);
  assert.equal(res.body.counts.users, 1);
  assert.deepEqual(res.body.collections.questions, collections.Question);
  assert.deepEqual(res.body.collections.meta, collections.Meta);
});

test("backupFilename ma bezpieczną nazwę z datą", () => {
  const filename = controller.backupFilename(new Date("2026-12-02T10:20:30.000Z"));
  assert.equal(filename, "quiz-backup-2026-12-02T10-20-30-000Z.json");
});
