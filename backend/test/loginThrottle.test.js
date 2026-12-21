const test = require("node:test");
const assert = require("node:assert/strict");
const {
  MAX_FAILURES,
  checkLoginAllowed,
  recordLoginFailure,
  clearLoginFailures,
  resetLoginThrottle,
} = require("../src/utils/loginThrottle");

test("loginThrottle: blokuje konto po serii nieudanych prób i zwraca retryAfter", () => {
  resetLoginThrottle();
  const now = 1_000_000;
  for (let index = 0; index < MAX_FAILURES; index += 1) {
    recordLoginFailure("Admin", now);
  }
  const result = checkLoginAllowed("admin", now);
  assert.equal(result.allowed, false);
  assert.ok(result.retryAfterSec > 0);
  assert.equal(checkLoginAllowed("inny", now).allowed, true);
});

test("loginThrottle: sukces czyści licznik, okno wygasa", () => {
  resetLoginThrottle();
  const now = 2_000_000;
  for (let index = 0; index < MAX_FAILURES - 1; index += 1) {
    recordLoginFailure("admin", now);
  }
  assert.equal(checkLoginAllowed("admin", now).allowed, true);
  clearLoginFailures("admin");
  recordLoginFailure("admin", now);
  assert.equal(checkLoginAllowed("admin", now).allowed, true);

  for (let index = 0; index < MAX_FAILURES; index += 1) {
    recordLoginFailure("admin", now);
  }
  assert.equal(checkLoginAllowed("admin", now + 15 * 60 * 1000 + 1).allowed, true);
});
