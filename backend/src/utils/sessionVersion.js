const User = require("../models/User");

const TTL_MS = 60 * 1000;
const cache = new Map();

/**
 * Wersja sesji i aktywne sesje urządzeń użytkownika (do unieważniania tokenów).
 * Cache 60 s, żeby nie odpytywać bazy przy każdym żądaniu.
 * @returns {Promise<{version:number,sessions:Array}|null>} null, gdy brak konta
 */
async function getSessionAuth(userId) {
  const key = String(userId);
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && hit.expiresAt > now) return hit;

  const user = await User.findById(key)
    .select("tokenVersion authSessions rola")
    .lean();
  if (!user) {
    cache.delete(key);
    return null;
  }

  const state = {
    version: user.tokenVersion || 0,
    sessions: Array.isArray(user.authSessions) ? user.authSessions : [],
    role: user.rola === "admin" ? "admin" : "user",
    expiresAt: now + TTL_MS,
  };
  cache.set(key, state);
  return state;
}

/** Wersja sesji użytkownika (do unieważniania tokenów). */
async function getSessionVersion(userId) {
  const state = await getSessionAuth(userId);
  return state ? state.version : null;
}

function invalidateSessionVersion(userId) {
  cache.delete(String(userId));
}

/** Czyści cały cache — np. po przywróceniu backupu, gdy tokenVersion zmienia się masowo. */
function clearSessionVersionCache() {
  cache.clear();
}

/** Podbija wersję sesji — unieważnia wszystkie wcześniejsze tokeny. */
async function bumpSessionVersion(userId) {
  const user = await User.findByIdAndUpdate(
    userId,
    { $inc: { tokenVersion: 1 } },
    { returnDocument: "after", select: "tokenVersion" }
  );
  invalidateSessionVersion(userId);
  return user ? user.tokenVersion || 0 : null;
}

module.exports = {
  getSessionAuth,
  getSessionVersion,
  invalidateSessionVersion,
  clearSessionVersionCache,
  bumpSessionVersion,
};
