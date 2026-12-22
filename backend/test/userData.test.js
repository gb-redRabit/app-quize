const test = require("node:test");
const assert = require("node:assert/strict");

const state = {
  user: null,
  events: [],
  sessions: [],
  eventFindOne: null,
  eventCount: 0,
  lastEventUpdated: null,
  eventFindCalls: 0,
  legacyExists: false,
  userExists: true,
  createdEvent: null,
  createError: null,
  eventUpdates: [],
  userUpdates: [],
  deleteFilters: [],
  deletedEvents: 0,
  userUpdateResult: { modifiedCount: 0 },
  sessionUpdate: null,
  sessionUpdateResult: undefined,
  sessionCreate: null,
  sessionOne: null,
  sessionFindFilter: null,
  sessionFindCalls: 0,
  sessionPipeline: null,
};

function mockModel(path, exports) {
  require.cache[path] = { id: path, filename: path, loaded: true, exports };
}

mockModel(require.resolve("../src/models/User"), {
  findById: () => ({
    select: () => ({ lean: async () => state.user }),
  }),
  exists: async (filter) =>
    Object.prototype.hasOwnProperty.call(filter, "hquestion.id")
      ? state.legacyExists
      : state.userExists,
  updateOne: async (filter, update) => {
    state.userUpdates.push({ filter, update });
    return state.userUpdateResult;
  },
});

mockModel(require.resolve("../src/models/AnswerEvent"), {
  findOne: (filter) => {
    if (filter && filter.questionId === undefined) {
      return {
        sort: () => ({
          select: () => ({ lean: async () => state.lastEventUpdated }),
        }),
      };
    }
    return Promise.resolve(state.eventFindOne);
  },
  countDocuments: async () => state.eventCount,
  find: () => {
    state.eventFindCalls += 1;
    return { sort: () => ({ lean: async () => state.events }) };
  },
  create: async (document) => {
    state.createdEvent = document;
    if (state.createError) throw state.createError;
    return document;
  },
  updateOne: async (filter, update) => {
    state.eventUpdates.push({ filter, update });
  },
  deleteMany: async (filter) => {
    state.deleteFilters.push(filter);
    return { deletedCount: state.deletedEvents };
  },
});

mockModel(require.resolve("../src/models/QuizSession"), {
  find: () => {
    state.sessionFindCalls += 1;
    return { sort: () => ({ lean: async () => state.sessions }) };
  },
  aggregate: async (pipeline) => {
    state.sessionFindCalls += 1;
    state.sessionPipeline = pipeline;
    return state.sessions;
  },
  findOne: (filter) => {
    state.sessionFindFilter = filter;
    return { lean: async () => state.sessionOne };
  },
  updateOne: async (filter, update, options) => {
    state.sessionUpdate = { filter, update, options };
    return state.sessionUpdateResult;
  },
  create: async (document) => {
    state.sessionCreate = document;
  },
  deleteMany: async () => ({ deletedCount: 0 }),
});

const userData = require("../src/services/userData");

function reset() {
  state.user = null;
  state.events = [];
  state.sessions = [];
  state.eventFindOne = null;
  state.eventCount = 0;
  state.lastEventUpdated = null;
  state.eventFindCalls = 0;
  state.legacyExists = false;
  state.userExists = true;
  state.createdEvent = null;
  state.createError = null;
  state.eventUpdates = [];
  state.userUpdates = [];
  state.deleteFilters = [];
  state.deletedEvents = 0;
  state.userUpdateResult = { modifiedCount: 0 };
  state.sessionUpdate = null;
  state.sessionUpdateResult = undefined;
  state.sessionCreate = null;
  state.sessionOne = null;
  state.sessionFindFilter = null;
  state.sessionFindCalls = 0;
  state.sessionPipeline = null;
}

test("addHistoryEntry: idempotentny po clientId i bez nieznanych pól", async () => {
  reset();

  await userData.addHistoryEntry("u1", {
    clientId: "c1",
    category: "Cywilne",
    correct: 3,
    _id: "ignored",
    userId: "attacker",
    password: "secret",
  });

  assert.deepEqual(state.sessionUpdate.filter, { userId: "u1", clientId: "c1" });
  assert.deepEqual(state.sessionUpdate.update, {
    $setOnInsert: { clientId: "c1", category: "Cywilne", correct: 3 },
  });
  assert.deepEqual(state.sessionUpdate.options, { upsert: true });
});

test("addHistoryEntry: podbija historyVersion tylko przy nowym wpisie", async () => {
  reset();
  state.sessionUpdateResult = { upsertedCount: 1 };

  await userData.addHistoryEntry("u1", { clientId: "c1", category: "Karne" });

  assert.deepEqual(state.userUpdates, [
    { filter: { _id: "u1" }, update: { $inc: { historyVersion: 1 } } },
  ]);

  reset();
  state.sessionUpdateResult = { upsertedCount: 0 };
  await userData.addHistoryEntry("u1", { clientId: "c1", category: "Karne" });
  assert.deepEqual(state.userUpdates, []);
});

test("addHistoryEntry: bez clientId tworzy nową sesję z userId", async () => {
  reset();

  await userData.addHistoryEntry("u1", { category: "Karne", correct: 1 });

  assert.deepEqual(state.sessionCreate, {
    category: "Karne",
    correct: 1,
    userId: "u1",
  });
  assert.deepEqual(state.userUpdates, [
    { filter: { _id: "u1" }, update: { $inc: { historyVersion: 1 } } },
  ]);
});

test("clearHistory: czyści tablicę i podbija historyVersion", async () => {
  reset();

  await userData.clearHistory("u1");

  assert.deepEqual(state.userUpdates, [
    {
      filter: { _id: "u1" },
      update: { $set: { history: [] }, $inc: { historyVersion: 1 } },
    },
  ]);
});

test("getUserHistoryResponse: ETag pozwala zwrócić 304 bez czytania sesji", async () => {
  reset();
  state.user = {
    history: [{ clientId: "legacy" }],
    historyVersion: 3,
    tokenVersion: 2,
  };
  state.sessions = [
    {
      _id: "507f1f77bcf86cd799439011",
      clientId: "s1",
      category: "Nowa",
      list: [],
    },
  ];

  const notModified = await userData.getUserHistoryResponse("u1", {
    summary: true,
    ifNoneMatch: 'W/"hist-s-3-2"',
  });
  assert.deepEqual(notModified, {
    notModified: true,
    etag: 'W/"hist-s-3-2"',
  });
  assert.equal(state.sessionFindCalls, 0);

  const fresh = await userData.getUserHistoryResponse("u1", {
    summary: true,
    ifNoneMatch: 'W/"hist-s-2-2"',
  });
  assert.equal(fresh.notModified, undefined);
  assert.equal(fresh.etag, 'W/"hist-s-3-2"');
  assert.equal(fresh.history.length, 2);
  assert.equal(fresh.history[1].summary, true);
  assert.equal(state.sessionFindCalls, 1);
  assert.ok(Array.isArray(state.sessionPipeline));
  const project = state.sessionPipeline.find((stage) => stage && stage.$project);
  assert.equal(project.$project.questionTimes, undefined);
  assert.ok(project.$project.list);
  assert.equal(project.$project._id, undefined, "_id zostaje domyślnie");

  const wildcard = await userData.getUserHistoryResponse("u1", {
    summary: false,
    ifNoneMatch: "*",
  });
  assert.equal(wildcard.notModified, true);
  assert.equal(wildcard.etag, 'W/"hist-f-3-2"');
});

test("addAnswer: brak użytkownika zwraca null i nie zapisuje eventu", async () => {
  reset();
  state.userExists = false;

  const result = await userData.addAnswer("u1", {
    id: 5,
    correct: true,
    category: "Cywilne",
  });

  assert.equal(result, null);
  assert.equal(state.createdEvent, null);
});

test("addAnswer: istniejący event false → true aktualizuje kategorię", async () => {
  reset();
  state.eventFindOne = { _id: "e1", correct: false };

  const result = await userData.addAnswer("u1", {
    id: 5,
    correct: true,
    category: "Nowa",
  });

  assert.equal(result, "event");
  assert.deepEqual(state.eventUpdates, [
    { filter: { _id: "e1" }, update: { $set: { correct: true, category: "Nowa" } } },
  ]);
});

test("addAnswer: istniejący event true → false aktualizuje poprawność", async () => {
  reset();
  state.eventFindOne = { _id: "e1", correct: true, category: "Cywilne" };

  const result = await userData.addAnswer("u1", {
    id: 5,
    correct: false,
    category: "Cywilne",
  });

  assert.equal(result, "event");
  assert.deepEqual(state.eventUpdates, [
    {
      filter: { _id: "e1" },
      update: { $set: { correct: false, category: "Cywilne" } },
    },
  ]);
});

test("addAnswer: legacy true → false aktualizuje wpis w miejscu", async () => {
  reset();
  state.legacyExists = true;

  const result = await userData.addAnswer("u1", {
    id: 5,
    correct: false,
    category: "Nowa",
  });

  assert.equal(result, "legacy");
  assert.deepEqual(state.userUpdates[0].update, {
    $set: {
      "hquestion.$.correct": false,
      "hquestion.$.category": "Nowa",
    },
  });
});

test("addAnswer: legacy false → true aktualizuje wpis w miejscu", async () => {
  reset();
  state.legacyExists = true;

  const result = await userData.addAnswer("u1", {
    id: 5,
    correct: true,
    category: "Nowa",
  });

  assert.equal(result, "legacy");
  assert.equal(state.userUpdates.length, 1);
  assert.deepEqual(state.userUpdates[0].update, {
    $set: {
      "hquestion.$.correct": true,
      "hquestion.$.category": "Nowa",
    },
  });
});

test("addAnswer: nowe pytanie trafia do answer_events", async () => {
  reset();

  const result = await userData.addAnswer("u1", {
    id: 5,
    correct: false,
    category: "Cywilne",
  });

  assert.equal(result, "event");
  assert.deepEqual(state.createdEvent, {
    userId: "u1",
    questionId: 5,
    correct: false,
    category: "Cywilne",
  });
});

test("addAnswer: wyścig E11000 zachowuje poprawność z żądania", async () => {
  reset();
  state.createError = Object.assign(new Error("duplicate"), { code: 11000 });

  const result = await userData.addAnswer("u1", {
    id: 5,
    correct: false,
    category: "Karne",
  });

  assert.equal(result, "event");
  assert.deepEqual(state.eventUpdates[0], {
    filter: { userId: "u1", questionId: 5 },
    update: { $set: { correct: false, category: "Karne" } },
  });
});

test("getUserHQuestionResponse: ETag pozwala zwrócić 304 bez czytania wszystkich eventów", async () => {
  reset();
  state.user = {
    hquestion: [{ id: 1, correct: true, category: "X" }],
    tokenVersion: 2,
  };
  state.eventCount = 5;
  state.lastEventUpdated = { updatedAt: new Date("2026-12-01T10:00:00.000Z") };
  state.events = [{ questionId: 2, correct: false, category: "Y" }];

  const full = await userData.getUserHQuestionResponse("u1");
  assert.equal(full.notModified, undefined);
  assert.equal(full.hquestion.length, 2);
  assert.deepEqual(full.hquestion[1], { id: 2, correct: false, category: "Y" });
  assert.match(full.etag, /^W\/"hq-5-/);
  assert.equal(state.eventFindCalls, 1);

  const notModified = await userData.getUserHQuestionResponse("u1", {
    ifNoneMatch: full.etag,
  });
  assert.deepEqual(notModified, { notModified: true, etag: full.etag });
  assert.equal(state.eventFindCalls, 1, "304 nie pobiera eventów");

  state.eventCount = 6;
  const changed = await userData.getUserHQuestionResponse("u1", {
    ifNoneMatch: full.etag,
  });
  assert.equal(changed.notModified, undefined);
  assert.notEqual(changed.etag, full.etag);

  state.user = null;
  assert.equal(await userData.getUserHQuestionResponse("missing"), null);
});

test("clearCategoryAnswers: sumuje legacy i eventy", async () => {
  reset();
  state.userUpdateResult = { modifiedCount: 2 };
  state.deletedEvents = 3;

  const removed = await userData.clearCategoryAnswers("u1", "Cywilne");

  assert.equal(removed, 5);
  assert.deepEqual(state.userUpdates[0], {
    filter: { _id: "u1" },
    update: { $pull: { hquestion: { category: "Cywilne" } } },
  });
  assert.deepEqual(state.deleteFilters, [{ userId: "u1", category: "Cywilne" }]);
});

test("getUserHistory: scala legacy i sesje, pomijając duplikaty clientId", async () => {
  reset();
  state.user = {
    history: [
      { clientId: "c1", category: "Stara" },
      { clientId: null, category: "Bez id" },
    ],
  };
  state.sessions = [
    { clientId: "c1", category: "Nowa", questionTimes: null, list: null },
  ];

  const history = await userData.getUserHistory("u1");

  assert.equal(history.length, 2);
  assert.deepEqual(history[0], { clientId: null, category: "Bez id" });
  assert.equal(history[1].category, "Nowa");
  assert.deepEqual(history[1].questionTimes, []);
  assert.deepEqual(history[1].list, []);
});

test("getUserHistory summary: skraca sesje, legacy zostaje pełne", async () => {
  reset();
  state.user = {
    history: [{ clientId: "legacy", category: "Stara", list: [{ id_questions: 1, answer: "answer_a" }] }],
  };
  state.sessions = [
    {
      _id: "507f1f77bcf86cd799439011",
      clientId: "c1",
      category: "Nowa",
      correct: 1,
      wrong: 1,
      data: "2026-11-20T10:00:00.000Z",
      questionTimes: [1, 2],
      list: [
        { id_questions: 5, answer: "answer_a", answerLetter: "A", correctLetter: "B", correct: false },
        { id_questions: 6, answer: "answer_c", answerLetter: "C", correctLetter: "C", correct: true },
        { id_questions: 7, answer: "answer_b" },
      ],
    },
  ];

  const history = await userData.getUserHistory("u1", { summary: true });

  assert.deepEqual(history[0].list, [{ id_questions: 1, answer: "answer_a" }]);
  assert.equal(history[0].summary, undefined);
  const summary = history[1];
  assert.equal(summary.summary, true);
  assert.equal(summary.sessionId, "507f1f77bcf86cd799439011");
  assert.equal(summary.questionTimes, undefined);
  assert.deepEqual(summary.list, [
    { id_questions: 5, correct: false },
    { id_questions: 6, correct: true },
    { id_questions: 7, answer: "answer_b" },
  ]);
  assert.equal(summary.correct, 1);
});

test("getHistorySession: zwraca pełny wpis tylko dla właściciela", async () => {
  reset();
  state.sessionOne = {
    _id: "507f1f77bcf86cd799439011",
    clientId: "c1",
    category: "Nowa",
    questionTimes: [1],
    list: [{ id_questions: 5, answer: "answer_a", correct: true }],
  };

  const entry = await userData.getHistorySession("u1", "507f1f77bcf86cd799439011");

  assert.deepEqual(state.sessionFindFilter, {
    _id: "507f1f77bcf86cd799439011",
    userId: "u1",
  });
  assert.equal(entry.sessionId, "507f1f77bcf86cd799439011");
  assert.equal(entry.summary, undefined);
  assert.deepEqual(entry.questionTimes, [1]);
  assert.equal(entry.list[0].answer, "answer_a");

  assert.equal(await userData.getHistorySession("u1", "not-an-id"), null);
  state.sessionOne = null;
  assert.equal(await userData.getHistorySession("u1", "507f1f77bcf86cd799439011"), null);
});
