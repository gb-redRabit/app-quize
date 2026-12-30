const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { getSessionAuth } = require("../utils/sessionVersion");
const { isSessionTokenAccepted } = require("../utils/authSessions");
const { accountLimiter } = require("./rateLimit");

const JWT_SECRET = process.env.JWT_SECRET;

exports.verifyToken = async (req, res, next) => {
  if (!JWT_SECRET) {
    console.error("Brak JWT_SECRET w zmiennych środowiskowych");
    return res.status(500).json({ message: "Server configuration error" });
  }

  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1];
  if (!token) return res.status(401).json({ message: "Unauthorized" });

  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET);
  } catch {
    // 401 = nieprawidłowy/wygasły token (frontend próbuje wtedy refreshu),
    // 403 jest zarezerwowane dla braku uprawnień.
    return res.status(401).json({ message: "Unauthorized" });
  }

  let session;
  try {
    session = await getSessionAuth(payload.id);
    // Token bez `ver` (starszy) traktujemy jak wersję 0.
    if (!session || (payload.ver || 0) !== session.version) {
      return res.status(401).json({ message: "Unauthorized" });
    }
    // Tokeny z `sid` muszą należeć do aktywnej sesji urządzenia; starsze
    // tokeny bez `sid` działają do wygaśnięcia (potem refresh je migruje).
    if (payload.sid && !isSessionTokenAccepted(session.sessions, payload.sid)) {
      return res.status(401).json({ message: "Unauthorized" });
    }
  } catch (err) {
    console.error("Błąd weryfikacji sesji:", err);
    return res.status(500).json({ message: "Server configuration error" });
  }

  req.user = payload;
  req.authRole = session.role;
  return accountLimiter(req, res, next);
};

// Wymaga zalogowanego użytkownika z rolą "admin". Rola pochodzi z sesji
// (cache 60 s, unieważniany przy zmianie roli), żeby nie dokładać zapytania
// do bazy przy każdym żądaniu panelu admina.
exports.requireAdmin = async (req, res, next) => {
  try {
    if (typeof req.authRole === "string") {
      if (req.authRole !== "admin") {
        return res.status(403).json({ message: "Forbidden" });
      }
      return next();
    }
    // Fallback dla wywołań bez verifyToken (np. testy).
    const user = await User.findById(req.user.id).select("rola");
    if (!user) return res.status(401).json({ message: "Unauthorized" });
    if (user.rola !== "admin") {
      return res.status(403).json({ message: "Forbidden" });
    }
    next();
  } catch (err) {
    if (err.name === "CastError") {
      return res.status(401).json({ message: "Unauthorized" });
    }
    console.error("Błąd weryfikacji roli:", err);
    res.status(500).json({ message: "Błąd weryfikacji uprawnień" });
  }
};
