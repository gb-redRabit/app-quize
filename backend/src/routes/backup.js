const express = require("express");
const multer = require("multer");
const router = express.Router();
const auth = require("../middleware/authMiddleware");
const backupController = require("../controllers/backupController");
const { restoreLimiter } = require("../middleware/rateLimit");

const MAX_BACKUP_BYTES = 25 * 1024 * 1024;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BACKUP_BYTES, files: 1 },
  fileFilter: (req, file, cb) => {
    const isJson = /\.json$/i.test(file.originalname || "");
    const type = String(file.mimetype || "").toLowerCase();
    const typeOk = !type || type.includes("json") || type.includes("octet-stream");
    if (!isJson || !typeOk) {
      return cb(new Error("Wybierz plik kopii w formacie .json"));
    }
    cb(null, true);
  },
});

function uploadBackup(req, res, next) {
  upload.single("file")(req, res, (error) => {
    if (!error) return next();
    const message =
      error.code === "LIMIT_FILE_SIZE"
        ? "Plik kopii jest za duży (maksymalnie 25 MB). Użyj skryptu restoreBackup.js."
        : error.message || "Błąd uploadu pliku kopii";
    return res.status(400).json({ message });
  });
}

// Pełna kopia bazy do pliku JSON. Tylko administrator; zawiera dane osobowe
// i hashe haseł, więc plik trzeba przechowywać bezpiecznie.
router.get(
  "/export",
  auth.verifyToken,
  auth.requireAdmin,
  backupController.exportBackup
);

// Przywrócenie bazy z pliku. Wymaga hasła admina i wpisania PRZYWRÓĆ.
router.post(
  "/restore",
  auth.verifyToken,
  auth.requireAdmin,
  restoreLimiter,
  uploadBackup,
  backupController.restoreBackup
);

module.exports = router;
