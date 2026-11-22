const express = require("express");
const {
  getTrainerDashboard,
  getTrainerProfile,
  getTrainerProjects,
  getEmployeesList,
  assignProjectToEmployees,
  getTrainerDailyTasks,
  getTrainerTaskSubmissions,
  reviewTaskSubmission,
  assignTaskToEmployee,
  updateTaskStatus,
} = require("../controllers/trainer.controller");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");

const router = express.Router();

router.use(authMiddleware, authorizeRoles("trainer", "admin"));

router.get("/dashboard", getTrainerDashboard);
router.get("/profile", getTrainerProfile);
router.get("/projects", getTrainerProjects);
router.get("/employees", getEmployeesList);
router.post("/projects/:projectId/assign-employees", assignProjectToEmployees);
router.get("/tasks", getTrainerDailyTasks);
router.get(
  "/task-submissions",
  authorizeRoles("trainer"),
  getTrainerTaskSubmissions,
);
router.patch(
  "/task-submissions/:submissionId/review",
  authorizeRoles("trainer"),
  reviewTaskSubmission,
);
router.patch(
  "/tasks/:taskId/assign-employee",
  authorizeRoles("trainer"),
  assignTaskToEmployee,
);
router.patch("/tasks/:taskId/status", updateTaskStatus);

module.exports = router;
