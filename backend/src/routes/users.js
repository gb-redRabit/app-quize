const express = require("express");
const router = express.Router();
const authMiddleware = require("../middleware/authMiddleware");
const usersController = require("../controllers/usersController");
const { passwordChangeLimiter, deleteSelfLimiter } = require("../middleware/rateLimit");
const { invalidateSessionVersion } = require("../utils/sessionVersion");
const User = require("../models/User");

// Tylko dla admina!
router.get(
  "/all",
  authMiddleware.verifyToken,
  authMiddleware.requireAdmin,
  async (req, res) => {
    try {
      const users = await User.find(
        {},
        "login avatar avatarColors rola option hiddenCategory"
      ).lean(); // tylko potrzebne pola (bez historii, hquestion i hasła)
      res.json(users);
    } catch (err) {
      res.status(500).json({ message: "Błąd pobierania użytkowników" });
    }
  }
);
// Historia użytkownika
router.get(
  "/history",
  authMiddleware.verifyToken,
  usersController.getUserHistory
);
// Pełne szczegóły jednej sesji historii
router.get(
  "/history/:sessionId",
  authMiddleware.verifyToken,
  usersController.getHistorySession
);

// --- Administracja użytkownikami (admin) ---
router.get(
  "/stats",
  authMiddleware.verifyToken,
  authMiddleware.requireAdmin,
  usersController.getUsersStats
);

router.post(
  "/",
  authMiddleware.verifyToken,
  authMiddleware.requireAdmin,
  usersController.createUser
);

// Usunięcie własnego konta — musi być przed `/:id`, inaczej przechwyci je trasa admina.
router.delete(
  "/me",
  authMiddleware.verifyToken,
  deleteSelfLimiter,
  usersController.deleteSelf
);

router.delete(
  "/:id",
  authMiddleware.verifyToken,
  authMiddleware.requireAdmin,
  usersController.deleteUser
);

// Aktualizacja profilu
router.put(
  "/update-profile",
  authMiddleware.verifyToken,
  passwordChangeLimiter,
  usersController.updateProfile
);

// Pobierz dane zalogowanego użytkownika
router.get("/me", authMiddleware.verifyToken, usersController.getMe);

// Pobierz hquestion użytkownika
router.get(
  "/hquestion",
  authMiddleware.verifyToken,
  usersController.getHQuestion
);

// Aktualizuj hquestion użytkownika
router.post(
  "/hquestion",
  authMiddleware.verifyToken,
  usersController.updateHQuestion
);

// Wyczyść hquestion z danej kategorii
router.put(
  "/clear-category",
  authMiddleware.verifyToken,
  usersController.clearCategoryHQuestion
);

router.put(
  "/:id/role",
  authMiddleware.verifyToken,
  authMiddleware.requireAdmin,
  async (req, res) => {
    const { rola } = req.body;

    if (!["user", "admin"].includes(rola)) {
      return res.status(400).json({ message: "Nieprawidłowa rola" });
    }

    if (String(req.params.id) === String(req.user.id) && rola !== "admin") {
      return res
        .status(400)
        .json({ message: "Nie można odebrać roli administratora sobie" });
    }

    try {
      const user = await User.findByIdAndUpdate(
        req.params.id,
        { rola },
        { returnDocument: "after", select: "login rola avatar avatarColors option" }
      );
      if (!user)
        return res.status(404).json({ message: "Użytkownik nie znaleziony" });
      invalidateSessionVersion(user._id || req.params.id);
      usersController.invalidateUsersStats();
      res.json({ message: "Rola zaktualizowana", user });
    } catch (err) {
      if (err?.name === "CastError") {
        return res.status(400).json({ message: "Nieprawidłowy identyfikator użytkownika" });
      }
      res.status(500).json({ message: "Błąd aktualizacji roli" });
    }
  }
);

module.exports = router;
