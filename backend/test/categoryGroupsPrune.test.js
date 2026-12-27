const test = require("node:test");
const assert = require("node:assert/strict");

const categoryGroupPath = require.resolve("../src/models/CategoryGroup");
const questionPath = require.resolve("../src/models/Question");

const state = {
  existsResult: true,
  existsFilters: [],
  distinctCalls: 0,
  distinctResult: [],
  updateManyCalls: [],
  groups: [],
  savedGroups: [],
};

require.cache[questionPath] = {
  id: questionPath,
  filename: questionPath,
  loaded: true,
  exports: {
    exists: async (filter) => {
      state.existsFilters.push(filter);
      return state.existsResult;
    },
    distinct: async () => {
      state.distinctCalls += 1;
      return state.distinctResult;
    },
  },
};

require.cache[categoryGroupPath] = {
  id: categoryGroupPath,
  filename: categoryGroupPath,
  loaded: true,
  exports: {
    updateMany: async (filter, update) => {
      state.updateManyCalls.push({ filter, update });
      return { modifiedCount: 1 };
    },
    find: async (filter = {}) =>
      state.groups.filter((group) =>
        filter.isFallback === false ? group.isFallback !== true : true
      ),
  },
};

const { pruneMissingCategories } = require("../src/services/categoryGroups");

function reset() {
  state.existsResult = true;
  state.existsFilters = [];
  state.distinctCalls = 0;
  state.distinctResult = [];
  state.updateManyCalls = [];
  state.groups = [];
  state.savedGroups = [];
}

test("pruneMissingCategories(category): pomija zapis, gdy kategoria nadal istnieje", async () => {
  reset();
  await pruneMissingCategories("Egzamin 2020");

  assert.deepEqual(state.existsFilters, [{ category: "Egzamin 2020" }]);
  assert.equal(state.updateManyCalls.length, 0);
  assert.equal(state.distinctCalls, 0);
});

test("pruneMissingCategories(category): usuwa nieistniejącą kategorię z grup", async () => {
  reset();
  state.existsResult = null;
  await pruneMissingCategories("  Stara kategoria  ");

  assert.deepEqual(state.existsFilters, [{ category: "Stara kategoria" }]);
  assert.deepEqual(state.updateManyCalls, [
    {
      filter: { categories: "Stara kategoria" },
      update: { $pull: { categories: "Stara kategoria" } },
    },
  ]);
  assert.equal(state.distinctCalls, 0);
});

test("pruneMissingCategories(category): pusta nazwa nic nie robi", async () => {
  reset();
  await pruneMissingCategories("   ");

  assert.equal(state.existsFilters.length, 0);
  assert.equal(state.updateManyCalls.length, 0);
  assert.equal(state.distinctCalls, 0);
});

test("pruneMissingCategories(): bez argumentu czyści wszystkie brakujące kategorie", async () => {
  reset();
  state.distinctResult = ["A"];
  state.groups = [
    {
      categories: ["A", "B"],
      async save() {
        state.savedGroups.push(this.categories);
      },
    },
  ];

  await pruneMissingCategories();

  assert.equal(state.distinctCalls, 1);
  assert.deepEqual(state.savedGroups, [["A"]]);
});
