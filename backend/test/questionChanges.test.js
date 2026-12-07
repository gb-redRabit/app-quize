const test = require("node:test");
const assert = require("node:assert/strict");
const { requiresFullSnapshot } = require("../src/utils/questionChanges");

test("requiresFullSnapshot: punktowe zmiany nie wymagają snapshotu", () => {
  assert.equal(
    requiresFullSnapshot([
      { action: "upsert", ID: 1 },
      { action: "delete", ID: 2 },
    ]),
    false
  );
});

test("requiresFullSnapshot: akcje masowe i wpisy bez ID wymagają snapshotu", () => {
  for (const action of [
    "bulk",
    "clear",
    "import",
    "import-rows",
    "delete-category",
    "unknown",
  ]) {
    assert.equal(requiresFullSnapshot([{ action, ID: null }]), true, action);
    assert.equal(requiresFullSnapshot([{ action, ID: 1 }]), true, action);
  }
  assert.equal(requiresFullSnapshot([]), false);
});
