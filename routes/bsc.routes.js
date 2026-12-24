const express = require("express");
const {
  getBscOverview,
  getAdminBscEntries,
  saveBscScore,
  declareEmployeeOfTheMonth,
  clearEmployeeOfTheMonth,
} = require("../controllers/bsc.controller");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");

const router = express.Router();

router.use(authMiddleware);

// Every logged-in panel: own scorecard, race and Employee of the Month
router.get("/overview", getBscOverview);

// Admin only: enter scores and declare the winner
router.get("/admin/entries", authorizeRoles("admin"), getAdminBscEntries);
router.put("/admin/scores", authorizeRoles("admin"), saveBscScore);
router.post("/admin/award", authorizeRoles("admin"), declareEmployeeOfTheMonth);
router.delete("/admin/award", authorizeRoles("admin"), clearEmployeeOfTheMonth);

module.exports = router;
