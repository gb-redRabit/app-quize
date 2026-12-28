const test = require("node:test");
const assert = require("node:assert/strict");

// Stuby zależności kontrolera (bez bazy i bez ExcelJS).
const questionPath = require.resolve("../src/models/Question");
const statsModelPath = require.resolve("../src/models/Stats");
const questionChangePath = require.resolve("../src/models/QuestionChange");
const versionPath = require.resolve("../src/utils/questionsVersion");
const eventsPath = require.resolve("../src/utils/events");
const categoryGroupsPath = require.resolve("../src/services/categoryGroups");

const state = {
  existing: null,
  updated: null,
  deletedQuestion: null,
  updateCalls: 0,
  statsUpdates: 0,
  lastStatsUpdate: null,
  versionBumps: 0,
  findCalls: 0,
  statsFindError: false,
  emitted: null,
  changeLog: [],
  updateManyCalls: [],
  updateManyResult: { modifiedCount: 0 },
  bulkWriteCalls: [],
  categoryRenames: [],
  countCalls: 0,
};

const QuestionStub = {
  findOne: async () => state.existing,
  findOneAndUpdate: async () => {
    state.updateCalls += 1;
    return state.updated;
  },
  findOneAndDelete: async () => state.deletedQuestion,
  updateMany: async (filter, update) => {
    state.updateManyCalls.push({ filter, update });
    return state.updateManyResult;
  },
  bulkWrite: async (operations) => {
    state.bulkWriteCalls.push(operations);
    return { modifiedCount: operations.length };
  },
  find: () => {
    state.findCalls += 1;
    const rows = [{ ID: 1, question: "Q?" }];
    // Paginacja używa `find(...).lean()`, a ścieżka idsOnly `find().sort().lean()`.
    return {
      sort: () => ({ lean: async () => rows }),
      lean: async () => rows,
    };
  },
  countDocuments: async () => {
    state.countCalls += 1;
    return 1;
  },
  aggregate: async () => [],
};
// Stub modelu pytań (kontroler używa bezpośrednio Question).
require.cache[questionPath] = {
  id: questionPath,
  filename: questionPath,
  loaded: true,
  exports: QuestionStub,
};
require.cache[statsModelPath] = {
  id: statsModelPath,
  filename: statsModelPath,
  loaded: true,
  exports: {
    findOne: async () => {
      if (state.statsFindError) throw new Error("db down");
      return null;
    },
    findOneAndUpdate: async (filter, update, options) => {
      state.statsUpdates += 1;
      state.lastStatsUpdate = { filter, update, options };
      return {};
    },
  },
};
require.cache[questionChangePath] = {
  id: questionChangePath,
  filename: questionChangePath,
  loaded: true,
  exports: {
    create: async (entry) => {
      state.changeLog.push(entry);
      return entry;
    },
  },
};
require.cache[versionPath] = {
  id: versionPath,
  filename: versionPath,
  loaded: true,
  exports: {
    bumpQuestionsVersion: async () => {
      state.versionBumps += 1;
      return { version: 1 };
    },
    getQuestionsVersion: async () => ({ version: 1 }),
  },
};
require.cache[eventsPath] = {
  id: eventsPath,
  filename: eventsPath,
  loaded: true,
  exports: { emit: (name, payload) => (state.emitted = { name, payload }) },
};
require.cache[categoryGroupsPath] = {
  id: categoryGroupsPath,
  filename: categoryGroupsPath,
  loaded: true,
  exports: {
    pruneMissingCategories: async () => {},
    renameCategory: async (oldCategory, newCategory) => {
      state.categoryRenames.push({ oldCategory, newCategory });
    },
    clearCategoryAssignments: async () => {},
  },
};

const controller = require("../src/controllers/questionsController");

function makeRes() {
  return {
    statusCode: 200,
    body: null,
    headers: {},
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
  };
}

function validBody(overrides = {}) {
  return {
    question: "Pytanie testowe?",
    answer_a: { answer: "A", isCorret: true },
    answer_b: { answer: "B", isCorret: false },
    answer_c: { answer: "C", isCorret: false },
    category: "Test",
    ...overrides,
  };
}

function reset() {
  state.existing = null;
  state.updated = null;
  state.deletedQuestion = null;
  state.updateCalls = 0;
  state.statsUpdates = 0;
  state.lastStatsUpdate = null;
  state.versionBumps = 0;
  state.findCalls = 0;
  state.statsFindError = false;
  state.emitted = null;
  state.changeLog = [];
  state.updateManyCalls = [];
  state.updateManyResult = { modifiedCount: 0 };
  state.bulkWriteCalls = [];
  state.categoryRenames = [];
  state.countCalls = 0;
  controller.invalidateCategoryCache();
}

test("updateQuestion: odrzuca konflikt wersji (409)", async () => {
  reset();
  const existing = {
    ID: 1,
    question: "Nowsza wersja?",
    updatedAt: new Date("2026-11-26T12:00:00.000Z"),
  };
  state.existing = existing;
  state.updated = existing;
  const res = makeRes();

  await controller.updateQuestion(
    {
      params: { id: "1" },
      body: validBody({ expectedUpdatedAt: "2026-11-26T11:00:00.000Z" }),
    },
    res
  );

  assert.equal(res.statusCode, 409);
  assert.equal(res.body.conflict, true);
  assert.equal(res.body.question, existing);
  assert.equal(state.updateCalls, 0);
});

test("updateQuestion: zgodna wersja zapisuje zmiany", async () => {
  reset();
  const updatedAt = "2026-11-26T12:00:00.000Z";
  state.existing = { ID: 1, question: "Stara?", updatedAt: new Date(updatedAt) };
  state.updated = { ID: 1, question: "Nowa?", updatedAt: new Date(updatedAt) };
  const res = makeRes();

  await controller.updateQuestion(
    { params: { id: "1" }, body: validBody({ expectedUpdatedAt: updatedAt }) },
    res
  );

  assert.equal(res.statusCode, 200);
  assert.equal(state.updateCalls, 1);
  assert.equal(res.body.question, "Nowa?");
  assert.equal(state.emitted?.name, "questions-changed");
  assert.deepEqual(state.changeLog, [{ version: 1, action: "upsert", ID: 1 }]);
});

test("updateQuestion: brak expectedUpdatedAt nie blokuje zapisu", async () => {
  reset();
  state.existing = { ID: 1, question: "Stara?", updatedAt: new Date() };
  state.updated = { ID: 1, question: "Nowa?", updatedAt: new Date() };
  const res = makeRes();

  await controller.updateQuestion({ params: { id: "1" }, body: validBody() }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(state.updateCalls, 1);
});

test("applyStatsDelta: inkrementalny pipeline update z flagą updatePipeline", async () => {
  reset();

  await controller.applyStatsDelta(1, { E2E: 1 });

  assert.equal(state.statsUpdates, 1);
  assert.equal(Array.isArray(state.lastStatsUpdate.update), true);
  assert.equal(state.lastStatsUpdate.options.updatePipeline, true);
  assert.equal(state.lastStatsUpdate.options.upsert, true);
  assert.deepEqual(state.lastStatsUpdate.filter, {});
});

test("deleteQuestion: brak pytania nie rusza statystyk ani wersji", async () => {
  reset();
  state.deletedQuestion = null;
  const res = makeRes();

  await controller.deleteQuestion({ params: { id: "999" } }, res);

  assert.equal(res.statusCode, 404);
  assert.equal(state.statsUpdates, 0);
  assert.equal(state.versionBumps, 0);
  assert.deepEqual(state.changeLog, []);
  assert.equal(state.emitted, null);
});

test("deleteQuestion: usuwa pytanie, przelicza statystyki i emituje zmianę", async () => {
  reset();
  state.deletedQuestion = { ID: 7 };
  const res = makeRes();

  await controller.deleteQuestion({ params: { id: "7" } }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(state.statsUpdates, 1);
  assert.equal(state.versionBumps, 1);
  assert.deepEqual(state.changeLog, [{ version: 1, action: "delete", ID: 7 }]);
  assert.equal(state.emitted?.name, "questions-changed");
});

test("batchUpdateQuestions: waliduje ID, pola i brak zmian", async () => {
  reset();

  for (const body of [
    {},
    { ids: [], category: "Test" },
    { ids: ["abc"], category: "Test" },
    { ids: [1, 2], category: { $ne: null } },
    { ids: [1], descriptionPart1: 5 },
    { ids: [1] },
    { ids: [1], category: "  ", descriptionPart1: "", descriptionPart2: "" },
  ]) {
    const res = makeRes();
    await controller.batchUpdateQuestions({ body }, res);
    assert.equal(res.statusCode, 400, JSON.stringify(body));
  }
  assert.equal(state.bulkWriteCalls.length, 0);
});

test("batchUpdateQuestions: aktualizuje kategorię i opis w partiach oraz statystyki", async () => {
  reset();
  const originalFind = QuestionStub.find;
  let findFilter = null;
  QuestionStub.find = (filter) => {
    findFilter = filter;
    return {
      lean: async () => [
        { ID: 1, category: "A", description: "stary art. 1" },
        { ID: 2, category: "B", description: "bez podstawy" },
        { ID: 3, category: "Nowa", description: "stary art. 1" },
      ],
    };
  };

  try {
    const res = makeRes();
    await controller.batchUpdateQuestions(
      {
        body: {
          ids: [1, "2", 2, 3, 999],
          category: " Nowa ",
          descriptionPart2: "art. 9",
        },
      },
      res
    );

    assert.deepEqual(findFilter, { ID: { $in: [1, 2, 3, 999] } });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.updatedCount, 3);
    assert.equal(state.bulkWriteCalls.length, 1);
    const sets = state.bulkWriteCalls[0].map((op) => op.updateOne.update.$set);
    assert.equal(sets.length, 3);
    assert.deepEqual(
      sets.map(({ updatedAt, ...rest }) => {
        assert.ok(updatedAt instanceof Date);
        return rest;
      }),
      [
        { category: "Nowa", description: "stary art. 9" },
        { category: "Nowa", description: "bez podstawy art. 9" },
        { description: "stary art. 9" },
      ]
    );
    assert.equal(state.statsUpdates, 1);
    assert.deepEqual(state.categoryRenames, [
      { oldCategory: "A", newCategory: "Nowa" },
      { oldCategory: "B", newCategory: "Nowa" },
    ]);
    assert.equal(state.versionBumps, 1);
    assert.deepEqual(state.changeLog, [{ version: 1, action: "batch-edit", ID: null }]);
    assert.deepEqual(state.emitted, {
      name: "questions-changed",
      payload: {
        type: "bulk",
        action: "batch-edit",
        version: 1,
        count: 3,
      },
    });
  } finally {
    QuestionStub.find = originalFind;
  }
});

test("batchUpdateQuestions: zmiana tylko opisu nie rusza statystyk", async () => {
  reset();
  const originalFind = QuestionStub.find;
  QuestionStub.find = () => ({
    lean: async () => [{ ID: 1, category: "A", description: "stary" }],
  });

  try {
    const res = makeRes();
    await controller.batchUpdateQuestions(
      { body: { ids: [1], descriptionPart1: "nowy" } },
      res
    );

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.updatedCount, 1);
    assert.equal(state.bulkWriteCalls.length, 1);
    assert.equal(state.statsUpdates, 0);
    assert.equal(state.versionBumps, 1);
  } finally {
    QuestionStub.find = originalFind;
  }
});

test("batchUpdateQuestions: brak różnic nie podbija wersji ani nie emituje", async () => {
  reset();
  const originalFind = QuestionStub.find;
  QuestionStub.find = () => ({
    lean: async () => [{ ID: 1, category: "Nowa", description: "stary art. 9" }],
  });

  try {
    const res = makeRes();
    await controller.batchUpdateQuestions(
      {
        body: {
          ids: [1],
          category: "Nowa",
          descriptionPart2: "art. 9",
        },
      },
      res
    );

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.updatedCount, 0);
    assert.equal(state.bulkWriteCalls.length, 0);
    assert.equal(state.statsUpdates, 0);
    assert.equal(state.versionBumps, 0);
    assert.deepEqual(state.changeLog, []);
    assert.equal(state.emitted, null);
  } finally {
    QuestionStub.find = originalFind;
  }
});

test("setQuestionsFlagged: waliduje flagged i category", async () => {
  reset();

  for (const body of [
    {},
    { flagged: "true", category: "Test" },
    { flagged: true, category: { $ne: null } },
  ]) {
    const res = makeRes();
    await controller.setQuestionsFlagged({ body }, res);
    assert.equal(res.statusCode, 400, JSON.stringify(body));
  }
  assert.equal(state.updateManyCalls.length, 0);
});

test("setQuestionsFlagged: masowo ustawia flagę w kategorii i emituje bulk", async () => {
  reset();
  state.updateManyResult = { modifiedCount: 3000 };
  const res = makeRes();

  await controller.setQuestionsFlagged(
    { body: { flagged: true, category: " Egzamin " } },
    res
  );

  assert.equal(res.statusCode, 200);
  assert.deepEqual(state.updateManyCalls, [
    {
      filter: { category: "Egzamin", flagged: { $ne: true } },
      update: { $set: { flagged: true } },
    },
  ]);
  assert.equal(res.body.success, true);
  assert.equal(res.body.modifiedCount, 3000);
  assert.equal(state.versionBumps, 1);
  assert.deepEqual(state.changeLog, [{ version: 1, action: "flag", ID: null }]);
  assert.deepEqual(state.emitted, {
    name: "questions-changed",
    payload: {
      type: "bulk",
      action: "flag",
      version: 1,
      flagged: true,
      category: "Egzamin",
    },
  });
});

test("setQuestionsFlagged: all lub brak kategorii działa na całą bazę", async () => {
  reset();
  state.updateManyResult = { modifiedCount: 2 };

  const allRes = makeRes();
  await controller.setQuestionsFlagged(
    { body: { flagged: false, category: "all" } },
    allRes
  );
  const noCategoryRes = makeRes();
  await controller.setQuestionsFlagged({ body: { flagged: false } }, noCategoryRes);

  assert.deepEqual(
    state.updateManyCalls.map((call) => call.filter),
    [
      { flagged: { $ne: false } },
      { flagged: { $ne: false } },
    ]
  );
  assert.equal(state.emitted.payload.category, null);
});

test("setQuestionsFlagged: brak zmian nie podbija wersji ani nie emituje", async () => {
  reset();
  state.updateManyResult = { modifiedCount: 0 };
  const res = makeRes();

  await controller.setQuestionsFlagged(
    { body: { flagged: true, category: "Test" } },
    res
  );

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.modifiedCount, 0);
  assert.equal(state.versionBumps, 0);
  assert.deepEqual(state.changeLog, []);
  assert.equal(state.emitted, null);
});

test("updateQuestion: 404 dla nieistniejącego ID", async () => {
  reset();
  state.existing = null;
  const res = makeRes();

  await controller.updateQuestion({ params: { id: "999" }, body: validBody() }, res);

  assert.equal(res.statusCode, 404);
  assert.equal(state.updateCalls, 0);
});

function makeSendRes() {
  return {
    statusCode: 200,
    headers: {},
    contentType: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    setHeader(key, value) {
      this.headers[key] = value;
      return this;
    },
    type(value) {
      this.contentType = value;
      return this;
    },
    send(body) {
      this.body = body;
      return this;
    },
    end() {
      return this;
    },
    json(payload) {
      this.body = JSON.stringify(payload);
      return this;
    },
  };
}

test("getQuestionIdsByCategories: dedupikuje kategorie i zwraca ID", async () => {
  reset();
  let filterSeen = null;
  const originalFind = QuestionStub.find;
  QuestionStub.find = (filter) => {
    filterSeen = filter;
    state.findCalls += 1;
    return {
      sort: () => ({ lean: async () => [{ ID: 1 }, { ID: 2 }] }),
    };
  };

  try {
    const res = makeRes();
    await controller.getQuestionIdsByCategories(
      { query: { categories: " A, B, A " } },
      res
    );

    assert.deepEqual(filterSeen, { category: { $in: ["A", "B"] } });
    assert.deepEqual(res.body, { ids: [1, 2] });

    const cachedRes = makeRes();
    await controller.getQuestionIdsByCategories(
      { query: { categories: "B,A" } },
      cachedRes
    );
    assert.deepEqual(cachedRes.body, { ids: [1, 2] });
    assert.equal(state.findCalls, 1, "ten sam zestaw kategorii korzysta z cache");

    const allRes = makeRes();
    await controller.getQuestionIdsByCategories(
      { query: { categories: "all" } },
      allRes
    );
    assert.deepEqual(filterSeen, {});
    assert.equal(state.findCalls, 2);

    const emptyRes = makeRes();
    await controller.getQuestionIdsByCategories({ query: {} }, emptyRes);
    assert.equal(emptyRes.statusCode, 400);
  } finally {
    QuestionStub.find = originalFind;
  }
});

test("getQuestionsByCategory: wymaga paginowania i cache'uje stronę", async () => {
  reset();

  const missingLimit = makeRes();
  await controller.getQuestionsByCategory(
    { params: { category: "Test" }, query: {} },
    missingLimit
  );
  assert.equal(missingLimit.statusCode, 400);
  assert.match(missingLimit.body.message, /paginowanie/);

  const res = makeRes();
  await controller.getQuestionsByCategory(
    { params: { category: "Test" }, query: { page: "1", limit: "10" } },
    res
  );

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, [{ ID: 1, question: "Q?" }]);
  assert.equal(res.headers["X-Total-Count"], "1");
  const callsAfterFirstPage = state.findCalls;

  const cachedRes = makeRes();
  await controller.getQuestionsByCategory(
    { params: { category: "Test" }, query: { page: "1", limit: "10" } },
    cachedRes
  );
  assert.deepEqual(cachedRes.body, res.body);
  assert.equal(cachedRes.headers["X-Total-Count"], "1");
  assert.equal(state.findCalls, callsAfterFirstPage, "ta sama strona korzysta z cache");
});

test("getQuestionsByCategory: idsOnly nadal zwraca całą pulę ID", async () => {
  reset();

  const res = makeRes();
  await controller.getQuestionsByCategory(
    { params: { category: "Test" }, query: { idsOnly: "1" } },
    res
  );

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { ids: [1] });
});

test("getQuestionsByCategory: nie dekoduje ponownie parametru z procentem", async () => {
  reset();
  let filterSeen = null;
  const originalFind = QuestionStub.find;
  QuestionStub.find = (filter) => {
    filterSeen = filter;
    state.findCalls += 1;
    return {
      lean: async () => [],
      sort: () => ({ lean: async () => [] }),
    };
  };

  try {
    const percentRes = makeRes();
    await controller.getQuestionsByCategory(
      { params: { category: "100%" }, query: { idsOnly: "1" } },
      percentRes
    );
    assert.equal(percentRes.statusCode, 200);
    assert.deepEqual(filterSeen, { category: "100%" });

    const encodedRes = makeRes();
    await controller.getQuestionsByCategory(
      { params: { category: "A%25B" }, query: { idsOnly: "1" } },
      encodedRes
    );
    assert.equal(encodedRes.statusCode, 200);
    assert.deepEqual(filterSeen, { category: "A%25B" });
  } finally {
    QuestionStub.find = originalFind;
  }
});

test("searchQuestions: szuka w pamięci, aktualizuje indeks punktowo i przeładowuje po bulk", async () => {
  reset();
  const docs = [
    { ID: 1, question: "Prawo konstytucyjne 2" },
    { ID: 2, question: "Prawo karne" },
    { ID: 3, question: "Kodeks pracy" },
  ];
  let indexLoads = 0;
  let lookups = 0;
  const originalFind = QuestionStub.find;
  QuestionStub.find = (filter) => {
    if (filter && filter.ID && filter.ID.$in) {
      lookups += 1;
      return {
        lean: async () => docs.filter((doc) => filter.ID.$in.includes(doc.ID)),
      };
    }
    indexLoads += 1;
    return {
      sort: () => ({
        lean: async () => docs.map(({ ID, question }) => ({ ID, question })),
      }),
    };
  };

  try {
    const substring = makeRes();
    await controller.searchQuestions({ query: { query: "PRAWO" } }, substring);
    assert.equal(substring.statusCode, 200);
    assert.deepEqual(
      substring.body.questions.map((q) => q.ID),
      [1, 2]
    );

    const partial = makeRes();
    await controller.searchQuestions({ query: { query: "konstyt" } }, partial);
    assert.deepEqual(
      partial.body.questions.map((q) => q.ID),
      [1]
    );
    assert.equal(indexLoads, 1, "indeks ładowany raz");
    assert.equal(lookups, 2);

    const numeric = makeRes();
    await controller.searchQuestions({ query: { query: "2" } }, numeric);
    assert.deepEqual(
      numeric.body.questions.map((q) => q.ID),
      [2],
      "zapytanie liczbowe szuka tylko po ID"
    );

    const empty = makeRes();
    await controller.searchQuestions({ query: { query: "   " } }, empty);
    assert.deepEqual(empty.body, { questions: [] });

    const tooLong = makeRes();
    await controller.searchQuestions(
      { query: { query: "x".repeat(101) } },
      tooLong
    );
    assert.equal(tooLong.statusCode, 400);

    // Edycja treści bez zmiany kategorii też musi unieważnić indeks.
    docs[0].question = "Prawo administracyjne";
    state.existing = {
      ID: 1,
      question: "Prawo konstytucyjne 2",
      category: "Test",
      updatedAt: new Date("2026-11-26T12:00:00.000Z"),
    };
    state.updated = {
      ID: 1,
      question: "Prawo administracyjne",
      category: "Test",
      updatedAt: new Date("2026-11-26T12:00:00.000Z"),
    };
    const updateRes = makeRes();
    await controller.updateQuestion(
      {
        params: { id: "1" },
        body: validBody({ question: "Prawo administracyjne" }),
      },
      updateRes
    );
    assert.equal(updateRes.statusCode, 200);

    const afterEdit = makeRes();
    await controller.searchQuestions(
      { query: { query: "administracyjne" } },
      afterEdit
    );
    assert.deepEqual(
      afterEdit.body.questions.map((q) => q.ID),
      [1]
    );
    assert.equal(indexLoads, 1, "edycja aktualizuje indeks bez przeładowania");

    const oldText = makeRes();
    await controller.searchQuestions({ query: { query: "konstyt" } }, oldText);
    assert.deepEqual(oldText.body, { questions: [] });

    // Operacja zbiorcza (np. import/restore) przeładowuje cały indeks.
    await controller.refreshStats();
    const afterBulk = makeRes();
    await controller.searchQuestions(
      { query: { query: "administracyjne" } },
      afterBulk
    );
    assert.deepEqual(
      afterBulk.body.questions.map((q) => q.ID),
      [1]
    );
    assert.equal(indexLoads, 2, "indeks przeładowany po operacji zbiorczej");
  } finally {
    QuestionStub.find = originalFind;
  }
});

test("getAllQuestions: cache'uje licznik i strona poza zakresem jest pusta", async () => {
  reset();
  const outOfRange = makeRes();
  await controller.getAllQuestions({ query: { page: "2", limit: "10" } }, outOfRange);

  assert.equal(outOfRange.statusCode, 200);
  assert.equal(outOfRange.body.total, 1);
  assert.deepEqual(outOfRange.body.questions, []);
  assert.equal(state.countCalls, 1);

  const firstPage = makeRes();
  await controller.getAllQuestions({ query: { page: "1", limit: "10" } }, firstPage);
  assert.equal(firstPage.body.questions.length, 1);
  assert.equal(state.countCalls, 1, "drugie żądanie korzysta z cache licznika");
});

test("updateStats uruchamia count i agregację kategorii równolegle", async () => {
  reset();
  const originalCount = QuestionStub.countDocuments;
  const originalAggregate = QuestionStub.aggregate;
  let releaseCount;
  const countGate = new Promise((resolve) => {
    releaseCount = resolve;
  });
  QuestionStub.countDocuments = async () => {
    let timeoutId;
    try {
      await Promise.race([
        countGate,
        new Promise((_, reject) => {
          timeoutId = setTimeout(
            () => reject(new Error("count i agregacja nie startują równolegle")),
            500
          );
        }),
      ]);
    } finally {
      clearTimeout(timeoutId);
    }
    return 1;
  };
  QuestionStub.aggregate = async () => {
    releaseCount();
    return [{ _id: "Test", count: 1 }];
  };

  try {
    await controller.refreshStats();
    assert.equal(state.statsUpdates, 1);
  } finally {
    QuestionStub.countDocuments = originalCount;
    QuestionStub.aggregate = originalAggregate;
  }
});

test("getStats: błąd bazy zwraca kontrolowane 500 zamiast zawieszenia", async () => {
  reset();
  const { clearCache } = require("../src/utils/cache");
  clearCache("stats");
  state.statsFindError = true;
  const res = makeRes();

  await controller.getStats({ headers: {} }, res);

  assert.equal(res.statusCode, 500);
  assert.equal(res.body.message, "Błąd pobierania statystyk");
});

test("getQuestionsSnapshot: serializuje JSON raz na wersję", async () => {
  reset();
  const first = makeSendRes();
  await controller.getQuestionsSnapshot({ headers: {} }, first);
  const second = makeSendRes();
  await controller.getQuestionsSnapshot({ headers: {} }, second);

  assert.equal(first.body, second.body);
  assert.equal(JSON.parse(first.body).questions.length, 1);
  assert.equal(state.findCalls, 1);
});

test("getQuestionsSnapshot: zwraca prekompresowany gzip, gdy klient go akceptuje", async () => {
  const zlib = require("node:zlib");
  reset();
  const plain = makeSendRes();
  await controller.getQuestionsSnapshot({ headers: {} }, plain);
  const callsAfterPlain = state.findCalls;
  const gzipped = makeSendRes();
  await controller.getQuestionsSnapshot(
    { headers: { "accept-encoding": "gzip, deflate, br" } },
    gzipped
  );

  assert.equal(gzipped.headers["Content-Encoding"], "gzip");
  assert.equal(gzipped.headers.Vary, "Accept-Encoding");
  assert.equal(Buffer.isBuffer(gzipped.body), true);
  assert.equal(zlib.gunzipSync(gzipped.body).toString("utf8"), plain.body);
  assert.equal(state.findCalls, callsAfterPlain, "snapshot zbudowany raz");
});
