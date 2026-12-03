const cache = {};
const DEFAULT_TTL_MS = 60 * 1000;

function setCache(key, value, ttlMs = DEFAULT_TTL_MS) {
  const ttl = Number(ttlMs);
  cache[key] = {
    value,
    updatedAt: Date.now(),
    expiresAt: Number.isFinite(ttl) && ttl > 0 ? Date.now() + ttl : 0,
  };
}

function getCache(key) {
  const entry = cache[key];
  if (!entry) return null;
  if (entry.expiresAt && entry.expiresAt <= Date.now()) {
    delete cache[key];
    return null;
  }
  return entry.value;
}

function clearCache(key) {
  delete cache[key];
}

module.exports = { setCache, getCache, clearCache, DEFAULT_TTL_MS };
