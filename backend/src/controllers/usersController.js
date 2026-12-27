const bcrypt = require("bcrypt");
const mongoose = require("mongoose");
const User = require("../models/User");
const Question = require("../models/Question");
const AnswerEvent = require("../models/AnswerEvent");
const QuizSession = require("../models/QuizSession");
const userData = require("../services/userData");
const events = require("../utils/events");
const { validateNewUserPayload } = require("../utils/validateUser");
const { invalidateSessionVersion } = require("../utils/sessionVersion");
const { getCache, setCache, clearCache, CACHE_KEYS } = require("../utils/cache");

const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 72;
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const AVATAR_STYLES = 17;
const OPTIONS = new Set(["light", "dark", "system"]);
const MASCOT_OUTFITS = new Set(["classic", "indigo", "cognac", "crimson", "supreme"]);
const MASCOT_VERBOSITIES = new Set(["chatty", "normal", "gestures", "silent"]);
const MASCOT_SLEEP_VALUES = new Set([1, 2, 5]);
const MASCOT_POSITIONS = new Set(["right", "left"]);
const MASCOT_SIZES = new Set(["sm", "md", "lg"]);
const MASCOT_QUALITIES = new Set(["full", "eco", "static"]);
const MAX_HIDDEN_CATEGORIES = 200;
const MAX_HISTORY_ENTRY_BYTES = 200 * 1000;
const MAX_HISTORY_ITEMS = 2000;
const MIN_EXAM_LENGTH = 10;
const MAX_EXAM_LENGTH = 500;
const MIN_DAILY_GOAL = 5;
const MAX_DAILY_GOAL = 200;

function isValidHistoryEntry(entry) {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return false;
  for (const key of ["clientId", "type", "category", "data"]) {
    if (entry[key] !== undefined && typeof entry[key] !== "string") return false;
  }
  for (const key of ["correct", "wrong", "time"]) {
    if (entry[key] !== undefined && entry[key] !== null && typeof entry[key] !== "number") {
      return false;
    }
  }
  if (entry.categories !== undefined) {
    if (
      !Array.isArray(entry.categories) ||
      entry.categories.some((value) => typeof value !== "string")
    ) {
      return false;
    }
  }
  if (entry.questionTimes !== undefined && !Array.isArray(entry.questionTimes)) {
    return false;
  }
  if (entry.list && !Array.isArray(entry.list)) return false;
  if (Array.isArray(entry.list) && entry.list.length > MAX_HISTORY_ITEMS) return false;
  try {
    return JSON.stringify(entry).length <= MAX_HISTORY_ENTRY_BYTES;
  } catch {
    return false;
  }
}

function normalizeHiddenCategories(value) {
  if (!Array.isArray(value)) return null;
  const list = value
    .filter((item) => typeof item === "string")
    .map((item) => item.trim().slice(0, 200))
    .filter(Boolean);
  if (list.length > MAX_HIDDEN_CATEGORIES) return null;
  return Array.from(new Set(list));
}

/** Statystyki administracyjne są drogie (kilka agregacji), więc trzymamy je 60 s. */
function invalidateUsersStats() {
  clearCache(CACHE_KEYS.USERS_STATS);
}

function emitUserUpdate(user) {
  const obj = user.toObject();
  delete obj.password;
  events.emit("user-updated", {
    userId: String(user._id),
    user: {
      login: obj.login,
      rola: obj.rola,
      avatar: obj.avatar,
      avatarColors: obj.avatarColors,
      option: obj.option,
      mascotOutfit: obj.mascotOutfit || "cognac",
      mascotSettings: obj.mascotSettings || {},
      hiddenCategory: obj.hiddenCategory || [],
      settings: obj.settings || {},
    },
  });
}

/** Waliduje częściowy `mascotSettings` i scala go z aktualnymi wartościami użytkownika. */
function sanitizeMascotSettings(input, current = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { error: "Nieprawidłowe ustawienia krasnoludka" };
  }
  const base = current?.toObject?.() || current || {};
  const reactionsInput = input.reactions;
  if (
    reactionsInput !== undefined &&
    (!reactionsInput || typeof reactionsInput !== "object" || Array.isArray(reactionsInput))
  ) {
    return { error: "Nieprawidłowe reakcje krasnoludka" };
  }
  const appearanceInput = input.appearance;
  if (
    appearanceInput !== undefined &&
    (!appearanceInput || typeof appearanceInput !== "object" || Array.isArray(appearanceInput))
  ) {
    return { error: "Nieprawidłowy wygląd krasnoludka" };
  }

  const baseReactions = base.reactions || {};
  const reactions = {};
  for (const key of ["peeks", "hints", "routeActions", "idleSleep", "greeting"]) {
    const value = reactionsInput?.[key];
    if (value === undefined) {
      reactions[key] = baseReactions[key] !== false;
    } else if (typeof value !== "boolean") {
      return { error: "Nieprawidłowe reakcje krasnoludka" };
    } else {
      reactions[key] = value;
    }
  }

  const baseAppearance = base.appearance || {};
  const appearance = {
    position: baseAppearance.position || "right",
    size: baseAppearance.size || "md",
    quality: baseAppearance.quality || "full",
  };
  if (appearanceInput?.position !== undefined) {
    if (!MASCOT_POSITIONS.has(appearanceInput.position)) {
      return { error: "Nieprawidłowa pozycja krasnoludka" };
    }
    appearance.position = appearanceInput.position;
  }
  if (appearanceInput?.size !== undefined) {
    if (!MASCOT_SIZES.has(appearanceInput.size)) {
      return { error: "Nieprawidłowy rozmiar krasnoludka" };
    }
    appearance.size = appearanceInput.size;
  }
  if (appearanceInput?.quality !== undefined) {
    if (!MASCOT_QUALITIES.has(appearanceInput.quality)) {
      return { error: "Nieprawidłowa jakość animacji krasnoludka" };
    }
    appearance.quality = appearanceInput.quality;
  }

  let verbosity = base.verbosity || "normal";
  if (input.verbosity !== undefined) {
    if (!MASCOT_VERBOSITIES.has(input.verbosity)) {
      return { error: "Nieprawidłowa gadatliwość krasnoludka" };
    }
    verbosity = input.verbosity;
  }

  let sleepAfter = Number(base.sleepAfter) || 2;
  if (input.sleepAfter !== undefined) {
    const value = Number(input.sleepAfter);
    if (!MASCOT_SLEEP_VALUES.has(value)) {
      return { error: "Nieprawidłowy czas drzemki krasnoludka" };
    }
    sleepAfter = value;
  }

  let visible = base.visible !== false;
  if (input.visible !== undefined) {
    if (typeof input.visible !== "boolean") {
      return { error: "Nieprawidłowa widoczność krasnoludka" };
    }
    visible = input.visible;
  }

  let mobile = base.mobile !== false;
  if (input.mobile !== undefined) {
    if (typeof input.mobile !== "boolean") {
      return { error: "Nieprawidłowe ustawienie mobilne krasnoludka" };
    }
    mobile = input.mobile;
  }

  let name = typeof base.name === "string" && base.name.trim() ? base.name.trim() : "Mecenas";
  if (input.name !== undefined) {
    if (typeof input.name !== "string") {
      return { error: "Nieprawidłowe imię krasnoludka" };
    }
    const trimmed = input.name.trim();
    if (!trimmed || trimmed.length > 24) {
      return { error: "Imię krasnoludka musi mieć 1-24 znaki" };
    }
    name = trimmed;
  }

  let seasonal = base.seasonal !== false;
  if (input.seasonal !== undefined) {
    if (typeof input.seasonal !== "boolean") {
      return { error: "Nieprawidłowe ustawienie strojów sezonowych" };
    }
    seasonal = input.seasonal;
  }

  let sound = base.sound === true;
  if (input.sound !== undefined) {
    if (typeof input.sound !== "boolean") {
      return { error: "Nieprawidłowe ustawienie dźwięku" };
    }
    sound = input.sound;
  }

  const accessoriesInput = input.accessories;
  if (
    accessoriesInput !== undefined &&
    (!accessoriesInput || typeof accessoriesInput !== "object" || Array.isArray(accessoriesInput))
  ) {
    return { error: "Nieprawidłowe akcesoria krasnoludka" };
  }
  const baseAccessories = base.accessories || {};
  let bowTie = baseAccessories.bowTie === true;
  if (accessoriesInput?.bowTie !== undefined) {
    if (typeof accessoriesInput.bowTie !== "boolean") {
      return { error: "Nieprawidłowe akcesoria krasnoludka" };
    }
    bowTie = accessoriesInput.bowTie;
  }

  return {
    value: {
      visible,
      mobile,
      name,
      seasonal,
      sound,
      accessories: { bowTie },
      verbosity,
      reactions,
      sleepAfter,
      appearance,
    },
  };
}

// Pobierz historię użytkownika (`?summary=1` — lekkie wpisy bez pełnych list)
exports.getUserHistory = async (req, res) => {
  try {
    const summary = req.query?.summary === "1" || req.query?.summary === "true";
    const result = await userData.getUserHistoryResponse(req.user.id, {
      summary,
      ifNoneMatch: req.headers?.["if-none-match"] || null,
    });
    res.set("ETag", result.etag);
    if (result.notModified) return res.status(304).end();
    res.status(200).json(result.history);
  } catch (err) {
    res.status(500).json({ message: "Error reading user data" });
  }
};

// Pełne szczegóły jednej sesji (doczytywane po kliknięciu wpisu w Historii)
exports.getHistorySession = async (req, res) => {
  try {
    const entry = await userData.getHistorySession(
      req.user.id,
      req.params.sessionId
    );
    if (!entry) {
      return res.status(404).json({ message: "History entry not found" });
    }
    res.status(200).json(entry);
  } catch (err) {
    res.status(500).json({ message: "Error reading user data" });
  }
};

// Aktualizacja profilu użytkownika
exports.updateProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select(
      "-history -hquestion -authSessions"
    );
    if (!user) return res.status(404).json({ message: "User not found" });

    // Obsługa czyszczenia historii
    if (req.body.clearHistory) {
      await userData.clearHistory(user._id);
      invalidateUsersStats();
      emitUserUpdate(user);
      return res.json({ message: "Historia wyczyszczona" });
    }

    const updates = {};
    const assignUpdate = (field, value) => {
      updates[field] = value;
      user[field] = value;
    };
    let passwordChanged = false;

    // Zmiana hasła
    if (req.body.changePassword) {
      const { oldPassword, newPassword } = req.body;
      if (typeof oldPassword !== "string" || typeof newPassword !== "string") {
        return res.status(400).json({ message: "Hasło jest wymagane" });
      }
      if (
        newPassword.length < MIN_PASSWORD_LENGTH ||
        newPassword.length > MAX_PASSWORD_LENGTH
      ) {
        return res.status(400).json({
          message: `Nowe hasło musi mieć ${MIN_PASSWORD_LENGTH}-${MAX_PASSWORD_LENGTH} znaków`,
        });
      }

      const match = await bcrypt.compare(oldPassword, user.password);
      if (!match)
        return res.status(400).json({ message: "Stare hasło nieprawidłowe" });
      assignUpdate("password", await bcrypt.hash(newPassword, 10));
      // Zmiana hasła unieważnia wszystkie wcześniejsze tokeny (atomowy $inc).
      passwordChanged = true;
      user.tokenVersion = (user.tokenVersion || 0) + 1;
    }

    // Aktualizacja avatara, kolorów, opcji
    if (req.body.avatar !== undefined) {
      const avatar = req.body.avatar;
      if (!Number.isInteger(avatar) || avatar < 0 || avatar >= AVATAR_STYLES) {
        return res.status(400).json({ message: "Nieprawidłowy awatar" });
      }
      assignUpdate("avatar", avatar);
    }
    if (req.body.avatarColors !== undefined) {
      const color = req.body.avatarColors;
      if (typeof color !== "string" || !HEX_COLOR.test(color)) {
        return res.status(400).json({ message: "Nieprawidłowy kolor awatara" });
      }
      assignUpdate("avatarColors", color);
    }
    if (req.body.option !== undefined) {
      if (!OPTIONS.has(req.body.option)) {
        return res.status(400).json({ message: "Nieprawidłowy motyw" });
      }
      assignUpdate("option", req.body.option);
    }
    if (req.body.mascotOutfit !== undefined) {
      if (!MASCOT_OUTFITS.has(req.body.mascotOutfit)) {
        return res.status(400).json({ message: "Nieprawidłowy strój krasnoludka" });
      }
      assignUpdate("mascotOutfit", req.body.mascotOutfit);
    }
    if (req.body.mascotSettings !== undefined) {
      const { value, error } = sanitizeMascotSettings(
        req.body.mascotSettings,
        user.mascotSettings
      );
      if (error) return res.status(400).json({ message: error });
      assignUpdate("mascotSettings", value);
    }

    // Dodanie wpisu do historii
    if (req.body.addHistory) {
      if (!isValidHistoryEntry(req.body.addHistory)) {
        return res.status(400).json({ message: "Invalid history entry" });
      }
      // Nowe sesje trzymamy poza dokumentem użytkownika (idempotencja po clientId).
      await userData.addHistoryEntry(user._id, req.body.addHistory);
    }
    // Dodanie ukrycia Kategori
    if (req.body.hiddenCategory) {
      const hidden = normalizeHiddenCategories(req.body.hiddenCategory);
      if (!hidden) {
        return res.status(400).json({ message: "Nieprawidłowe ukryte kategorie" });
      }
      assignUpdate("hiddenCategory", hidden);
    }

    // Preferencje nauki (auto-next, opisy po odpowiedzi)
    if (req.body.settings !== undefined) {
      const settings = req.body.settings;
      if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
        return res.status(400).json({ message: "Nieprawidłowe ustawienia" });
      }
      const next = { ...(user.settings?.toObject?.() || user.settings || {}) };
      for (const key of ["autoNext", "showDescriptions"]) {
        if (typeof settings[key] === "boolean") next[key] = settings[key];
      }
      if (settings.examLength !== undefined) {
        const examLength = Number(settings.examLength);
        if (
          !Number.isInteger(examLength) ||
          examLength < MIN_EXAM_LENGTH ||
          examLength > MAX_EXAM_LENGTH
        ) {
          return res.status(400).json({
            message: `Liczba pytań w egzaminie musi być liczbą ${MIN_EXAM_LENGTH}-${MAX_EXAM_LENGTH}`,
          });
        }
        next.examLength = examLength;
      }
      if (settings.dailyGoal !== undefined) {
        const dailyGoal = Number(settings.dailyGoal);
        if (
          !Number.isInteger(dailyGoal) ||
          dailyGoal < MIN_DAILY_GOAL ||
          dailyGoal > MAX_DAILY_GOAL
        ) {
          return res.status(400).json({
            message: `Cel dzienny musi być liczbą ${MIN_DAILY_GOAL}-${MAX_DAILY_GOAL}`,
          });
        }
        next.dailyGoal = dailyGoal;
      }
      assignUpdate("settings", next);
    }

    // Zapisujemy tylko zmienione pola jednym `updateOne` — bez `save()`
    // całego dokumentu i bez nadpisywania pól, których żądanie nie dotyczyło.
    const update = {};
    if (Object.keys(updates).length > 0) update.$set = updates;
    if (passwordChanged) update.$inc = { tokenVersion: 1 };
    if (Object.keys(update).length > 0) {
      const result = await User.updateOne({ _id: user._id }, update);
      if (result && result.matchedCount === 0) {
        return res.status(404).json({ message: "User not found" });
      }
    }
    if (passwordChanged) {
      // Nowa wersja sesji jest już w bazie — czyścimy cache w middleware.
      invalidateSessionVersion(user._id);
    }
    invalidateUsersStats();
    emitUserUpdate(user);
    const responseUser = user.toObject();
    delete responseUser.password;
    delete responseUser.history;
    delete responseUser.hquestion;
    delete responseUser.tokenVersion;
    delete responseUser.__v;
    res.json(responseUser);
  } catch (error) {
    console.error("Błąd podczas aktualizacji profilu:", error);
    res.status(500).json({ message: "Błąd aktualizacji profilu" });
  }
};

// Usuń własne konto (wymaga potwierdzenia hasłem)
exports.deleteSelf = async (req, res) => {
  try {
    const password = req.body?.password;
    if (typeof password !== "string" || !password) {
      return res.status(400).json({ message: "Podaj hasło, aby usunąć konto" });
    }

    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: "User not found" });

    const match = await bcrypt.compare(password, user.password);
    if (!match) {
      return res.status(400).json({ message: "Nieprawidłowe hasło" });
    }

    if (user.rola === "admin") {
      const admins = await User.countDocuments({ rola: "admin" });
      if (admins <= 1) {
        return res
          .status(400)
          .json({ message: "Nie można usunąć ostatniego administratora" });
      }
    }

    await user.deleteOne();
    await userData.deleteUserData(user._id);
    invalidateSessionVersion(user._id);
    invalidateUsersStats();
    res.json({ success: true });
  } catch (err) {
    console.error("Błąd usuwania konta:", err);
    res.status(500).json({ message: "Błąd usuwania konta" });
  }
};

// Pobierz dane zalogowanego użytkownika
exports.getMe = async (req, res) => {
  try {
    const user = await User.findById(req.user.id)
      .select("-password -history -hquestion -tokenVersion -authSessions -__v")
      .lean();
    if (!user) return res.status(404).json({ message: "User not found" });
    res.json(user);
  } catch (err) {
    res.status(500).json({ message: "Error fetching user data" });
  }
};

// --- Administracja użytkownikami (admin) ---

exports.createUser = async (req, res) => {
  try {
    const { errors, value } = validateNewUserPayload(req.body || {});
    if (errors.length) {
      return res.status(400).json({ message: errors.join(" ") });
    }

    const existing = await User.findOne({ login: value.login });
    if (existing) {
      return res.status(409).json({ message: "Login jest już zajęty" });
    }

    const password = await bcrypt.hash(value.password, 10);
    const user = await User.create({
      login: value.login,
      password,
      rola: value.rola,
    });

    invalidateUsersStats();
    res.status(201).json({
      _id: user._id,
      login: user.login,
      rola: user.rola,
      avatar: user.avatar,
      avatarColors: user.avatarColors,
      option: user.option,
      hiddenCategory: user.hiddenCategory,
    });
  } catch (err) {
    console.error("Błąd tworzenia użytkownika:", err);
    res.status(500).json({ message: "Błąd tworzenia użytkownika" });
  }
};

exports.deleteUser = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Nieprawidłowy identyfikator użytkownika" });
    }
    const target = await User.findById(req.params.id).select("_id rola login");
    if (!target) return res.status(404).json({ message: "User not found" });

    if (String(target._id) === String(req.user.id)) {
      return res.status(400).json({ message: "Nie możesz usunąć własnego konta" });
    }

    if (target.rola === "admin") {
      const admins = await User.countDocuments({ rola: "admin" });
      if (admins <= 1) {
        return res
          .status(400)
          .json({ message: "Nie można usunąć ostatniego administratora" });
      }
    }

    await target.deleteOne();
    await userData.deleteUserData(target._id);
    invalidateSessionVersion(target._id);
    invalidateUsersStats();
    res.json({ success: true, deletedId: String(target._id) });
  } catch (err) {
    console.error("Błąd usuwania użytkownika:", err);
    res.status(500).json({ message: "Błąd usuwania użytkownika" });
  }
};

exports.getUsersStats = async (req, res) => {
  try {
    const cached = getCache(CACHE_KEYS.USERS_STATS);
    if (cached) return res.json(cached);

    // Aktywność z ostatnich 30 dni — stare wpisy (User.history) + nowe sesje.
    // Sort/limit po stronie MongoDB: do Node trafia maks. 30 dni z każdego źródła.
    const activitySince = new Date(Date.now() - 29 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);

    // Wszystkie odczyty startują równolegle — przy zdalnym Atlasie sekwencyjne
    // awaitowanie 8 zapytań wielokrotnie zwiększało czas odpowiedzi.
    const [
      users,
      totalQuestions,
      legacyActivityRaw,
      sessionActivityRaw,
      legacyCategoryRaw,
      sessionCategoryRaw,
      answerCounts,
      sessionCounts,
    ] = await Promise.all([
      User.aggregate([
        {
          $project: {
            login: 1,
            rola: 1,
            avatar: 1,
            avatarColors: 1,
            option: 1,
            hiddenCategory: 1,
            historyCount: { $size: { $ifNull: ["$history", []] } },
            answersCount: { $size: { $ifNull: ["$hquestion", []] } },
            correctAnswers: {
              $size: {
                $filter: {
                  input: { $ifNull: ["$hquestion", []] },
                  as: "q",
                  cond: { $eq: ["$$q.correct", true] },
                },
              },
            },
            lastActivity: {
              $max: {
                $map: {
                  input: { $ifNull: ["$history", []] },
                  as: "h",
                  in: "$$h.data",
                },
              },
            },
          },
        },
        { $sort: { login: 1 } },
      ]),
      Question.countDocuments(),
      User.aggregate([
        {
          // Najpierw odsiewamy stare wpisy, dopiero potem rozwijamy tablicę.
          $project: {
            history: {
              $filter: {
                input: { $ifNull: ["$history", []] },
                as: "entry",
                cond: {
                  $and: [
                    { $eq: [{ $type: "$$entry.data" }, "string"] },
                    { $gte: ["$$entry.data", activitySince] },
                  ],
                },
              },
            },
          },
        },
        { $unwind: "$history" },
        {
          $project: {
            day: { $substrCP: ["$history.data", 0, 10] },
            correct: { $ifNull: ["$history.correct", 0] },
            wrong: { $ifNull: ["$history.wrong", 0] },
          },
        },
        { $match: { day: { $gte: activitySince } } },
        {
          $group: {
            _id: "$day",
            quizzes: { $sum: 1 },
            correct: { $sum: "$correct" },
            wrong: { $sum: "$wrong" },
          },
        },
        { $sort: { _id: -1 } },
        { $limit: 30 },
      ]),
      QuizSession.aggregate([
        { $match: { data: { $type: "string" } } },
        {
          $project: {
            day: { $substrCP: ["$data", 0, 10] },
            correct: { $ifNull: ["$correct", 0] },
            wrong: { $ifNull: ["$wrong", 0] },
          },
        },
        { $match: { day: { $gte: activitySince } } },
        {
          $group: {
            _id: "$day",
            quizzes: { $sum: 1 },
            correct: { $sum: "$correct" },
            wrong: { $sum: "$wrong" },
          },
        },
        { $sort: { _id: -1 } },
        { $limit: 30 },
      ]),
      User.aggregate([
        {
          $match: {
            "history.category": { $type: "string", $ne: "" },
          },
        },
        { $unwind: "$history" },
        {
          $match: {
            "history.category": { $type: "string", $ne: "" },
          },
        },
        {
          $group: {
            _id: "$history.category",
            quizzes: { $sum: 1 },
            correct: { $sum: { $ifNull: ["$history.correct", 0] } },
            wrong: { $sum: { $ifNull: ["$history.wrong", 0] } },
          },
        },
        { $sort: { quizzes: -1, _id: 1 } },
        { $limit: 8 },
      ]),
      QuizSession.aggregate([
        { $match: { category: { $type: "string", $ne: "" } } },
        {
          $group: {
            _id: "$category",
            quizzes: { $sum: 1 },
            correct: { $sum: { $ifNull: ["$correct", 0] } },
            wrong: { $sum: { $ifNull: ["$wrong", 0] } },
          },
        },
        { $sort: { quizzes: -1, _id: 1 } },
        { $limit: 8 },
      ]),
      AnswerEvent.aggregate([
        {
          $group: {
            _id: "$userId",
            answers: { $sum: 1 },
            correct: { $sum: { $cond: ["$correct", 1, 0] } },
          },
        },
      ]),
      QuizSession.aggregate([
        {
          $group: {
            _id: "$userId",
            sessions: { $sum: 1 },
            lastActivity: { $max: "$data" },
          },
        },
      ]),
    ]);

    const activityMap = new Map();
    for (const row of [...legacyActivityRaw, ...sessionActivityRaw]) {
      if (!row || !/^\d{4}-\d{2}-\d{2}$/.test(row._id || "")) continue;
      const current = activityMap.get(row._id) || {
        date: row._id,
        quizzes: 0,
        correct: 0,
        wrong: 0,
      };
      current.quizzes += row.quizzes || 0;
      current.correct += row.correct || 0;
      current.wrong += row.wrong || 0;
      activityMap.set(row._id, current);
    }
    const activity = [...activityMap.values()]
      .sort((a, b) => (a.date < b.date ? 1 : -1))
      .slice(0, 30)
      .reverse();

    // Najaktywniej ćwiczone kategorie (top 8) — również z obu źródeł.
    const categoryMap = new Map();
    for (const row of [...legacyCategoryRaw, ...sessionCategoryRaw]) {
      if (!row || !row._id) continue;
      const current = categoryMap.get(row._id) || {
        name: row._id,
        quizzes: 0,
        correct: 0,
        wrong: 0,
      };
      current.quizzes += row.quizzes || 0;
      current.correct += row.correct || 0;
      current.wrong += row.wrong || 0;
      categoryMap.set(row._id, current);
    }
    const topCategories = [...categoryMap.values()]
      .sort((a, b) => b.quizzes - a.quizzes)
      .slice(0, 8)
      .map((row) => {
        const total = (row.correct || 0) + (row.wrong || 0);
        return {
          ...row,
          accuracy: total > 0 ? Math.round((row.correct / total) * 100) : 0,
        };
      });

    // Liczniki odpowiedzi/sesji z nowych kolekcji (pobrane równolegle wyżej).
    const answersByUser = new Map(
      answerCounts.map((row) => [
        String(row._id),
        { answers: row.answers || 0, correct: row.correct || 0 },
      ])
    );
    const sessionsByUser = new Map(
      sessionCounts.map((row) => [
        String(row._id),
        { sessions: row.sessions || 0, lastActivity: row.lastActivity || null },
      ])
    );

    for (const user of users) {
      const key = String(user._id);
      const answers = answersByUser.get(key);
      if (answers) {
        user.answersCount = (user.answersCount || 0) + answers.answers;
        user.correctAnswers = (user.correctAnswers || 0) + answers.correct;
      }
      const sessions = sessionsByUser.get(key);
      if (sessions) {
        user.historyCount = (user.historyCount || 0) + sessions.sessions;
        if (
          sessions.lastActivity &&
          (!user.lastActivity || sessions.lastActivity > user.lastActivity)
        ) {
          user.lastActivity = sessions.lastActivity;
        }
      }
    }
    const totals = users.reduce(
      (acc, user) => {
        acc.users += 1;
        if (user.rola === "admin") acc.admins += 1;
        acc.answers += user.answersCount || 0;
        acc.correct += user.correctAnswers || 0;
        acc.quizzes += user.historyCount || 0;
        return acc;
      },
      { users: 0, admins: 0, answers: 0, correct: 0, quizzes: 0, questions: totalQuestions }
    );
    totals.accuracy =
      totals.answers > 0 ? Math.round((totals.correct / totals.answers) * 100) : 0;

    const payload = { users, totals, activity, topCategories };
    setCache(CACHE_KEYS.USERS_STATS, payload, 5 * 60 * 1000);
    res.json(payload);
  } catch (err) {
    console.error("Błąd statystyk użytkowników:", err);
    res.status(500).json({ message: "Błąd statystyk użytkowników" });
  }
};

exports.invalidateUsersStats = invalidateUsersStats;

// GET /api/users/hquestion
exports.getHQuestion = async (req, res) => {
  try {
    const result = await userData.getUserHQuestionResponse(req.user.id, {
      ifNoneMatch: req.headers?.["if-none-match"] || null,
    });
    if (!result) return res.status(404).json({ message: "User not found" });
    res.set("ETag", result.etag);
    if (result.notModified) return res.status(304).end();
    res.json(result.hquestion);
  } catch (err) {
    res.status(500).json({ message: "Error fetching hquestion" });
  }
};

// POST /api/users/hquestion
exports.updateHQuestion = async (req, res) => {
  try {
    const { id, correct, category } = req.body;
    if (
      typeof id === "undefined" ||
      typeof correct === "undefined" ||
      typeof category === "undefined"
    ) {
      return res.status(400).json({ message: "Brak id, correct lub category" });
    }
    if (typeof correct !== "boolean") {
      return res.status(400).json({ message: "Pole correct musi być boolean" });
    }
    if (typeof category !== "string" || !category.trim()) {
      return res.status(400).json({ message: "Pole category musi być tekstem" });
    }

    const questionId = Number(id);
    if (!Number.isSafeInteger(questionId) || questionId < 0) {
      return res.status(400).json({ message: "Nieprawidłowe ID pytania" });
    }

    const exists = await userData.addAnswer(req.user.id, {
      id: questionId,
      correct,
      category,
    });

    if (exists === null) {
      return res.status(404).json({ message: "User not found" });
    }

    invalidateUsersStats();
    res.json({ message: "OK" });
  } catch (err) {
    console.error("Błąd aktualizacji hquestion:", err);
    res.status(500).json({ message: "Błąd aktualizacji hquestion" });
  }
};

// PUT /api/users/clear-category
exports.clearCategoryHQuestion = async (req, res) => {
  try {
    const { category } = req.body;

    if (typeof category !== "string" || !category.trim()) {
      return res.status(400).json({ message: "Nieprawidłowa kategoria" });
    }

    const removed = await userData.clearCategoryAnswers(req.user.id, category);
    invalidateUsersStats();
    res.json({
      message: "Wyczyszczono pytania z tej kategorii",
      removed,
    });
  } catch (err) {
    console.error("Błąd czyszczenia kategorii:", err);
    res.status(500).json({ message: "Błąd czyszczenia kategorii" });
  }
};


