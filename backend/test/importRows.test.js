const test = require("node:test");
const assert = require("node:assert/strict");

const state = {
  lastId: 10,
  inserted: [],
  versionBumps: 0,
  changeLog: [],
  emitted: null,
};

const questionPath = require.resolve("../src/models/Question");
require.cache[questionPath] = {
  id: questionPath,
  filename: questionPath,
  loaded: true,
  exports: {
    findOne: async () => (state.lastId ? { ID: state.lastId } : null),
    insertMany: async (documents) => {
      state.inserted.push(...documents);
      return documents;
    },
    countDocuments: async () => state.inserted.length,
    aggregate: async () => [],
  },
};

const statsPath = require.resolve("../src/models/Stats");
require.cache[statsPath] = {
  id: statsPath,
  filename: statsPath,
  loaded: true,
  exports: { findOneAndUpdate: async () => ({}) },
};

const changePath = require.resolve("../src/models/QuestionChange");
require.cache[changePath] = {
  id: changePath,
  filename: changePath,
  loaded: true,
  exports: {
    create: async (entry) => {
      state.changeLog.push(entry);
      return entry;
    },
  },
};

const versionPath = require.resolve("../src/utils/questionsVersion");
require.cache[versionPath] = {
  id: versionPath,
  filename: versionPath,
  loaded: true,
  exports: {
    bumpQuestionsVersion: async () => {
      state.versionBumps += 1;
      return { version: 5 };
    },
    getQuestionsVersion: async () => ({ version: 5 }),
  },
};

const eventsPath = require.resolve("../src/utils/events");
require.cache[eventsPath] = {
  id: eventsPath,
  filename: eventsPath,
  loaded: true,
  exports: { emit: (name, payload) => (state.emitted = { name, payload }) },
};

const controller = require("../src/controllers/questionsController");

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

function row(overrides = {}) {
  return {
    question: "Pytanie z wklejenia?",
    answer_a: { answer: "A", isCorret: true },
    answer_b: { answer: "B", isCorret: false },
    answer_c: { answer: "C", isCorret: false },
    category: "Test",
    ...overrides,
  };
}

function reset() {
  state.lastId = 10;
  state.inserted = [];
  state.versionBumps = 0;
  state.changeLog = [];
  state.emitted = null;
}

test("importQuestionsFromRows nadaje kolejne ID i zapisuje wiersze", async () => {
  reset();
  const res = makeRes();
  await controller.importQuestionsFromRows(
    { body: { rows: [row(), row({ question: "Drugie?" })] } },
    res
  );

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.added, 2);
  assert.deepEqual(
    state.inserted.map((doc) => doc.ID),
    [11, 12]
  );
  assert.equal(state.versionBumps, 1);
  assert.equal(state.changeLog.length, 1);
  assert.equal(state.emitted.payload.action, "import-rows");
});

test("importQuestionsFromRows odrzuca błędny wiersz przed zapisem", async () => {
  reset();
  const res = makeRes();
  await controller.importQuestionsFromRows(
    { body: { rows: [row(), row({ category: "" })] } },
    res
  );

  assert.equal(res.statusCode, 400);
  assert.equal(state.inserted.length, 0);
  assert.equal(res.body.errors[0].row, 2);
});

test("importQuestionsFromRows odrzuca pusty import i limit 30000", async () => {
  const empty = makeRes();
  await controller.importQuestionsFromRows({ body: { rows: [] } }, empty);
  assert.equal(empty.statusCode, 400);

  const tooMany = makeRes();
  await controller.importQuestionsFromRows(
    { body: { rows: Array.from({ length: 30001 }, () => row()) } },
    tooMany
  );
  assert.equal(tooMany.statusCode, 400);
});
