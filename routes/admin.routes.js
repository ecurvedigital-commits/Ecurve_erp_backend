const express = require("express");
const {
  loginAdmin,
  loginHr,
  loginTrainer,
  loginEmployee,
  createAdmin,
  createEmployee,
  createHr,
  createTrainer,
  createMarketingEmployee,
  createMeetingCoordinator,
  createLeadGenerator,
  getMarketingEmployees,
  updateMarketingEmployeeStatus,
  deleteMarketingEmployee,
  createContentCreator,
  getContentCreators,
  getContentCreator,
  updateContentCreatorContract,
  changeContentCreatorPassword,
  updateContentCreatorStatus,
  deleteContentCreator,
  getAllUsers,
  getAdminDashboard,
  setAdminProjectOnboardingTarget,
  getAdminProjectOnboardingSummary,
  getAdminProjectStatus,
  getAdminTodayProjectTasks,
  getAdminProjectProductivityEmployees,
  getAdminEmployeeProjectProductivity,
  getAdminEmployeeDailyProjectTasks,
  getAllTrainers,
  assignProjectToTrainer,
  getAllProjects,
  getStaffAttendanceReview,
  adjustStaffSalary,
  getAllEmployeeTasks,
  getWorkTaskUsers,
  getAllWorkTasks,
  deleteAllWorkTasks,
  deleteWorkTask,
  updateTaskStatus,
  deleteEmployee,
  changeEmployeePassword,
} = require("../controllers/admin.controller");
const { upload } = require("../config/cloudinary");
const {
  getMeetingCoordinatorActivityReport,
  getMeetingCoordinatorTargets,
  updateMeetingCoordinatorTargets,
} = require("../controllers/meetingCoordinator.controller");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");
const {
  getAdminMarketingOverview,
  getAdminMarketingTargets,
  getAdminMarketingSubmissions,
  createMarketingTarget,
  getMarketingEmployeesWithTargets,
} = require("../controllers/marketing.controller");
const {
  getAdminLeadGenerators,
  getAdminApprovedLeadGeneratorLeads,
  setAdminLeadGeneratorRate,
} = require("../controllers/leadGenerator.controller");
const { getAdminExpenses } = require("../controllers/expense.controller");

const router = express.Router();

router.post("/login", upload.none(), loginAdmin);
router.post("/register", upload.single("profilePhoto"), createAdmin);
router.post("/hr/login", upload.none(), loginHr);
router.post("/trainer/login", upload.none(), loginTrainer);
router.post("/employee/login", upload.none(), loginEmployee);
router.use(authMiddleware);

router.get(
  "/employee-tasks",
  authorizeRoles("admin", "hr", "trainer"),
  getAllEmployeeTasks,
);

const isAdmin = authorizeRoles("admin");

router.get("/work-task-users", isAdmin, getWorkTaskUsers);
router.get("/work-tasks", isAdmin, getAllWorkTasks);
router.delete("/work-tasks", isAdmin, deleteAllWorkTasks);
router.delete("/work-tasks/:taskType/:taskId", isAdmin, deleteWorkTask);

router.put("/employee-tasks/:taskId/status", isAdmin, updateTaskStatus);
router.post(
  "/create-admin",
  isAdmin,
  upload.single("profilePhoto"),
  createAdmin,
);
router.post(
  "/create-employee",
  isAdmin,
  upload.single("profilePhoto"),
  createEmployee,
);
router.post("/create-hr", isAdmin, upload.single("profilePhoto"), createHr);
router.post(
  "/create-meeting-coordinator",
  isAdmin,
  upload.single("profilePhoto"),
  createMeetingCoordinator,
);
router.post(
  "/create-lead-generator",
  isAdmin,
  upload.single("profilePhoto"),
  createLeadGenerator,
);
router.get("/lead-generators", isAdmin, getAdminLeadGenerators);
router.get(
  "/lead-generators/approved-leads",
  isAdmin,
  getAdminApprovedLeadGeneratorLeads,
);
router.put(
  "/lead-generators/:leadGeneratorId/rate",
  isAdmin,
  setAdminLeadGeneratorRate,
);
router.post(
  "/create-trainer",
  isAdmin,
  upload.single("profilePhoto"),
  createTrainer,
);
router.post(
  "/marketing-employees",
  isAdmin,
  upload.single("profilePhoto"),
  createMarketingEmployee,
);
router.get("/marketing-employees", isAdmin, getMarketingEmployees);
router.get("/marketing/dashboard", isAdmin, getAdminMarketingOverview);
router.get("/marketing/targets", isAdmin, getAdminMarketingTargets);
router.get("/marketing/submissions", isAdmin, getAdminMarketingSubmissions);
router.get(
  "/marketing/employees/targets",
  isAdmin,
  getMarketingEmployeesWithTargets,
);
router.post("/marketing/targets", isAdmin, createMarketingTarget);
router.patch(
  "/marketing-employees/:userId/status",
  isAdmin,
  upload.none(),
  updateMarketingEmployeeStatus,
);
router.delete(
  "/marketing-employees/:userId",
  isAdmin,
  deleteMarketingEmployee,
);
router.post(
  "/create-content-creator",
  isAdmin,
  upload.single("profilePhoto"),
  createContentCreator,
);
router.get("/content-creators", isAdmin, getContentCreators);
router.get("/content-creators/:userId", isAdmin, getContentCreator);
router.put(
  "/content-creators/:userId/contract",
  isAdmin,
  upload.none(),
  updateContentCreatorContract,
);
router.put(
  "/content-creators/:userId/password",
  isAdmin,
  upload.none(),
  changeContentCreatorPassword,
);
router.patch(
  "/content-creators/:userId/status",
  isAdmin,
  upload.none(),
  updateContentCreatorStatus,
);
router.delete("/content-creators/:userId", isAdmin, deleteContentCreator);
router.get("/users", isAdmin, getAllUsers);
router.get("/expenses", isAdmin, getAdminExpenses);
router.get("/dashboard", isAdmin, getAdminDashboard);
router.get("/project-status", isAdmin, getAdminProjectStatus);
router.get("/today-project-tasks", isAdmin, getAdminTodayProjectTasks);
router.put(
  "/project-onboarding-targets/:month",
  isAdmin,
  setAdminProjectOnboardingTarget,
);
router.get(
  "/project-onboarding-targets/summary",
  isAdmin,
  getAdminProjectOnboardingSummary,
);
router.get(
  "/project-upload-productivity/employees",
  isAdmin,
  getAdminProjectProductivityEmployees,
);
router.get(
  "/project-upload-productivity/employees/:employeeId",
  isAdmin,
  getAdminEmployeeProjectProductivity,
);
router.get(
  "/client-project-task-daily-report",
  isAdmin,
  getAdminEmployeeDailyProjectTasks,
);
router.get("/trainers", isAdmin, getAllTrainers);
router.post(
  "/assign-project",
  isAdmin,
  upload.single("attachment"),
  assignProjectToTrainer,
);
router.get("/projects", isAdmin, getAllProjects);
router.get(
  "/meeting-coordinator/activity",
  isAdmin,
  getMeetingCoordinatorActivityReport,
);
router.get(
  "/meeting-coordinator/targets",
  isAdmin,
  getMeetingCoordinatorTargets,
);
router.put(
  "/meeting-coordinator/targets",
  isAdmin,
  updateMeetingCoordinatorTargets,
);
router.get("/staff-review/:userId", isAdmin, getStaffAttendanceReview);
router.put("/adjust-salary/:userId", isAdmin, adjustStaffSalary);
router.delete("/employee/:userId", isAdmin, deleteEmployee);
router.put(
  "/employee/:userId/password",
  isAdmin,
  upload.none(),
  changeEmployeePassword,
);

module.exports = router;