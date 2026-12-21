const DEFAULT_MAX_SESSION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Maksymalny czas życia sesji (od zalogowania), niezależnie od kolejnych
 * odświeżeń tokenu. Domyślnie 30 dni; nadpisywane `JWT_MAX_SESSION_DAYS`.
 */
function maxSessionMs(envValue = process.env.JWT_MAX_SESSION_DAYS) {
  const days = Number(envValue);
  const validDays = Number.isFinite(days) && days > 0 ? days : DEFAULT_MAX_SESSION_DAYS;
  return validDays * DAY_MS;
}

/** Moment pierwszego logowania z payloadu JWT (authTime albo fallback iat). */
function authTimeFromPayload(payload) {
  const authTime = Number(payload?.authTime);
  if (Number.isFinite(authTime) && authTime > 0) return authTime;
  const iat = Number(payload?.iat);
  if (Number.isFinite(iat) && iat > 0) return iat * 1000;
  return null;
}

/** Czy sesja przekroczyła absolutny limit (wymaga ponownego logowania). */
function isSessionExpired(payload, now = Date.now(), limitMs = maxSessionMs()) {
  const authTime = authTimeFromPayload(payload);
  if (authTime === null) return true;
  return now - authTime > limitMs;
}

module.exports = {
  DEFAULT_MAX_SESSION_DAYS,
  maxSessionMs,
  authTimeFromPayload,
  isSessionExpired,
};
