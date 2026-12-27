const jwt = require("jsonwebtoken");
const bcrypt = require("bcrypt");
const crypto = require("crypto");
const User = require("../models/User");
const {
  bumpSessionVersion,
  invalidateSessionVersion,
} = require("../utils/sessionVersion");
const { createSession, removeSession } = require("../utils/authSessions");
const {
  checkLoginAllowed,
  recordLoginFailure,
  clearLoginFailures,
} = require("../utils/loginThrottle");

const SALT_ROUNDS = 10;
const JWT_SECRET = process.env.JWT_SECRET;
const LOGIN_PATTERN = /^[a-zA-Z0-9._-]{3,32}$/;
const MIN_PASSWORD_LENGTH = 8;
// Stały hash wyrównuje czas odpowiedzi dla nieistniejącego loginu.
const DUMMY_PASSWORD_HASH =
  "$2b$10$uQItZNs6wxIqnbo6ecBiROaBbybJVczYAoM4LvDjNMmC1zmZFtGVu";

function safeEqual(value, expected) {
  if (typeof value !== "string" || typeof expected !== "string") return false;
  const a = Buffer.from(value);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// Rejestracja
exports.register = async (req, res) => {
  const { login, password, inviteCode } = req.body || {};

  const requiredInvite = process.env.REGISTRATION_INVITE_CODE;
  if (requiredInvite && !safeEqual(inviteCode, requiredInvite)) {
    return res.status(400).json({ message: "Invalid invitation code" });
  }

  if (typeof login !== "string" || typeof password !== "string") {
    return res.status(400).json({ message: "Login and password are required" });
  }
  if (!LOGIN_PATTERN.test(login)) {
    return res.status(400).json({
      message:
        "Login must be 3-32 characters: letters, digits, dot, underscore or dash",
    });
  }
  if (password.length < MIN_PASSWORD_LENGTH || password.length > 72) {
    return res
      .status(400)
      .json({ message: "Password must be 8-72 characters long" });
  }

  try {
    const existing = await User.findOne({ login });
    if (existing) {
      return res.status(409).json({ message: "Login already exists" });
    }
    const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);
    const user = new User({ login, password: hashedPassword });
    await user.save();
    res.status(201).json({ message: "User registered successfully" });
  } catch (e) {
    res.status(500).json({ message: "Error registering user" });
  }
};

// Logowanie
exports.login = async (req, res) => {
  const { login, password } = req.body || {};
  if (typeof login !== "string" || typeof password !== "string") {
    return res.status(400).json({ message: "Login and password are required" });
  }
  if (login.length > 64 || password.length > 200) {
    return res.status(401).json({ message: "Invalid credentials" });
  }

  // Limit per konto działa niezależnie od limitera per IP (ochrona przed
  // rozproszonym zgadywaniem hasła na jedno konto).
  const throttle = checkLoginAllowed(login);
  if (!throttle.allowed) {
    res.set("Retry-After", String(throttle.retryAfterSec));
    return res.status(429).json({
      message: "Zbyt wiele prób logowania. Spróbuj ponownie później.",
    });
  }

  try {
    // Bez legacy tablic historii/odpowiedzi — przy dużych kontach to megabajty I/O.
    const user = await User.findOne({ login }).select(
      "-history -hquestion -authSessions"
    );
    const match = await bcrypt.compare(password, user?.password || DUMMY_PASSWORD_HASH);
    if (!user || !match) {
      recordLoginFailure(login);
      return res.status(401).json({ message: "Invalid credentials" });
    }
    clearLoginFailures(login);

    const authTime = Date.now();
    const session = await createSession(user._id, { authTime });
    if (!session?.sid) {
      return res.status(500).json({ message: "Login error" });
    }
    // Nowa sesja musi być widoczna w cache middleware od razu.
    invalidateSessionVersion(user._id);
    const token = jwt.sign(
      {
        id: user._id,
        ver: user.tokenVersion || 0,
        authTime,
        sid: session.sid,
      },
      JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || "7d" }
    );
    // Historia i hquestion są pobierane osobnymi endpointami — login ma być lekki.
    const responseUser = user.toObject();
    delete responseUser.password;
    delete responseUser.history;
    delete responseUser.hquestion;
    delete responseUser.tokenVersion;
    delete responseUser.authSessions;
    delete responseUser.__v;
    res.json({ token, user: responseUser });
  } catch (e) {
    res.status(500).json({ message: "Login error" });
  }
};

// Wylogowanie — usuwa tylko sesję bieżącego urządzenia (logout-all unieważnia wszystkie).
exports.logout = async (req, res) => {
  try {
    if (req.user?.sid) {
      await removeSession(req.user.id, req.user.sid);
      invalidateSessionVersion(req.user.id);
    } else {
      // Starszy token bez `sid` nie ma identyfikatora urządzenia — unieważniamy wszystkie.
      await bumpSessionVersion(req.user.id);
    }
    res.status(200).json({ message: "User logged out successfully" });
  } catch (e) {
    console.error("Błąd wylogowania:", e);
    res.status(500).json({ message: "Logout error" });
  }
};
