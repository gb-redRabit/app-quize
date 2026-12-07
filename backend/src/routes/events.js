const express = require("express");
const router = express.Router();
const auth = require("../middleware/authMiddleware");
const events = require("../utils/events");
const { getSessionVersion } = require("../utils/sessionVersion");

const MAX_STREAMS_TOTAL = 100;
const MAX_STREAMS_PER_USER = 5;
let activeStreams = 0;
const streamsByUser = new Map();

// Server-Sent Events: zmiany pytań w czasie rzeczywistym.
router.get("/", auth.verifyToken, (req, res) => {
  const userId = String(req.user.id);
  const userStreams = streamsByUser.get(userId) || 0;
  if (activeStreams >= MAX_STREAMS_TOTAL) {
    return res.status(503).json({ message: "Zbyt wiele aktywnych strumieni SSE" });
  }
  if (userStreams >= MAX_STREAMS_PER_USER) {
    return res.status(429).json({ message: "Zbyt wiele aktywnych strumieni SSE" });
  }

  activeStreams += 1;
  streamsByUser.set(userId, userStreams + 1);

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });

  let released = false;
  let heartbeat = null;

  const safeWrite = (chunk) => {
    try {
      res.write(chunk);
    } catch {
      release();
    }
  };

  const onQuestionsChanged = (payload) => {
    safeWrite(`data: ${JSON.stringify(payload)}\n\n`);
  };

  const onUserUpdated = (payload) => {
    if (String(payload.userId) !== userId) return;
    safeWrite(`data: ${JSON.stringify(payload)}\n\n`);
  };

  const release = () => {
    if (released) return;
    released = true;
    if (heartbeat) clearInterval(heartbeat);
    activeStreams = Math.max(0, activeStreams - 1);
    const left = (streamsByUser.get(userId) || 1) - 1;
    if (left <= 0) streamsByUser.delete(userId);
    else streamsByUser.set(userId, left);
    events.off("questions-changed", onQuestionsChanged);
    events.off("user-updated", onUserUpdated);
    try {
      res.end();
    } catch {
      // ignore
    }
  };

  events.on("questions-changed", onQuestionsChanged);
  events.on("user-updated", onUserUpdated);

  safeWrite(": connected\n\n");

  heartbeat = setInterval(async () => {
    safeWrite(": ping\n\n");

    // Wylogowanie lub restore backupu podbija tokenVersion — strumień
    // użytkownika z unieważnionym tokenem nie może pozostać otwarty.
    try {
      const currentVersion = await getSessionVersion(userId);
      if (currentVersion === null || currentVersion !== (req.user.ver || 0)) {
        release();
      }
    } catch (error) {
      console.error("Błąd weryfikacji sesji SSE:", error);
      release();
    }
  }, 25000);
  if (typeof heartbeat.unref === "function") heartbeat.unref();

  req.on("close", release);
});

module.exports = router;
