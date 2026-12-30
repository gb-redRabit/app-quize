process.env.JWT_SECRET = "test-secret";

const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

// Middleware sprawdza wersję sesji w bazie — w teście podmieniamy moduł.
const sessionVersionPath = require.resolve("../src/utils/sessionVersion");
let currentVersion = 0;
let currentSessions = [];
let sessionState = null;
let sessionMissing = false;
require.cache[sessionVersionPath] = {
  id: sessionVersionPath,
  filename: sessionVersionPath,
  loaded: true,
  exports: {
    getSessionAuth: async () => {
      if (sessionMissing) return null;
      return sessionState !== null
        ? sessionState
        : { version: currentVersion, sessions: currentSessions, role: "user" };
    },
    getSessionVersion: async () => currentVersion,
    invalidateSessionVersion: () => {},
    bumpSessionVersion: async () => (currentVersion += 1),
  },
};

const auth = require("../src/middleware/authMiddleware");

function makeRes() {
  return {
    statusCode: 200,
    body: null,
    headers: {},
    status(code) {
      this.statusCode = code;
      return this;
    },
    set(name, value) {
      this.headers[name] = String(value);
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

function token(ver = 0, extra = {}) {
  return jwt.sign({ id: "user-1", ver, ...extra }, process.env.JWT_SECRET, {
    expiresIn: "5m",
  });
}

test("verifyToken rejects a request without a token", async () => {
  const res = makeRes();
  let nextCalled = false;

  await auth.verifyToken({ headers: {} }, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 401);
});

test("verifyToken returns 401 for an invalid token", async () => {
  const res = makeRes();
  let nextCalled = false;

  await auth.verifyToken({ headers: { authorization: "Bearer not-a-token" } }, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 401);
});

test("verifyToken accepts a valid token and exposes its payload", async () => {
  currentVersion = 0;
  const req = { headers: { authorization: `Bearer ${token(0)}` } };
  const res = makeRes();
  let nextCalled = false;

  await auth.verifyToken(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, true);
  assert.equal(req.user.id, "user-1");
});

test("verifyToken rejects a token with an outdated session version", async () => {
  currentVersion = 2;
  currentSessions = [];
  sessionState = null;
  const req = { headers: { authorization: `Bearer ${token(1)}` } };
  const res = makeRes();
  let nextCalled = false;

  await auth.verifyToken(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 401);
});

test("verifyToken akceptuje token z aktywnym sid, odrzuca nieznany", async () => {
  currentVersion = 0;
  currentSessions = [{ sid: "sid-active" }];
  sessionState = null;

  let nextCalled = false;
  await auth.verifyToken(
    { headers: { authorization: `Bearer ${token(0, { sid: "sid-active" })}` } },
    makeRes(),
    () => {
      nextCalled = true;
    }
  );
  assert.equal(nextCalled, true);

  const res = makeRes();
  nextCalled = false;
  await auth.verifyToken(
    { headers: { authorization: `Bearer ${token(0, { sid: "sid-unknown" })}` } },
    res,
    () => {
      nextCalled = true;
    }
  );
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 401);
});

test("verifyToken akceptuje poprzedni sid tylko w oknie łaski rotacji", async () => {
  currentVersion = 0;
  sessionState = null;

  currentSessions = [
    { sid: "sid-new", previousSid: "sid-old", rotatedAt: Date.now() - 5000 },
  ];
  let nextCalled = false;
  await auth.verifyToken(
    { headers: { authorization: `Bearer ${token(0, { sid: "sid-old" })}` } },
    makeRes(),
    () => {
      nextCalled = true;
    }
  );
  assert.equal(nextCalled, true);

  currentSessions = [
    { sid: "sid-new", previousSid: "sid-old", rotatedAt: Date.now() - 120000 },
  ];
  const res = makeRes();
  nextCalled = false;
  await auth.verifyToken(
    { headers: { authorization: `Bearer ${token(0, { sid: "sid-old" })}` } },
    res,
    () => {
      nextCalled = true;
    }
  );
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 401);
});

test("verifyToken egzekwuje limit per konto niezależnie od IP", async () => {
  currentVersion = 0;
  currentSessions = [];
  sessionState = null;
  sessionMissing = false;
  const userToken = token(0, { id: "rate-limit-user" });

  for (let index = 0; index < 300; index += 1) {
    const res = makeRes();
    let nextCalled = false;
    await auth.verifyToken(
      {
        headers: { authorization: `Bearer ${userToken}` },
        ip: `10.0.0.${index % 10}`,
      },
      res,
      () => {
        nextCalled = true;
      }
    );
    assert.equal(nextCalled, true, `żądanie ${index + 1}`);
  }

  const blocked = makeRes();
  let blockedNext = false;
  await auth.verifyToken(
    { headers: { authorization: `Bearer ${userToken}` }, ip: "9.9.9.9" },
    blocked,
    () => {
      blockedNext = true;
    }
  );
  assert.equal(blockedNext, false);
  assert.equal(blocked.statusCode, 429);
  assert.ok(Number(blocked.headers["Retry-After"]) > 0);

  const other = makeRes();
  let otherNext = false;
  await auth.verifyToken(
    {
      headers: { authorization: `Bearer ${token(0, { id: "other-user" })}` },
      ip: "9.9.9.9",
    },
    other,
    () => {
      otherNext = true;
    }
  );
  assert.equal(otherNext, true);
});

test("requireAdmin korzysta z roli sesji bez zapytania do bazy", async () => {
  currentVersion = 0;
  currentSessions = [];
  sessionState = { version: 0, sessions: [], role: "admin" };
  const req = {
    headers: { authorization: `Bearer ${token(0, { id: "admin-session-user" })}` },
  };
  let verified = false;
  await auth.verifyToken(req, makeRes(), () => {
    verified = true;
  });
  assert.equal(verified, true);
  assert.equal(req.authRole, "admin");

  let nextCalled = false;
  await auth.requireAdmin(req, makeRes(), () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, true);

  sessionState = { version: 0, sessions: [], role: "user" };
  const userReq = {
    headers: { authorization: `Bearer ${token(0, { id: "regular-session-user" })}` },
  };
  await auth.verifyToken(userReq, makeRes(), () => {});
  const denied = makeRes();
  nextCalled = false;
  await auth.requireAdmin(userReq, denied, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(denied.statusCode, 403);
  sessionState = null;
});

test("verifyToken odrzuca, gdy getSessionAuth zwraca null", async () => {
  sessionState = null;
  sessionMissing = true;
  currentVersion = 0;
  currentSessions = [];
  try {
    const res = makeRes();
    let nextCalled = false;
    await auth.verifyToken(
      { headers: { authorization: `Bearer ${token(0)}` } },
      res,
      () => {
        nextCalled = true;
      }
    );
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 401);
  } finally {
    sessionMissing = false;
  }
});
