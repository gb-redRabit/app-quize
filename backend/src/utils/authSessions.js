const crypto = require("crypto");
const User = require("../models/User");

const MAX_AUTH_SESSIONS = 10;
const SID_BYTES = 16;
const ROTATION_GRACE_MS = 60 * 1000;

function newSessionId() {
  return crypto.randomBytes(SID_BYTES).toString("hex");
}

/**
 * Czy token z danym `sid` należy do aktywnej sesji urządzenia.
 * Poprzedni `sid` jest akceptowany tylko krótko po rotacji (równoległe karty).
 */
function isSessionTokenAccepted(
  sessions,
  sid,
  now = Date.now(),
  graceMs = ROTATION_GRACE_MS
) {
  if (!Array.isArray(sessions) || !sid) return false;
  const tokenSid = String(sid);
  return sessions.some((session) => {
    if (!session || !session.sid) return false;
    if (session.sid === tokenSid) return true;
    if (session.previousSid !== tokenSid) return false;
    const rotatedAt = Number(session.rotatedAt);
    return Number.isFinite(rotatedAt) && now - rotatedAt <= graceMs;
  });
}

/** Tworzy nową sesję urządzenia i zwraca jej `sid`. */
async function createSession(userId, { authTime, now = Date.now() } = {}) {
  const sid = newSessionId();
  const session = { sid, authTime: Number(authTime) || now };
  const result = await User.updateOne(
    { _id: userId },
    {
      $push: {
        authSessions: { $each: [session], $slice: -MAX_AUTH_SESSIONS },
      },
    }
  );
  if (result && result.matchedCount === 0) return null;
  return session;
}

/**
 * Rotuje sesję urządzenia: stary `sid` przechodzi w `previousSid` z krótkim
 * oknem łaski, nowy token dostaje świeży `sid`. Równoległe odświeżenie w drugiej
 * karcie (stary `sid` w oknie łaski) zwraca bieżący `sid` bez kolejnej rotacji.
 */
async function rotateSession(userId, sid, { now = Date.now() } = {}) {
  const oldSid = String(sid || "");
  if (!oldSid) return { status: "invalid" };

  const newSid = newSessionId();
  const updated = await User.findOneAndUpdate(
    { _id: userId, authSessions: { $elemMatch: { sid: oldSid } } },
    {
      $set: {
        "authSessions.$.sid": newSid,
        "authSessions.$.previousSid": oldSid,
        "authSessions.$.rotatedAt": now,
      },
    },
    { returnDocument: "after", select: "authSessions" }
  );

  if (updated) {
    const session = (updated.authSessions || []).find(
      (item) => item && item.sid === newSid
    );
    return {
      status: "rotated",
      sid: newSid,
      authTime: session?.authTime,
    };
  }

  const user = await User.findById(userId)
    .select("authSessions")
    .lean();
  const session = (user?.authSessions || []).find(
    (item) => item && item.previousSid === oldSid
  );
  const rotatedAt = Number(session?.rotatedAt);
  if (
    session?.sid &&
    Number.isFinite(rotatedAt) &&
    now - rotatedAt <= ROTATION_GRACE_MS
  ) {
    return { status: "grace", sid: session.sid, authTime: session.authTime };
  }
  return { status: "invalid" };
}

/** Usuwa tylko sesję bieżącego urządzenia (sid lub poprzedni sid w oknie łaski). */
async function removeSession(userId, sid) {
  const value = String(sid || "");
  if (!value) return false;
  const result = await User.updateOne(
    { _id: userId },
    {
      $pull: {
        authSessions: {
          $or: [{ sid: value }, { previousSid: value }],
        },
      },
    }
  );
  return Boolean(result?.modifiedCount);
}

module.exports = {
  MAX_AUTH_SESSIONS,
  ROTATION_GRACE_MS,
  newSessionId,
  isSessionTokenAccepted,
  createSession,
  rotateSession,
  removeSession,
};
