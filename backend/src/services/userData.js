const mongoose = require("mongoose");
const User = require("../models/User");
const AnswerEvent = require("../models/AnswerEvent");
const QuizSession = require("../models/QuizSession");

const HISTORY_FIELDS = new Set([
  "clientId",
  "type",
  "category",
  "categories",
  "correct",
  "wrong",
  "data",
  "time",
  "questionTimes",
  "list",
]);

function sanitizeHistoryEntry(entry) {
  const clean = {};
  for (const [key, value] of Object.entries(entry || {})) {
    if (HISTORY_FIELDS.has(key)) clean[key] = value;
  }
  return clean;
}

/** Łączy stare wpisy z dokumentu użytkownika z nowymi w osobnych kolekcjach. */
function sessionToHistory(session) {
  return {
    clientId: session.clientId,
    type: session.type,
    category: session.category,
    correct: session.correct,
    wrong: session.wrong,
    data: session.data,
    time: session.time,
    questionTimes: Array.isArray(session.questionTimes) ? session.questionTimes : [],
    list: Array.isArray(session.list) ? session.list : [],
  };
}

/**
 * Wpis historii w trybie lekkim: bez czasów odpowiedzi i bez zbędnych pól
 * w `list` (zostaje ID + poprawność, czego potrzebują statystyki i skróty).
 * Pełne szczegóły pobiera `getHistorySession` dopiero po kliknięciu wpisu.
 */
function summarizeHistoryEntry(entry) {
  const list = Array.isArray(entry.list) ? entry.list : [];
  const summary = {
    ...entry,
    summary: true,
    list: list.map((item) => {
      if (!item || typeof item !== "object") return item;
      const compact = {};
      if (item.id_questions !== undefined) compact.id_questions = item.id_questions;
      else if (item.ID !== undefined) compact.ID = item.ID;
      else if (item.id !== undefined) compact.id = item.id;
      if (typeof item.correct === "boolean") compact.correct = item.correct;
      else if (item.answer !== undefined) compact.answer = item.answer;
      return compact;
    }),
  };
  delete summary.questionTimes;
  return summary;
}

function sessionEntry(session) {
  return {
    ...sessionToHistory(session),
    ...(session._id ? { sessionId: String(session._id) } : {}),
  };
}

function etagMatches(header, etag) {
  if (!header) return false;
  const raw = String(header).trim();
  if (raw === "*") return true;
  return raw.split(",").some((part) => part.trim() === etag);
}

async function getUserHistoryResponse(userId, options = {}) {
  const { summary = false, ifNoneMatch = null } = options || {};
  const user = await User.findById(userId)
    .select("history historyVersion tokenVersion")
    .lean();
  const version = Number(user?.historyVersion) || 0;
  const tokenVersion = Number(user?.tokenVersion) || 0;
  const etag = `W/"hist-${summary ? "s" : "f"}-${version}-${tokenVersion}"`;
  // 304 po jednym lekkim odczycie użytkownika — bez pobierania sesji i serializacji.
  if (ifNoneMatch && etagMatches(ifNoneMatch, etag)) {
    return { notModified: true, etag };
  }

  let sessions;
  if (summary) {
    // Lekki tryb: Mongo od razu usuwa `questionTimes` i skraca listy odpowiedzi,
    // więc przy tysiącach sesji nie ciągniemy z bazy pełnych dokumentów.
    const matchUserId = mongoose.isValidObjectId(userId)
      ? new mongoose.Types.ObjectId(userId)
      : userId;
    sessions = await QuizSession.aggregate([
      { $match: { userId: matchUserId } },
      { $sort: { createdAt: 1, _id: 1 } },
      {
        $project: {
          clientId: 1,
          type: 1,
          category: 1,
          correct: 1,
          wrong: 1,
          data: 1,
          time: 1,
          list: {
            $map: {
              input: { $ifNull: ["$list", []] },
              as: "item",
              in: {
                $cond: [
                  { $eq: [{ $type: "$$item.correct" }, "bool"] },
                  {
                    id_questions: "$$item.id_questions",
                    correct: "$$item.correct",
                  },
                  {
                    id_questions: "$$item.id_questions",
                    answer: "$$item.answer",
                  },
                ],
              },
            },
          },
        },
      },
    ]);
  } else {
    sessions = await QuizSession.find({ userId })
      .sort({ createdAt: 1, _id: 1 })
      .lean();
  }
  const legacy = Array.isArray(user?.history) ? user.history : [];
  const sessionIds = new Set(
    sessions.map((session) => session.clientId).filter(Boolean)
  );
  // Stare wpisy z tym samym clientId mogły zostać wcześniej wysłane ponownie.
  const legacyOnly = legacy.filter(
    (entry) => !entry?.clientId || !sessionIds.has(entry.clientId)
  );
  const sessionEntries = sessions.map((session) => {
    const entry = sessionEntry(session);
    // Legacy w `User.history` zostaje pełne — nie ma stabilnego ID do doczytania.
    return summary && session._id ? summarizeHistoryEntry(entry) : entry;
  });
  return { history: [...legacyOnly, ...sessionEntries], etag };
}

async function getUserHistory(userId, options = {}) {
  const { history } = await getUserHistoryResponse(userId, options);
  return history;
}

/** Pełny wpis historii (z listą odpowiedzi i czasami) po ID sesji. */
async function getHistorySession(userId, sessionId) {
  if (!/^[a-f\d]{24}$/i.test(String(sessionId || ""))) return null;
  const session = await QuizSession.findOne({ _id: sessionId, userId }).lean();
  if (!session) return null;
  return sessionEntry(session);
}

function legacyHQuestionFingerprint(legacy) {
  const list = Array.isArray(legacy) ? legacy : [];
  let hash = 2166136261;
  for (const item of list) {
    const token = `${item?.id ?? ""}|${item?.correct ? 1 : 0}|${item?.category ?? ""}\u0000`;
    for (let index = 0; index < token.length; index += 1) {
      hash ^= token.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
  }
  return `${list.length}:${(hash >>> 0).toString(36)}`;
}

async function getUserHQuestionResponse(userId, options = {}) {
  const { ifNoneMatch = null } = options || {};
  const [user, eventCount, lastEvent] = await Promise.all([
    User.findById(userId).select("hquestion tokenVersion").lean(),
    AnswerEvent.countDocuments({ userId }),
    AnswerEvent.findOne({ userId })
      .sort({ updatedAt: -1 })
      .select("updatedAt")
      .lean(),
  ]);
  if (!user) return null;

  const legacy = Array.isArray(user.hquestion) ? user.hquestion : [];
  const lastUpdated = lastEvent?.updatedAt
    ? new Date(lastEvent.updatedAt).getTime()
    : 0;
  const tokenVersion = Number(user.tokenVersion) || 0;
  const etag = `W/"hq-${Number(eventCount) || 0}-${lastUpdated}-${legacyHQuestionFingerprint(legacy)}-${tokenVersion}"`;

  // Zgodny ETag kończy się bez pobierania i serializacji wszystkich odpowiedzi.
  if (ifNoneMatch && etagMatches(ifNoneMatch, etag)) {
    return { notModified: true, etag };
  }

  const events = await AnswerEvent.find({ userId }).sort({ _id: 1 }).lean();
  const hquestion = [
    ...legacy,
    ...events.map((event) => ({
      id: event.questionId,
      correct: event.correct,
      category: event.category,
    })),
  ];
  return { hquestion, etag };
}

async function getUserHQuestion(userId) {
  const result = await getUserHQuestionResponse(userId);
  return result ? result.hquestion : [];
}

async function bumpHistoryVersion(userId) {
  await User.updateOne({ _id: userId }, { $inc: { historyVersion: 1 } });
}

/** Nowy wpis historii — idempotentny po `clientId`, bez powiększania User. */
async function addHistoryEntry(userId, entry) {
  const data = sanitizeHistoryEntry(entry);

  if (typeof data.clientId === "string" && data.clientId) {
    const result = await QuizSession.updateOne(
      { userId, clientId: data.clientId },
      { $setOnInsert: data },
      { upsert: true }
    );
    // Duplikat (ponowny sync) nie zmienia historii, więc nie podbijamy ETag.
    if (result?.upsertedCount) await bumpHistoryVersion(userId);
    return;
  }

  await QuizSession.create({ ...data, userId });
  await bumpHistoryVersion(userId);
}

/**
 * Zapis odpowiedzi: nowe pytania → `answer_events`; pytania obecne w starym
 * `User.hquestion` są aktualizowane w miejscu (bez tworzenia duplikatu).
 * Zwraca `null`, gdy użytkownik nie istnieje.
 */
async function addAnswer(userId, { id, correct, category }) {
  const questionId = Number(id);

  // Trzy niezależne sprawdzenia równolegle: event, wpis legacy, istnienie konta.
  const [event, legacyExists, userExists] = await Promise.all([
    AnswerEvent.findOne({ userId, questionId }),
    User.exists({ _id: userId, "hquestion.id": questionId }),
    User.exists({ _id: userId }),
  ]);

  if (!userExists) return null;

  if (event) {
    // Egzamin pozwala zmienić odpowiedź, więc aktualizujemy też true → false.
    if (event.correct !== correct || event.category !== category) {
      await AnswerEvent.updateOne(
        { _id: event._id },
        { $set: { correct, category } }
      );
    }
    return "event";
  }

  if (legacyExists) {
    await User.updateOne(
      {
        _id: userId,
        "hquestion.id": questionId,
      },
      {
        $set: {
          "hquestion.$.correct": correct,
          "hquestion.$.category": category,
        },
      }
    );
    return "legacy";
  }

  try {
    await AnswerEvent.create({ userId, questionId, correct, category });
  } catch (error) {
    if (error?.code === 11000) {
      // Ktoś zapisał ten sam event równolegle — zastosuj wartość z TEGO
      // żądania, a nie stałe `correct: true` (inaczej błąd staje się poprawny).
      await AnswerEvent.updateOne(
        { userId, questionId },
        { $set: { correct, category } }
      );
      return "event";
    }
    throw error;
  }
  return "event";
}

async function clearHistory(userId) {
  await Promise.all([
    User.updateOne(
      { _id: userId },
      { $set: { history: [] }, $inc: { historyVersion: 1 } }
    ),
    QuizSession.deleteMany({ userId }),
  ]);
}

async function clearCategoryAnswers(userId, category) {
  // Atomowo: zdejmij wpisy legacy i skasuj nowe eventy równolegle.
  const [legacyResult, eventsResult] = await Promise.all([
    User.updateOne(
      { _id: userId },
      { $pull: { hquestion: { category } } }
    ),
    AnswerEvent.deleteMany({ userId, category }),
  ]);

  return (
    (legacyResult?.modifiedCount || 0) + (eventsResult?.deletedCount || 0)
  );
}

async function deleteUserData(userId) {
  await Promise.all([
    AnswerEvent.deleteMany({ userId }),
    QuizSession.deleteMany({ userId }),
  ]);
}

module.exports = {
  getUserHistory,
  getUserHistoryResponse,
  getHistorySession,
  summarizeHistoryEntry,
  getUserHQuestion,
  getUserHQuestionResponse,
  addHistoryEntry,
  addAnswer,
  clearHistory,
  clearCategoryAnswers,
  deleteUserData,
  sessionToHistory,
};
