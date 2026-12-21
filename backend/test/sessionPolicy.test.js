const test = require("node:test");
const assert = require("node:assert/strict");
const {
  DEFAULT_MAX_SESSION_DAYS,
  maxSessionMs,
  authTimeFromPayload,
  isSessionExpired,
} = require("../src/utils/sessionPolicy");

const DAY = 24 * 60 * 60 * 1000;

test("maxSessionMs: domyślnie 30 dni, respektuje poprawny env", () => {
  assert.equal(maxSessionMs(undefined), DEFAULT_MAX_SESSION_DAYS * DAY);
  assert.equal(maxSessionMs("7"), 7 * DAY);
  assert.equal(maxSessionMs("0"), DEFAULT_MAX_SESSION_DAYS * DAY);
  assert.equal(maxSessionMs("abc"), DEFAULT_MAX_SESSION_DAYS * DAY);
});

test("authTimeFromPayload: preferuje authTime, potem iat w sekundach", () => {
  assert.equal(authTimeFromPayload({ authTime: 1000, iat: 5 }), 1000);
  assert.equal(authTimeFromPayload({ iat: 5 }), 5000);
  assert.equal(authTimeFromPayload({}), null);
});

test("isSessionExpired: świeża sesja ważna, po limicie wygasa", () => {
  const now = 10 * DAY;
  assert.equal(isSessionExpired({ authTime: now - DAY }, now, 30 * DAY), false);
  assert.equal(isSessionExpired({ authTime: now - 31 * DAY }, now, 30 * DAY), true);
  assert.equal(isSessionExpired({}, now, 30 * DAY), true);
});
