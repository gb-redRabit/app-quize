const test = require("node:test");
const assert = require("node:assert/strict");

const state = {
  sessions: [],
  updateOneResult: { matchedCount: 1 },
  updateOneCalls: [],
  findOneAndUpdateCalls: [],
};

function mockModel(path, exports) {
  require.cache[path] = { id: path, filename: path, loaded: true, exports };
}

mockModel(require.resolve("../src/models/User"), {
  updateOne: async (filter, update) => {
    state.updateOneCalls.push({ filter, update });
    return state.updateOneResult;
  },
  findOneAndUpdate: async (filter, update, options) => {
    state.findOneAndUpdateCalls.push({ filter, update, options });
    const oldSid = filter?.authSessions?.$elemMatch?.sid;
    const index = state.sessions.findIndex((item) => item.sid === oldSid);
    if (index === -1) return null;
    const newSid = update.$set["authSessions.$.sid"];
    state.sessions[index] = {
      ...state.sessions[index],
      sid: newSid,
      previousSid: update.$set["authSessions.$.previousSid"],
      rotatedAt: update.$set["authSessions.$.rotatedAt"],
    };
    return { authSessions: [state.sessions[index]] };
  },
  findById: () => ({
    select: () => ({
      lean: async () => ({ authSessions: state.sessions }),
    }),
  }),
});

const authSessions = require("../src/utils/authSessions");

function reset() {
  state.sessions = [];
  state.updateOneResult = { matchedCount: 1 };
  state.updateOneCalls = [];
  state.findOneAndUpdateCalls = [];
}

test("newSessionId generuje unikalne 32-znakowe hex ID", () => {
  const first = authSessions.newSessionId();
  const second = authSessions.newSessionId();
  assert.match(first, /^[a-f0-9]{32}$/);
  assert.notEqual(first, second);
});

test("isSessionTokenAccepted: aktywny sid, poprzedni w oknie łaski, poza oknem nie", () => {
  const now = 1_000_000;
  const sessions = [
    { sid: "current", previousSid: "old", rotatedAt: now - 10_000 },
    { sid: "other" },
  ];
  assert.equal(authSessions.isSessionTokenAccepted(sessions, "current", now), true);
  assert.equal(authSessions.isSessionTokenAccepted(sessions, "old", now), true);
  assert.equal(
    authSessions.isSessionTokenAccepted(sessions, "old", now + 61_000),
    false
  );
  assert.equal(authSessions.isSessionTokenAccepted(sessions, "unknown", now), false);
  assert.equal(authSessions.isSessionTokenAccepted(sessions, "", now), false);
  assert.equal(authSessions.isSessionTokenAccepted(null, "current", now), false);
});

test("createSession zapisuje sesję z limitem rozmiaru i zwraca sid", async () => {
  reset();
  const session = await authSessions.createSession("u1", { authTime: 12345 });

  assert.match(session.sid, /^[a-f0-9]{32}$/);
  assert.equal(session.authTime, 12345);
  const call = state.updateOneCalls[0];
  assert.deepEqual(call.filter, { _id: "u1" });
  assert.equal(call.update.$push.authSessions.$each[0].sid, session.sid);
  assert.equal(
    call.update.$push.authSessions.$slice,
    -authSessions.MAX_AUTH_SESSIONS
  );

  state.updateOneResult = { matchedCount: 0 };
  assert.equal(await authSessions.createSession("missing", {}), null);
});

test("rotateSession rotuje aktywny sid i zachowuje authTime", async () => {
  reset();
  state.sessions = [{ sid: "old-sid", authTime: 777 }];
  const now = 2_000_000;

  const result = await authSessions.rotateSession("u1", "old-sid", { now });

  assert.equal(result.status, "rotated");
  assert.notEqual(result.sid, "old-sid");
  assert.equal(result.authTime, 777);
  assert.equal(state.sessions[0].sid, result.sid);
  assert.equal(state.sessions[0].previousSid, "old-sid");
  assert.equal(state.sessions[0].rotatedAt, now);
  const call = state.findOneAndUpdateCalls[0];
  assert.deepEqual(call.filter, {
    _id: "u1",
    authSessions: { $elemMatch: { sid: "old-sid" } },
  });
  assert.equal(call.options.returnDocument, "after");
});

test("rotateSession akceptuje poprzedni sid tylko w oknie łaski", async () => {
  reset();
  const now = 3_000_000;
  state.sessions = [
    { sid: "current", previousSid: "old", rotatedAt: now - 5_000, authTime: 42 },
  ];

  const grace = await authSessions.rotateSession("u1", "old", { now });
  assert.deepEqual(grace, { status: "grace", sid: "current", authTime: 42 });

  state.sessions[0].rotatedAt = now - 120_000;
  const reused = await authSessions.rotateSession("u1", "old", { now });
  assert.equal(reused.status, "invalid");
});

test("rotateSession odrzuca nieznany lub pusty sid", async () => {
  reset();
  state.sessions = [{ sid: "active" }];

  assert.equal((await authSessions.rotateSession("u1", "missing")).status, "invalid");
  assert.equal((await authSessions.rotateSession("u1", "")).status, "invalid");
  assert.equal(state.findOneAndUpdateCalls.length, 1);
});

test("removeSession usuwa sesję bieżącego urządzenia po sid lub previousSid", async () => {
  reset();
  state.updateOneResult = { matchedCount: 1, modifiedCount: 1 };
  assert.equal(await authSessions.removeSession("u1", "sid-1"), true);
  const call = state.updateOneCalls.at(-1);
  assert.deepEqual(call.filter, { _id: "u1" });
  assert.deepEqual(call.update, {
    $pull: {
      authSessions: {
        $or: [{ sid: "sid-1" }, { previousSid: "sid-1" }],
      },
    },
  });

  state.updateOneResult = { matchedCount: 1, modifiedCount: 0 };
  assert.equal(await authSessions.removeSession("u1", "sid-2"), false);
  assert.equal(await authSessions.removeSession("u1", ""), false);
  assert.equal(state.updateOneCalls.length, 2);
});
