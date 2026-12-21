const MAX_FAILURES = 10;
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ENTRIES = 10000;

const failures = new Map();

function normalizeKey(login) {
  return String(login || "").trim().toLowerCase().slice(0, 64);
}

function getEntry(key, now) {
  const entry = failures.get(key);
  if (!entry) return null;
  if (entry.resetAt <= now) {
    failures.delete(key);
    return null;
  }
  return entry;
}

/**
 * Czy konto (login) nie jest chwilowo zablokowane po serii nieudanych prób.
 * Działa niezależnie od limitu per IP — chroni przed atakiem z wielu adresów.
 */
function checkLoginAllowed(login, now = Date.now()) {
  const key = normalizeKey(login);
  if (!key) return { allowed: true, retryAfterSec: 0 };
  const entry = getEntry(key, now);
  if (!entry) return { allowed: true, retryAfterSec: 0 };
  if (entry.count >= MAX_FAILURES) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }
  return { allowed: true, retryAfterSec: 0 };
}

function recordLoginFailure(login, now = Date.now(), windowMs = WINDOW_MS) {
  const key = normalizeKey(login);
  if (!key) return;
  const effectiveWindow = Number(windowMs) > 0 ? Number(windowMs) : WINDOW_MS;
  const existing = getEntry(key, now);
  if (!existing) {
    if (failures.size >= MAX_ENTRIES) {
      const oldestKey = failures.keys().next().value;
      failures.delete(oldestKey);
    }
    failures.set(key, { count: 1, resetAt: now + effectiveWindow });
    return;
  }
  failures.delete(key);
  failures.set(key, {
    count: existing.count + 1,
    resetAt: existing.resetAt,
  });
}

function clearLoginFailures(login) {
  failures.delete(normalizeKey(login));
}

/** Tylko do testów — zeruje liczniki. */
function resetLoginThrottle() {
  failures.clear();
}

module.exports = {
  MAX_FAILURES,
  WINDOW_MS,
  checkLoginAllowed,
  recordLoginFailure,
  clearLoginFailures,
  resetLoginThrottle,
};
