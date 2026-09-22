const express = require("express");
const {
  getTrainerDashboard,
  getTrainerProfile,
  getTrainerProjects,
  getTrainerDailyTasks,
  updateTaskStatus,
  getEmployeesList, // Ye add kiya
  assignProjectToEmployees, // Ye add kiya
} = require("../controllers/trainer.controller");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");

const router = express.Router();

// Middleware apply kiya
router.use(authMiddleware, authorizeRoles("trainer", "admin"));

// Dashboard & Profile
router.get("/dashboard", getTrainerDashboard);
router.get("/profile", getTrainerProfile);

// Projects Routes
router.get("/projects", getTrainerProjects);
router.patch("/projects/:projectId/assign", assignProjectToEmployees); // New route

// Tasks Routes
router.get("/tasks", getTrainerDailyTasks);
router.patch("/tasks/:taskId/status", updateTaskStatus);

// Employees List
router.get("/employees", getEmployeesList); // New route

module.exports = router;
