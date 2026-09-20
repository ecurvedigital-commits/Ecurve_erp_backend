const express = require("express");
const {
  getTrainerDashboard,
  getTrainerProfile,
} = require("../controllers/trainer.controller");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");

const router = express.Router();

router.use(authMiddleware, authorizeRoles("trainer", "admin"));

router.get("/dashboard", getTrainerDashboard);
router.get("/profile", getTrainerProfile);

module.exports = router;
