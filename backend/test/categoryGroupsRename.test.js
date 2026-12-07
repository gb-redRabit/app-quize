const test = require("node:test");
const assert = require("node:assert/strict");

const state = {
  source: null,
  target: null,
  oldCategoryExists: false,
  pulled: [],
  added: [],
};

const categoryGroupPath = require.resolve("../src/models/CategoryGroup");
require.cache[categoryGroupPath] = {
  id: categoryGroupPath,
  filename: categoryGroupPath,
  loaded: true,
  exports: {
    findOne: (filter) => ({
      lean: async () =>
        filter && filter.categories === "Stara" ? state.source : state.target,
    }),
    updateMany: async (filter, update) => {
      state.pulled.push({ filter, update });
    },
    updateOne: async (filter, update) => {
      state.added.push({ filter, update });
    },
  },
};

const questionPath = require.resolve("../src/models/Question");
require.cache[questionPath] = {
  id: questionPath,
  filename: questionPath,
  loaded: true,
  exports: {
    exists: async () => state.oldCategoryExists,
  },
};

const { renameCategory } = require("../src/services/categoryGroups");

function reset() {
  state.source = { key: "egzaminy", categories: ["Stara"] };
  state.target = null;
  state.oldCategoryExists = false;
  state.pulled = [];
  state.added = [];
}

test("renameCategory nie usuwa starej kategorii, gdy nadal ma pytania", async () => {
  reset();
  state.oldCategoryExists = true;

  await renameCategory("Stara", "Nowa");

  assert.equal(state.pulled.length, 0);
  assert.equal(state.added.length, 1);
  assert.deepEqual(state.added[0].update, { $addToSet: { categories: "Nowa" } });
});

test("renameCategory usuwa starą kategorię, gdy nie ma już pytań", async () => {
  reset();
  state.oldCategoryExists = false;

  await renameCategory("Stara", "Nowa");

  assert.equal(state.pulled.length, 1);
  assert.deepEqual(state.pulled[0].update, { $pull: { categories: "Stara" } });
  assert.equal(state.added.length, 1);
});

test("renameCategory nie dodaje kategorii, gdy należy już do grupy", async () => {
  reset();
  state.oldCategoryExists = false;
  state.target = { key: "testy-prawnicze" };

  await renameCategory("Stara", "Nowa");

  assert.equal(state.pulled.length, 1);
  assert.equal(state.added.length, 0);
});
