const express = require("express");
const router = express.Router();
const auth = require("../middleware/authMiddleware");
const {
  getCategoryGroups,
  replaceCategoryGroups,
} = require("../services/categoryGroups");

router.get("/", auth.verifyToken, async (req, res) => {
  try {
    const groups = await getCategoryGroups();
    const updatedAt =
      groups.reduce((latest, group) => {
        const value = group?.updatedAt ? new Date(group.updatedAt).getTime() : 0;
        return Math.max(latest, value);
      }, 0) || null;
    res.json({ groups, updatedAt });
  } catch (error) {
    console.error("Błąd pobierania grup kategorii:", error);
    res.status(500).json({ message: "Błąd pobierania grup kategorii" });
  }
});

router.put("/", auth.verifyToken, auth.requireAdmin, async (req, res) => {
  try {
    const groups = await replaceCategoryGroups(req.body?.groups);
    res.json({ groups });
  } catch (error) {
    const status = error.statusCode || 500;
    if (status >= 500) console.error("Błąd zapisu grup kategorii:", error);
    res.status(status).json({
      message:
        status === 400
          ? error.message
          : "Nie udało się zapisać grup kategorii",
    });
  }
});

module.exports = router;
