const test = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcrypt");

// --- Stuby modeli, żeby testować kontroler bez bazy ---
const userPath = require.resolve("../src/models/User");
const questionPath = require.resolve("../src/models/Question");
const answerEventPath = require.resolve("../src/models/AnswerEvent");
const quizSessionPath = require.resolve("../src/models/QuizSession");
const sessionVersionPath = require.resolve("../src/utils/sessionVersion");

const state = {
  existing: null,
  target: null,
  admins: 1,
  aggregate: [],
  aggregations: [],
  created: null,
  deleted: false,
  saved: null,
  updateOneCalls: [],
  updateOneResults: [],
  userExists: true,
  legacyQuestionExists: false,
  answerEvent: null,
  answerEventCount: 0,
  lastAnswerEventUpdated: null,
  answerEvents: [],
  answerEventCreateCalls: [],
  answerEventDeletedCount: 0,
  invalidateCalls: [],
  sessionOne: null,
  sessionFilter: null,
};

const fakeAnswerEventModel = {
  findOne: (filter) => {
    if (filter && filter.questionId === undefined) {
      return {
        sort: () => ({
          select: () => ({ lean: async () => state.lastAnswerEventUpdated }),
        }),
      };
    }
    return Promise.resolve(state.answerEvent);
  },
  countDocuments: async () => state.answerEventCount,
  find: () => ({
    sort: () => ({ lean: async () => state.answerEvents }),
  }),
  create: async (data) => {
    state.answerEventCreateCalls.push(data);
    return data;
  },
  updateOne: async () => ({ matchedCount: 1 }),
  deleteMany: async () => ({ deletedCount: state.answerEventDeletedCount }),
  aggregate: async () => [],
};

const fakeQuizSessionModel = {
  find: () => ({
    sort: () => ({ lean: async () => [] }),
  }),
  findOne: (filter) => {
    state.sessionFilter = filter;
    return { lean: async () => state.sessionOne };
  },
  updateOne: async () => ({ matchedCount: 1 }),
  create: async (data) => data,
  deleteMany: async () => ({ deletedCount: 0 }),
  aggregate: async () => [],
};

require.cache[answerEventPath] = {
  id: answerEventPath,
  filename: answerEventPath,
  loaded: true,
  exports: fakeAnswerEventModel,
};
require.cache[quizSessionPath] = {
  id: quizSessionPath,
  filename: quizSessionPath,
  loaded: true,
  exports: fakeQuizSessionModel,
};

const fakeUserModel = {
  findOne: async () => state.existing,
  // Testy potrzebują zarówno `await User.findById()`, jak i `.select()`.
  findById: () => {
    const query = {
      select: () => ({
        then: (resolve, reject) => Promise.resolve(state.target).then(resolve, reject),
        lean: async () => state.target,
      }),
      then: (resolve, reject) => Promise.resolve(state.target).then(resolve, reject),
    };
    return query;
  },
  countDocuments: async () => state.admins,
  create: async (data) => {
    state.created = {
      _id: "new-user-id",
      login: data.login,
      rola: data.rola,
      avatar: 0,
      avatarColors: "#416AFF",
      option: "light",
      hiddenCategory: [],
    };
    return state.created;
  },
  aggregate: async (pipeline = []) => {
    state.aggregations.push(pipeline);
    // Statystyki aktywności/kategorii używają $unwind — w testach zwracamy puste.
    if (pipeline.some((stage) => stage && stage.$unwind)) return [];
    return state.aggregate;
  },
  updateOne: async (...args) => {
    state.updateOneCalls.push(args);
    return state.updateOneResults.shift() || { matchedCount: 1, modifiedCount: 1 };
  },
  exists: async (filter = {}) => {
    if (filter && Object.prototype.hasOwnProperty.call(filter, "hquestion.id")) {
      return state.legacyQuestionExists;
    }
    return state.userExists;
  },
};

require.cache[userPath] = {
  id: userPath,
  filename: userPath,
  loaded: true,
  exports: fakeUserModel,
};
require.cache[questionPath] = {
  id: questionPath,
  filename: questionPath,
  loaded: true,
  exports: { countDocuments: async () => 100 },
};
require.cache[sessionVersionPath] = {
  id: sessionVersionPath,
  filename: sessionVersionPath,
  loaded: true,
  exports: {
    getSessionVersion: async () => 0,
    invalidateSessionVersion: (id) => state.invalidateCalls.push(String(id)),
    bumpSessionVersion: async () => 1,
  },
};

const controller = require("../src/controllers/usersController");
const { clearCache, CACHE_KEYS } = require("../src/utils/cache");

function makeRes() {
  return {
    statusCode: 200,
    body: null,
    headers: {},
    ended: false,
    status(code) {
      this.statusCode = code;
      return this;
    },
    set(name, value) {
      this.headers[name] = String(value);
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    end() {
      this.ended = true;
      return this;
    },
  };
}

function reset() {
  state.existing = null;
  state.target = null;
  state.admins = 1;
  state.aggregate = [];
  state.aggregations = [];
  state.created = null;
  state.deleted = false;
  state.saved = null;
  state.updateOneCalls = [];
  state.updateOneResults = [];
  state.userExists = true;
  state.legacyQuestionExists = false;
  state.answerEvent = null;
  state.answerEventCount = 0;
  state.lastAnswerEventUpdated = null;
  state.answerEvents = [];
  state.answerEventCreateCalls = [];
  state.answerEventDeletedCount = 0;
  state.invalidateCalls = [];
  state.sessionOne = null;
  state.sessionFilter = null;
  clearCache(CACHE_KEYS.USERS_STATS);
}

test("getUserHistory: 304 po zgodnym ETag bez pełnej odpowiedzi", async () => {
  reset();
  state.target = {
    history: [],
    historyVersion: 2,
    tokenVersion: 1,
  };
  const res = makeRes();

  await controller.getUserHistory(
    {
      user: { id: "u1" },
      query: { summary: "1" },
      headers: { "if-none-match": 'W/"hist-s-2-1"' },
    },
    res
  );

  assert.equal(res.statusCode, 304);
  assert.equal(res.ended, true);
  assert.equal(res.headers.ETag, 'W/"hist-s-2-1"');
  assert.equal(res.body, null);
});

test("getHQuestion: zwraca ETag i 304 przy zgodnym nagłówku", async () => {
  reset();
  state.target = { _id: "u1", hquestion: [], tokenVersion: 1 };
  const first = makeRes();

  await controller.getHQuestion({ user: { id: "u1" }, headers: {} }, first);

  assert.equal(first.statusCode, 200);
  assert.deepEqual(first.body, []);
  const etag = first.headers.ETag;
  assert.ok(etag);

  const second = makeRes();
  await controller.getHQuestion(
    { user: { id: "u1" }, headers: { "if-none-match": etag } },
    second
  );
  assert.equal(second.statusCode, 304);
  assert.equal(second.ended, true);
  assert.equal(second.body, null);
});

test("getHistorySession: zwraca pełny wpis albo 404", async () => {
  reset();
  state.sessionOne = {
    _id: "507f1f77bcf86cd799439011",
    clientId: "c1",
    category: "Nowa",
    list: [{ id_questions: 1, answer: "answer_a", correct: true }],
    questionTimes: [2],
  };
  const okRes = makeRes();

  await controller.getHistorySession(
    { user: { id: "u1" }, params: { sessionId: "507f1f77bcf86cd799439011" } },
    okRes
  );

  assert.equal(okRes.statusCode, 200);
  assert.equal(okRes.body.sessionId, "507f1f77bcf86cd799439011");
  assert.equal(okRes.body.list[0].answer, "answer_a");
  assert.deepEqual(state.sessionFilter, {
    _id: "507f1f77bcf86cd799439011",
    userId: "u1",
  });

  state.sessionOne = null;
  const missingRes = makeRes();
  await controller.getHistorySession(
    { user: { id: "u1" }, params: { sessionId: "507f1f77bcf86cd799439011" } },
    missingRes
  );
  assert.equal(missingRes.statusCode, 404);
});

function makeSelfUser({ password = "haslo123", rola = "user" } = {}) {
  return {
    _id: "u1",
    login: "self",
    rola,
    password: bcrypt.hashSync(password, 4),
    deleteOne: async () => {
      state.deleted = true;
    },
  };
}

function makeSettingsUser(settings = {}) {
  return {
    _id: "u1",
    login: "admin",
    rola: "admin",
    avatar: 0,
    avatarColors: "#416AFF",
    option: "light",
    mascotOutfit: "cognac",
    mascotSettings: {
      visible: true,
      mobile: true,
      name: "Mecenas",
      seasonal: true,
      sound: false,
      accessories: { bowTie: false },
      verbosity: "normal",
      reactions: {
        peeks: true,
        hints: true,
        routeActions: true,
        idleSleep: true,
        greeting: true,
      },
      sleepAfter: 2,
      appearance: { position: "right", size: "md", quality: "full" },
    },
    hiddenCategory: [],
    settings: { autoNext: true, showDescriptions: true, examLength: 150, ...settings },
    save: async () => {
      state.saved = {
        ...state.target.settings,
        mascotOutfit: state.target.mascotOutfit,
        mascotSettings: state.target.mascotSettings,
      };
    },
    toObject() {
      return {
        login: this.login,
        rola: this.rola,
        avatar: this.avatar,
        avatarColors: this.avatarColors,
        option: this.option,
        mascotOutfit: this.mascotOutfit,
        mascotSettings: this.mascotSettings,
        hiddenCategory: this.hiddenCategory,
        settings: this.settings,
      };
    },
  };
}

test("updateProfile: odrzuca liczbę pytań egzaminu poza zakresem", async () => {
  reset();
  state.target = makeSettingsUser();
  const res = makeRes();
  await controller.updateProfile(
    { user: { id: "u1" }, body: { settings: { examLength: 5 } } },
    res
  );
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /Liczba pytań w egzaminie/);
  assert.equal(state.updateOneCalls.length, 0);
});

test("updateProfile: zapisuje poprawną liczbę pytań egzaminu", async () => {
  reset();
  state.target = makeSettingsUser();
  const res = makeRes();
  await controller.updateProfile(
    { user: { id: "u1" }, body: { settings: { examLength: 200 } } },
    res
  );
  assert.equal(res.statusCode, 200);
  assert.equal(state.target.settings.examLength, 200);
  assert.equal(state.updateOneCalls.length, 1);
  const [, update] = state.updateOneCalls[0];
  assert.equal(update.$set.settings.examLength, 200);
  assert.deepEqual(Object.keys(update.$set), ["settings"]);
});

test("updateProfile: waliduje cel dzienny", async () => {
  reset();
  state.target = makeSettingsUser();
  let res = makeRes();
  await controller.updateProfile(
    { user: { id: "u1" }, body: { settings: { dailyGoal: 3 } } },
    res
  );
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /Cel dzienny/);

  reset();
  state.target = makeSettingsUser();
  res = makeRes();
  await controller.updateProfile(
    { user: { id: "u1" }, body: { settings: { dailyGoal: 25 } } },
    res
  );
  assert.equal(res.statusCode, 200);
  assert.equal(state.target.settings.dailyGoal, 25);
  assert.equal(state.updateOneCalls.at(-1)[1].$set.settings.dailyGoal, 25);
});

test("updateProfile: odrzuca nieznany strój krasnoludka", async () => {
  reset();
  state.target = makeSettingsUser();
  const res = makeRes();
  await controller.updateProfile(
    { user: { id: "u1" }, body: { mascotOutfit: "neon" } },
    res
  );
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /strój krasnoludka/i);
  assert.equal(state.updateOneCalls.length, 0);
});

test("updateProfile: zapisuje strój krasnoludka na koncie", async () => {
  reset();
  state.target = makeSettingsUser();
  const res = makeRes();
  await controller.updateProfile(
    { user: { id: "u1" }, body: { mascotOutfit: "indigo" } },
    res
  );
  assert.equal(res.statusCode, 200);
  assert.equal(state.target.mascotOutfit, "indigo");
  assert.equal(state.updateOneCalls.at(-1)[1].$set.mascotOutfit, "indigo");
  assert.equal(res.body.mascotOutfit, "indigo");
});

test("updateProfile: zmiana hasła zapisuje hash i atomowo podbija tokenVersion", async () => {
  reset();
  state.target = makeSettingsUser();
  state.target.password = bcrypt.hashSync("starehaslo", 4);
  state.target.tokenVersion = 2;
  const res = makeRes();

  await controller.updateProfile(
    {
      user: { id: "u1" },
      body: {
        changePassword: true,
        oldPassword: "starehaslo",
        newPassword: "nowehaslo123",
      },
    },
    res
  );

  assert.equal(res.statusCode, 200);
  const [filter, update] = state.updateOneCalls.at(-1);
  assert.deepEqual(filter, { _id: "u1" });
  assert.ok(update.$set.password);
  assert.notEqual(update.$set.password, "nowehaslo123");
  assert.deepEqual(update.$inc, { tokenVersion: 1 });
  assert.deepEqual(Object.keys(update.$set), ["password"]);
  assert.deepEqual(state.invalidateCalls, ["u1"]);
  assert.equal(res.body.password, undefined);
});

test("createUser: odrzuca niepoprawne dane", async () => {
  reset();
  const res = makeRes();
  await controller.createUser({ body: { login: "x", password: "krotkie" } }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /Login musi/);
});

test("createUser: odrzuca zajęty login", async () => {
  reset();
  state.existing = { _id: "u1", login: "admin" };
  const res = makeRes();
  await controller.createUser(
    { body: { login: "admin", password: "haslo123", rola: "user" } },
    res
  );
  assert.equal(res.statusCode, 409);
});

test("createUser: tworzy konto i nie zwraca hasła", async () => {
  reset();
  const res = makeRes();
  await controller.createUser(
    { body: { login: "nowy.user", password: "haslo123", rola: "user" } },
    res
  );

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.login, "nowy.user");
  assert.equal(res.body.rola, "user");
  assert.equal(res.body.password, undefined);
  assert.equal(state.created.login, "nowy.user");
});

test("deleteUser: blokuje usunięcie własnego konta", async () => {
  reset();
  state.target = { _id: "u1", rola: "user", login: "ja", deleteOne: async () => {} };
  const res = makeRes();
  await controller.deleteUser({ params: { id: "507f1f77bcf86cd799439011" }, user: { id: "u1" } }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /własnego konta/);
});

test("deleteUser: blokuje usunięcie ostatniego administratora", async () => {
  reset();
  state.target = { _id: "u2", rola: "admin", login: "admin2", deleteOne: async () => {} };
  state.admins = 1;
  const res = makeRes();
  await controller.deleteUser({ params: { id: "507f1f77bcf86cd799439011" }, user: { id: "u1" } }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /ostatniego administratora/);
});

test("deleteUser: usuwa konto innego użytkownika", async () => {
  reset();
  state.target = {
    _id: "u2",
    rola: "user",
    login: "ktos",
    deleteOne: async () => {
      state.deleted = true;
    },
  };
  const res = makeRes();
  await controller.deleteUser({ params: { id: "507f1f77bcf86cd799439011" }, user: { id: "u1" } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
  assert.equal(state.deleted, true);
  // Usunięty użytkownik nie może działać z tokenem z cache wersji sesji.
  assert.deepEqual(state.invalidateCalls, ["u2"]);
});

test("deleteSelf: wymaga hasła i odrzuca złe hasło", async () => {
  reset();
  state.target = makeSelfUser();

  let res = makeRes();
  await controller.deleteSelf({ user: { id: "u1" }, body: {} }, res);
  assert.equal(res.statusCode, 400);

  res = makeRes();
  await controller.deleteSelf({ user: { id: "u1" }, body: { password: "zle-haslo" } }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /Nieprawidłowe hasło/);
  assert.equal(state.deleted, false);
});

test("deleteSelf: blokuje usunięcie ostatniego administratora", async () => {
  reset();
  state.target = makeSelfUser({ password: "haslo123", rola: "admin" });
  state.admins = 1;
  const res = makeRes();

  await controller.deleteSelf(
    { user: { id: "u1" }, body: { password: "haslo123" } },
    res
  );

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /ostatniego administratora/);
  assert.equal(state.deleted, false);
});

test("deleteSelf: usuwa konto przy poprawnym haśle", async () => {
  reset();
  state.target = makeSelfUser({ password: "haslo123", rola: "admin" });
  state.admins = 2;
  const res = makeRes();

  await controller.deleteSelf(
    { user: { id: "u1" }, body: { password: "haslo123" } },
    res
  );

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
  assert.equal(state.deleted, true);
});

test("updateHQuestion: nowe pytanie trafia do answer_events", async () => {
  reset();
  const res = makeRes();

  await controller.updateHQuestion(
    { user: { id: "u1" }, body: { id: 5, correct: true, category: "X" } },
    res
  );

  assert.equal(res.statusCode, 200);
  assert.equal(state.answerEventCreateCalls.length, 1);
  assert.deepEqual(state.answerEventCreateCalls[0], {
    userId: "u1",
    questionId: 5,
    correct: true,
    category: "X",
  });
  assert.equal(state.updateOneCalls.length, 0);
});

test("updateHQuestion: false → true aktualizuje istniejący answer_event", async () => {
  reset();
  state.answerEvent = { _id: "event1", correct: false, category: "X" };
  const res = makeRes();

  await controller.updateHQuestion(
    { user: { id: "u1" }, body: { id: 5, correct: true, category: "Y" } },
    res
  );

  assert.equal(res.statusCode, 200);
  assert.equal(state.answerEventCreateCalls.length, 0);
  assert.equal(state.updateOneCalls.length, 0);
});

test("updateHQuestion: pytanie z legacy hquestion jest aktualizowane w miejscu", async () => {
  reset();
  state.legacyQuestionExists = true;
  state.updateOneResults = [{ matchedCount: 1, modifiedCount: 1 }];
  const res = makeRes();

  await controller.updateHQuestion(
    { user: { id: "u1" }, body: { id: 5, correct: true, category: "Y" } },
    res
  );

  assert.equal(res.statusCode, 200);
  assert.equal(state.answerEventCreateCalls.length, 0);
  assert.equal(state.updateOneCalls.length, 1);
  const [, update] = state.updateOneCalls[0];
  assert.equal(update.$set["hquestion.$.correct"], true);
  assert.equal(update.$set["hquestion.$.category"], "Y");
});

test("updateHQuestion: 404, gdy użytkownik nie istnieje", async () => {
  reset();
  state.updateOneResults = [{ matchedCount: 0 }, { matchedCount: 0 }];
  state.userExists = false;
  const res = makeRes();

  await controller.updateHQuestion(
    { user: { id: "u1" }, body: { id: 5, correct: false, category: "X" } },
    res
  );

  assert.equal(res.statusCode, 404);
  // Brak konta nie może utworzyć osieroconego answer_event.
  assert.equal(state.answerEventCreateCalls.length, 0);
});

test("clearCategoryHQuestion: atomowo usuwa legacy i eventy, zwraca sumę", async () => {
  reset();
  state.updateOneResults = [{ matchedCount: 1, modifiedCount: 2 }];
  state.answerEventDeletedCount = 3;
  const res = makeRes();

  await controller.clearCategoryHQuestion(
    { user: { id: "u1" }, body: { category: "X" } },
    res
  );

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.removed, 5);
  const [filter, update] = state.updateOneCalls[0];
  assert.deepEqual(filter, { _id: "u1" });
  assert.deepEqual(update, { $pull: { hquestion: { category: "X" } } });
});

test("updateHQuestion: odrzuca nieprawidłowe ID", async () => {
  reset();
  const res = makeRes();

  await controller.updateHQuestion(
    { user: { id: "u1" }, body: { id: "abc", correct: true, category: "X" } },
    res
  );

  assert.equal(res.statusCode, 400);
  assert.equal(state.updateOneCalls.length, 0);
});

test("updateHQuestion: odrzuca correct spoza boolean i category spoza string", async () => {
  reset();

  for (const body of [
    { id: 5, correct: "true", category: "X" },
    { id: 5, correct: 1, category: "X" },
    { id: 5, correct: true, category: { $ne: null } },
    { id: 5, correct: true, category: ["X"] },
  ]) {
    const res = makeRes();
    await controller.updateHQuestion({ user: { id: "u1" }, body }, res);
    assert.equal(res.statusCode, 400, JSON.stringify(body));
    assert.equal(state.updateOneCalls.length, 0);
  }
});

test("clearCategoryHQuestion: odrzuca kategorię, która nie jest tekstem", async () => {
  reset();

  for (const category of [{ $ne: null }, ["X"], 5, null, ""]) {
    const res = makeRes();
    await controller.clearCategoryHQuestion(
      { user: { id: "u1" }, body: { category } },
      res
    );
    assert.equal(res.statusCode, 400, JSON.stringify(category));
    assert.equal(state.updateOneCalls.length, 0);
  }
});

test("getUsersStats: liczy skuteczność i sumy", async () => {
  reset();
  state.aggregate = [
    { login: "admin", rola: "admin", answersCount: 10, correctAnswers: 8, historyCount: 3 },
    { login: "user", rola: "user", answersCount: 20, correctAnswers: 10, historyCount: 1 },
  ];
  const res = makeRes();
  await controller.getUsersStats({}, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.totals, {
    users: 2,
    admins: 1,
    answers: 30,
    correct: 18,
    quizzes: 4,
    questions: 100,
    accuracy: 60,
  });
  assert.deepEqual(res.body.activity, []);
  assert.deepEqual(res.body.topCategories, []);
});

test("getUsersStats: cache'uje wynik i unieważnia po zmianie", async () => {
  reset();

  const first = makeRes();
  await controller.getUsersStats({}, first);
  const callsAfterFirst = state.aggregations.length;
  assert.ok(callsAfterFirst > 0);

  const cached = makeRes();
  await controller.getUsersStats({}, cached);
  assert.equal(state.aggregations.length, callsAfterFirst);
  assert.deepEqual(cached.body, first.body);

  controller.invalidateUsersStats();
  const fresh = makeRes();
  await controller.getUsersStats({}, fresh);
  assert.ok(state.aggregations.length > callsAfterFirst);
});

test("getUsersStats: filtruje aktywność do ostatnich 30 dni w MongoDB", async () => {
  reset();
  const res = makeRes();
  await controller.getUsersStats({}, res);

  const pipeline = state.aggregations.find((stages) =>
    stages.some((stage) => stage && stage.$match && stage.$match.day)
  );
  assert.ok(pipeline, "brak pipeline z filtrem daty");

  const matchStage = pipeline.find(
    (stage) => stage && stage.$match && stage.$match.day
  );
  const cutoff = matchStage.$match.day.$gte;
  assert.match(cutoff, /^\d{4}-\d{2}-\d{2}$/);

  const days = (Date.now() - new Date(cutoff).getTime()) / (24 * 60 * 60 * 1000);
  assert.ok(days >= 28 && days <= 30, `nieoczekiwany zakres dat: ${days}`);
});

test("getUsersStats: uruchamia wszystkie odczyty równolegle", async () => {
  reset();
  const originalUserAggregate = fakeUserModel.aggregate;
  const originalAnswerAggregate = fakeAnswerEventModel.aggregate;
  const originalSessionAggregate = fakeQuizSessionModel.aggregate;
  const started = [];
  let releaseUsers;
  const usersGate = new Promise((resolve) => {
    releaseUsers = resolve;
  });

  fakeUserModel.aggregate = async (pipeline = []) => {
    state.aggregations.push(pipeline);
    if (pipeline.some((stage) => stage && stage.$unwind)) return [];
    started.push("users");
    // Główna lista użytkowników czeka na agregację odpowiedzi. Przy
    // sekwencyjnym kodzie odpowiedzi nie wystartują przed jej zakończeniem.
    let timeoutId;
    try {
      await Promise.race([
        usersGate,
        new Promise((_, reject) => {
          timeoutId = setTimeout(
            () => reject(new Error("odczyty nie startują równolegle")),
            500
          );
        }),
      ]);
    } finally {
      clearTimeout(timeoutId);
    }
    return state.aggregate;
  };
  fakeAnswerEventModel.aggregate = async () => {
    started.push("answers");
    releaseUsers();
    return [];
  };
  fakeQuizSessionModel.aggregate = async () => {
    started.push("sessions");
    return [];
  };

  try {
    const res = makeRes();
    await controller.getUsersStats({}, res);
    assert.equal(res.statusCode, 200);
    assert.ok(started.includes("users"));
    assert.ok(started.includes("answers"));
    assert.ok(started.includes("sessions"));
  } finally {
    fakeUserModel.aggregate = originalUserAggregate;
    fakeAnswerEventModel.aggregate = originalAnswerAggregate;
    fakeQuizSessionModel.aggregate = originalSessionAggregate;
  }
});

test("updateProfile: akceptuje prestiżowe stroje krasnoludka (crimson, supreme)", async () => {
  reset();
  state.target = {
    _id: "u1",
    login: "jan",
    mascotOutfit: "cognac",
    toObject() {
      return { _id: this._id, login: this.login, mascotOutfit: this.mascotOutfit };
    },
  };

  for (const outfit of ["crimson", "supreme"]) {
    const res = makeRes();
    await controller.updateProfile({ user: { id: "u1" }, body: { mascotOutfit: outfit } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(state.target.mascotOutfit, outfit);
    assert.equal(state.updateOneCalls.at(-1)[1].$set.mascotOutfit, outfit);
  }
  assert.equal(state.updateOneCalls.length, 2);
});

test("updateProfile: scala częściowe mascotSettings z domyślnymi", async () => {
  reset();
  state.target = makeSettingsUser();
  const res = makeRes();
  await controller.updateProfile(
    {
      user: { id: "u1" },
      body: {
        mascotSettings: {
          verbosity: "silent",
          reactions: { peeks: false },
          appearance: { position: "left" },
        },
      },
    },
    res
  );
  assert.equal(res.statusCode, 200);
  assert.equal(state.target.mascotSettings.verbosity, "silent");
  assert.equal(state.target.mascotSettings.reactions.peeks, false);
  assert.equal(state.target.mascotSettings.reactions.hints, true);
  assert.equal(state.target.mascotSettings.appearance.position, "left");
  assert.equal(state.target.mascotSettings.appearance.size, "md");
  assert.equal(
    state.updateOneCalls.at(-1)[1].$set.mascotSettings.verbosity,
    "silent"
  );
});

test("updateProfile: odrzuca nieprawidłowe mascotSettings", async () => {
  const invalidBodies = [
    { mascotSettings: { verbosity: "krzykliwy" } },
    { mascotSettings: { appearance: { position: "top" } } },
    { mascotSettings: { appearance: { quality: "ultra" } } },
    { mascotSettings: { sleepAfter: 3 } },
    { mascotSettings: { reactions: { peeks: "tak" } } },
    { mascotSettings: { mobile: "tak" } },
    { mascotSettings: { name: "" } },
    { mascotSettings: { name: "x".repeat(25) } },
    { mascotSettings: { accessories: { bowTie: "tak" } } },
    { mascotSettings: { sound: "tak" } },
  ];

  for (const body of invalidBodies) {
    reset();
    state.target = makeSettingsUser();
    const res = makeRes();
    await controller.updateProfile({ user: { id: "u1" }, body }, res);
    assert.equal(res.statusCode, 400, JSON.stringify(body));
    assert.equal(state.updateOneCalls.length, 0);
  }
});

test("updateProfile: zapisuje imię, akcesoria i dźwięk krasnoludka", async () => {
  reset();
  state.target = makeSettingsUser();
  const res = makeRes();
  await controller.updateProfile(
    {
      user: { id: "u1" },
      body: {
        mascotSettings: {
          name: "  Baltazar  ",
          accessories: { bowTie: true },
          sound: true,
          seasonal: false,
        },
      },
    },
    res
  );
  assert.equal(res.statusCode, 200);
  assert.equal(state.target.mascotSettings.name, "Baltazar");
  assert.equal(state.target.mascotSettings.accessories.bowTie, true);
  assert.equal(state.target.mascotSettings.sound, true);
  assert.equal(state.target.mascotSettings.seasonal, false);
});
