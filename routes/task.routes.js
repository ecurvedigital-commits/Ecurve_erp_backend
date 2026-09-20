const express = require("express");
const {
  getTrainerDashboard,
  getTrainerProfile,
  getTrainerProjects,
  getTrainerDailyTasks,
  updateTaskStatus,
} = require("../controllers/trainer.controller");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");

const router = express.Router();

router.use(authMiddleware, authorizeRoles("trainer", "admin"));

router.get("/dashboard", getTrainerDashboard);
router.get("/profile", getTrainerProfile);
router.get("/projects", getTrainerProjects);
router.get("/tasks", getTrainerDailyTasks);
router.patch("/tasks/:taskId/status", updateTaskStatus);

module.exports = router;
