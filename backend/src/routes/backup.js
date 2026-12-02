const express = require("express");
const router = express.Router();
const auth = require("../middleware/authMiddleware");
const backupController = require("../controllers/backupController");

// Pełna kopia bazy do pliku JSON. Tylko administrator; zawiera dane osobowe
// i hashe haseł, więc plik trzeba przechowywać bezpiecznie.
router.get(
  "/export",
  auth.verifyToken,
  auth.requireAdmin,
  backupController.exportBackup
);

module.exports = router;
