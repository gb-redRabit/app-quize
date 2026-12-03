const test = require("node:test");
const assert = require("node:assert/strict");
const { setTimeout: delay } = require("node:timers/promises");
const { setCache, getCache, clearCache } = require("../src/utils/cache");

test("cache: przechowuje, czyści i wygasa po TTL", async () => {
  setCache("x", { value: 1 }, 20);
  assert.deepEqual(getCache("x"), { value: 1 });

  clearCache("x");
  assert.equal(getCache("x"), null);

  setCache("x", { value: 2 }, 10);
  assert.deepEqual(getCache("x"), { value: 2 });
  await delay(20);
  assert.equal(getCache("x"), null);
});
