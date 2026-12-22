require("dotenv").config();

if (!process.env.JWT_SECRET || !process.env.MONGO_URI) {
  console.error(
    "Brak wymaganych zmiennych środowiskowych: JWT_SECRET i MONGO_URI"
  );
  process.exit(1);
}

if (process.env.NODE_ENV === "production" && !process.env.REGISTRATION_INVITE_CODE) {
  console.warn(
    "REGISTRATION_INVITE_CODE nie jest ustawiony — rejestracja nowych kont jest otwarta."
  );
}

const express = require("express");
const mongoose = require("mongoose");
const compression = require("compression"); // <-- 1. Dodaj import
const authRoutes = require("./routes/auth");
const questionsRoutes = require("./routes/questions");
const usersRouter = require("./routes/users");
const statsRoutes = require("./routes/stats");
const eventsRoutes = require("./routes/events");
const backupRoutes = require("./routes/backup");
const categoryGroupsRoutes = require("./routes/categoryGroups");
const { apiLimiter } = require("./middleware/rateLimit");
const connectDB = require("./config/database");

const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");
const PORT = process.env.PORT || 3000;

// Podstawowe nagłówki bezpieczeństwa (bez dodatkowej zależności).
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-DNS-Prefetch-Control", "off");
  const isHttps =
    req.secure || req.headers["x-forwarded-proto"] === "https";
  if (isHttps) {
    res.setHeader(
      "Strict-Transport-Security",
      "max-age=15552000; includeSubDomains"
    );
  }
  next();
});

app.use(
  compression({
    filter: (req, res) => {
      // Nie kompresuj eksportu Excel ani strumienia SSE
      if (
        req.path.includes("/export/excel") ||
        req.path.includes("/api/events")
      ) {
        return false;
      }
      // W przeciwnym razie, użyj domyślnego progu kompresji
      return compression.filter(req, res);
    },
  })
);

// RĘCZNE ustawianie nagłówków CORS dla każdej odpowiedzi
app.use((req, res, next) => {
  const defaultOrigins = [
    "https://quize-tawny.vercel.app",
    "http://localhost:8080",
  ];
  const extraOrigins = (process.env.CORS_ORIGINS || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  const allowedOrigins = [...new Set([...defaultOrigins, ...extraOrigins])];
  res.vary("Origin");

  const origin = req.headers.origin;
  if (!allowedOrigins.includes(origin)) {
    // Nie wysyłamy nagłówków CORS dla obcych originów.
    if (req.method === "OPTIONS") return res.sendStatus(204);
    return next();
  }

  res.header("Access-Control-Allow-Origin", origin);
  res.header("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS");
  res.header("Access-Control-Allow-Headers", "Content-Type,Authorization,If-None-Match");
  res.header("Access-Control-Max-Age", "86400");
  res.header(
    "Access-Control-Expose-Headers",
    "Content-Disposition, X-Total-Count, ETag"
  );
  if (req.method === "OPTIONS") {
    return res.sendStatus(200);
  }
  next();
});

// Dodaj globalny middleware PRZED obsługą tras API
app.use((req, res, next) => {
  res.setHeader(
    "Cache-Control",
    "no-store, no-cache, must-revalidate, proxy-revalidate"
  );
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  next();
});

const jsonSmall = express.json({ limit: "512kb" });
// Import wklejonych wierszy mieści do 30k pytań (~kilkanaście MB JSON).
const jsonRows = express.json({ limit: "32mb" });

app.use((req, res, next) => {
  const parser =
    req.path === "/api/questions/import/rows" ? jsonRows : jsonSmall;
  parser(req, res, next);
});
app.use(express.urlencoded({ extended: true, limit: "512kb" }));

// Publiczny health check (używany m.in. do keep-alive na Render Free)
app.get("/api/health", (req, res) => {
  const dbReady = mongoose.connection.readyState === 1;
  res.status(dbReady ? 200 : 503).json({
    ok: dbReady,
    db: dbReady ? "connected" : "disconnected",
    uptime: Math.round(process.uptime()),
  });
});

app.use("/api", apiLimiter);

app.use("/api/auth", authRoutes);
app.use("/api/questions", questionsRoutes);
app.use("/api/users", usersRouter);
app.use("/api/stats", statsRoutes);
app.use("/api/events", eventsRoutes);
app.use("/api/backup", backupRoutes);
app.use("/api/category-groups", categoryGroupsRoutes);

// Nieznane trasy API zwracają JSON, nie HTML.
app.use("/api", (req, res) => {
  res.status(404).json({ message: "Nie znaleziono zasobu" });
});

// Spójne odpowiedzi błędów.
app.use((err, req, res, next) => {
  console.error("Nieobsłużony błąd:", err.message);
  if (res.headersSent) return next(err);
  res.status(err.status || 500).json({ message: "Błąd serwera" });
});

(async () => {
  await connectDB();

  const server = app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
  });

  let shuttingDown = false;
  function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Otrzymano ${signal} — zamykanie serwera…`);
    const forceExit = setTimeout(() => {
      console.error("Wymuszone zamknięcie po 10 s.");
      process.exit(1);
    }, 10000);
    forceExit.unref();

    server.close(async () => {
      try {
        await mongoose.disconnect();
      } finally {
        clearTimeout(forceExit);
        process.exit(0);
      }
    });
  }

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
})();
