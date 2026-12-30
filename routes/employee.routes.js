const express = require("express");
const { loginEmployeePortal } = require("../controllers/admin.controller");
const {
  getEmployeeTaskSubmissions,
  getEmployeeDashboard,
  getEmployeeProjectUploadProductivity,
  getEmployeeProfile,
  getMySalary,
  applyLeave,
  getMyLeaves,
  uploadTask,
  uploadClientProjectTask,
  getMyClientProjectTasks,
  getMyTasks,
  getMyProjects,
  getMyClientProjects,
} = require("../controllers/employee.controller");
const {
  getMyNotifications,
  markNotificationAsRead,
} = require("../controllers/notification.controller");
const { upload } = require("../config/cloudinary");
const {
  createEmployeeExpense,
  getMyExpenses,
} = require("../controllers/expense.controller");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");
const requireActiveEmployee = require("../middleware/activeEmployee.middleware");

const router = express.Router();

router.post("/login", upload.none(), loginEmployeePortal);

router.use(
  authMiddleware,
  authorizeRoles("employee", "admin"),
  requireActiveEmployee,
);

router.get("/dashboard", getEmployeeDashboard);
router.get(
  "/project-upload-productivity",
  authorizeRoles("employee"),
  getEmployeeProjectUploadProductivity,
);
router.get("/profile", getEmployeeProfile);
router.post(
  "/expenses",
  authorizeRoles("employee"),
  upload.single("receipt"),
  createEmployeeExpense,
);
router.get("/expenses", authorizeRoles("employee"), getMyExpenses);
router.get("/salary", getMySalary);
router.get("/task-submissions", getEmployeeTaskSubmissions);
router.get("/projects", authorizeRoles("employee"), getMyProjects);
router.get(
  "/client-projects",
  authorizeRoles("employee"),
  getMyClientProjects,
);
router.get(
  "/client-project-assignments/:assignmentId/tasks",
  authorizeRoles("employee"),
  getMyClientProjectTasks,
);
router.post(
  "/client-project-assignments/:assignmentId/tasks",
  authorizeRoles("employee"),
  upload.fields([{ name: "screenshot", maxCount: 10 }]),
  uploadClientProjectTask,
);
router.get(
  "/notifications",
  authorizeRoles("employee"),
  getMyNotifications,
);
router.patch(
  "/notifications/:notificationId/read",
  authorizeRoles("employee"),
  markNotificationAsRead,
);

router.post("/leaves/apply", upload.none(), applyLeave);
router.get("/leaves", getMyLeaves);

router.post(
  "/tasks/upload",
  upload.fields([
    { name: "image", maxCount: 10 },
    { name: "screenshot", maxCount: 10 },
  ]),
  uploadTask,
);
router.get("/tasks", getMyTasks);

module.exports = router;
