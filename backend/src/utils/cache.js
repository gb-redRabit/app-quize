const cache = new Map();
const DEFAULT_TTL_MS = 60 * 1000;
const CACHE_KEYS = Object.freeze({
  USERS_STATS: "users-stats",
});

function setCache(key, value, ttlMs = DEFAULT_TTL_MS) {
  const ttl = Number(ttlMs);
  cache.set(key, {
    value,
    updatedAt: Date.now(),
    expiresAt: Number.isFinite(ttl) && ttl > 0 ? Date.now() + ttl : 0,
  });
}

function getCache(key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (entry.expiresAt && entry.expiresAt <= Date.now()) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function clearCache(key) {
  cache.delete(key);
}

module.exports = { setCache, getCache, clearCache, CACHE_KEYS, DEFAULT_TTL_MS };
