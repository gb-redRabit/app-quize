process.env.JWT_SECRET = "test-secret";

const test = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");

const state = {
  user: null,
  sessions: [],
  invalidated: [],
  removedSessions: [],
  bumpedVersions: [],
};

function mockModule(path, exports) {
  require.cache[path] = { id: path, filename: path, loaded: true, exports };
}

mockModule(require.resolve("../src/models/User"), {
  findOne: () => ({
    select: async () => state.user,
  }),
});

mockModule(require.resolve("../src/utils/authSessions"), {
  createSession: async (userId, { authTime }) => {
    const sid = "sid-created-1";
    state.sessions.push({ userId, sid, authTime });
    return { sid, authTime };
  },
  rotateSession: async () => ({ status: "invalid" }),
  removeSession: async (userId, sid) => {
    state.removedSessions.push({ userId, sid });
    return true;
  },
  isSessionTokenAccepted: () => false,
  newSessionId: () => "sid-created-1",
});

mockModule(require.resolve("../src/utils/sessionVersion"), {
  bumpSessionVersion: async (userId) => {
    state.bumpedVersions.push(String(userId));
    return 1;
  },
  invalidateSessionVersion: (id) => state.invalidated.push(String(id)),
  getSessionAuth: async () => null,
  getSessionVersion: async () => 0,
});

const { resetLoginThrottle } = require("../src/utils/loginThrottle");
const controller = require("../src/controllers/authController");

function makeRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

test("login tworzy sesję urządzenia i podpisuje token z sid", async () => {
  resetLoginThrottle();
  state.sessions = [];
  state.invalidated = [];
  state.user = {
    _id: "u1",
    login: "admin",
    rola: "admin",
    password: bcrypt.hashSync("haslo123", 4),
    tokenVersion: 3,
    history: [{ clientId: "legacy" }],
    hquestion: [{ id: 1 }],
    authSessions: [{ sid: "secret-session" }],
    toObject() {
      return {
        _id: this._id,
        login: this.login,
        rola: this.rola,
        password: this.password,
        tokenVersion: this.tokenVersion,
        history: this.history,
        hquestion: this.hquestion,
        authSessions: this.authSessions,
      };
    },
  };
  const res = makeRes();

  await controller.login(
    { body: { login: "admin", password: "haslo123" } },
    res
  );

  assert.equal(res.statusCode, 200);
  assert.ok(res.body.token);
  const payload = jwt.verify(res.body.token, process.env.JWT_SECRET);
  assert.equal(payload.id, "u1");
  assert.equal(payload.ver, 3);
  assert.equal(payload.sid, "sid-created-1");
  assert.equal(state.sessions.length, 1);
  assert.equal(state.sessions[0].userId, "u1");
  assert.deepEqual(state.invalidated, ["u1"]);
  assert.equal(res.body.user.password, undefined);
  assert.equal(res.body.user.history, undefined);
  assert.equal(res.body.user.hquestion, undefined);
  assert.equal(res.body.user.tokenVersion, undefined);
  assert.equal(res.body.user.authSessions, undefined);
});

test("logout z sid usuwa tylko sesję urządzenia i nie podbija wersji", async () => {
  state.removedSessions = [];
  state.bumpedVersions = [];
  state.invalidated = [];
  const res = makeRes();

  await controller.logout({ user: { id: "u1", sid: "sid-device-1" } }, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(state.removedSessions, [{ userId: "u1", sid: "sid-device-1" }]);
  assert.deepEqual(state.invalidated, ["u1"]);
  assert.deepEqual(state.bumpedVersions, []);
});

test("logout starszego tokenu bez sid unieważnia wszystkie sesje", async () => {
  state.removedSessions = [];
  state.bumpedVersions = [];
  const res = makeRes();

  await controller.logout({ user: { id: "u1" } }, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(state.removedSessions, []);
  assert.deepEqual(state.bumpedVersions, ["u1"]);
});

test("login ze złym hasłem nie tworzy sesji", async () => {
  resetLoginThrottle();
  state.sessions = [];
  state.user = {
    _id: "u1",
    login: "admin",
    password: bcrypt.hashSync("haslo123", 4),
    tokenVersion: 0,
  };
  const res = makeRes();

  await controller.login(
    { body: { login: "admin", password: "zle-haslo" } },
    res
  );

  assert.equal(res.statusCode, 401);
  assert.equal(state.sessions.length, 0);
});
