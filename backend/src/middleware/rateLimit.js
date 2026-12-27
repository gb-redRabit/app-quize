/**
 * Prosty limiter in-memory (jedna instancja backendu).
 * Każdy limiter ma własną mapę — logowanie i rejestracja nie dzielą liczników.
 * @param {{ windowMs?: number, max?: number, message?: string }} options
 */
function rateLimit({
  windowMs = 15 * 60 * 1000,
  max = 10,
  message,
  maxEntries = 10000,
  keyGenerator,
} = {}) {
  const buckets = new Map();

  // Sprzątanie wygasłych wpisów tego limitera; nie blokuje zamknięcia procesu.
  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of buckets) {
      if (entry.resetAt <= now) buckets.delete(key);
    }
  }, Math.min(windowMs, 10 * 60 * 1000));
  if (typeof cleanup.unref === "function") cleanup.unref();

  return (req, res, next) => {
    const generated =
      typeof keyGenerator === "function" ? keyGenerator(req) : null;
    const key =
      generated || req.ip || req.socket?.remoteAddress || "unknown";
    const now = Date.now();
    const existing = buckets.get(key);

    if (!existing || existing.resetAt <= now) {
      // Twardy limit rozmiaru mapy chroni proces przed OOM przy wielu IP.
      if (!existing && buckets.size >= maxEntries) {
        const oldestKey = buckets.keys().next().value;
        buckets.delete(oldestKey);
      }
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    existing.count += 1;
    if (existing.count > max) {
      const retryAfter = Math.ceil((existing.resetAt - now) / 1000);
      res.set("Retry-After", String(retryAfter));
      return res.status(429).json({
        message: message || "Too many requests, try again later",
      });
    }

    return next();
  };
}

const passwordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: "Zbyt wiele prób zmiany hasła. Spróbuj ponownie później.",
});

/** Limiter tylko dla requestów zmieniających hasło (reszta profilu bez limitu). */
function passwordChangeLimiter(req, res, next) {
  if (!req.body || !req.body.changePassword) return next();
  return passwordLimiter(req, res, next);
}

module.exports = {
  createRateLimit: rateLimit,
  loginLimiter: rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: "Zbyt wiele prób logowania. Spróbuj ponownie później.",
  }),
  registerLimiter: rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 5,
    message: "Zbyt wiele rejestracji. Spróbuj ponownie później.",
  }),
  passwordChangeLimiter,
  deleteSelfLimiter: rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5,
    message: "Zbyt wiele prób usunięcia konta. Spróbuj ponownie później.",
  }),
  refreshLimiter: rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    message: "Zbyt wiele odświeżeń sesji. Spróbuj ponownie później.",
  }),
  restoreLimiter: rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5,
    message: "Zbyt wiele prób przywrócenia kopii. Spróbuj ponownie później.",
  }),
  apiLimiter: rateLimit({
    windowMs: 60 * 1000,
    max: 300,
    message: "Zbyt wiele żądań. Spróbuj ponownie za chwilę.",
  }),
  // Limit per konto (niezależny od IP) — działa po weryfikacji tokenu.
  accountLimiter: rateLimit({
    windowMs: 60 * 1000,
    max: 300,
    message: "Zbyt wiele żądań z tego konta. Spróbuj ponownie za chwilę.",
    keyGenerator: (req) =>
      req.user?.id
        ? `user:${req.user.id}`
        : `ip:${req.ip || req.socket?.remoteAddress || "unknown"}`,
  }),
};
