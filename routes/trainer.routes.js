const express = require("express");
const {
  getTrainerDashboard,
  getTrainerProjectOnboardingSummary,
  getTrainerProfile,
  getTrainerProjects,
  getTrainerClientProjects,
  assignClientProjectToEmployee,
  getTrainerClientProjectAssignments,
  getClientProjectAssignmentTasks,
  getClientProjectAssignmentEmployees,
  getEmployeeClientProjectTaskUploads,
  getTrainerEmployeeDailyProjectTasks,
  deleteEmployeeClientProjectTaskUpload,
  createTrainerProject,
  createTrainerTask,
  getTrainerProductivity,
  getTrainerProjectProductivityEmployees,
  getTrainerEmployeeProjectProductivity,
  getEmployeesList,
  assignProjectToEmployees,
  updateTrainerProjectStatus,
  getTrainerDailyTasks,
  getTrainerTaskSubmissions,
  reviewTaskSubmission,
  assignTaskToEmployee,
  updateTaskStatus,
} = require("../controllers/trainer.controller");
const {
  getTrainerContentCreators,
  setCreatorContract,
  createCreatorTask,
  getTrainerCreatorTasks,
  updateCreatorTask,
  deleteCreatorTask,
  getTrainerCreatorVideos,
  reviewCreatorVideo,
} = require("../controllers/contentCreator.controller");
const {
  createMarketingTarget,
  updateMarketingTarget,
  deleteMarketingTarget,
  getTrainerMarketingEmployees,
  getMarketingEmployeesWithTargets,
  getTrainerMarketingTargets,
  getTrainerMarketingDashboard,
  getTrainerMarketingSubmissions,
  reviewMarketingSubmission,
  deleteMarketingSubmission,
} = require("../controllers/marketing.controller");
const {
  getTrainerMeetingCoordinatorTasks,
  getMeetingCoordinatorActivityReport,
  reviewMeetingCoordinatorTask,
  deleteMeetingCoordinatorTask,
  getMeetingCoordinatorTargets,
  updateMeetingCoordinatorTargets,
} = require("../controllers/meetingCoordinator.controller");
const {
  getTrainerLeadGeneratorTasks,
  reviewLeadGeneratorTask,
  deleteLeadGeneratorTask,
} = require("../controllers/leadGenerator.controller");
const {
  punchIn,
  punchOut,
  getTodayAttendance,
  getTrainerAttendanceEmployees,
  getAttendanceRecords,
} = require("../controllers/attendance.controller");
const {
  createTrainerExpense,
  getTrainerExpenseRequests,
  reviewExpense,
  approveExpense,
  rejectExpense,
  deleteExpenseRequest,
  getTrainerExpenses,
} = require("../controllers/expense.controller");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");
const { upload } = require("../config/cloudinary");

const router = express.Router();

router.use(authMiddleware, authorizeRoles("trainer", "admin"));

const selfieUpload = upload.fields([
  { name: "image", maxCount: 1 },
  { name: "selfie", maxCount: 1 },
]);

router.get("/dashboard", getTrainerDashboard);
router.post(
  "/expenses",
  authorizeRoles("trainer"),
  upload.single("receipt"),
  createTrainerExpense,
);
router.get("/expenses", authorizeRoles("trainer"), getTrainerExpenses);
router.get(
  "/expenses/requests",
  authorizeRoles("trainer"),
  getTrainerExpenseRequests,
);
router.patch(
  "/expenses/:expenseId/review",
  authorizeRoles("trainer"),
  reviewExpense,
);
router.patch(
  "/expenses/:expenseId/approve",
  authorizeRoles("trainer"),
  approveExpense,
);
router.patch(
  "/expenses/:expenseId/reject",
  authorizeRoles("trainer"),
  rejectExpense,
);
router.delete(
  "/expenses/:expenseId",
  authorizeRoles("trainer"),
  deleteExpenseRequest,
);
router.get(
  "/attendance/employees",
  authorizeRoles("trainer"),
  getTrainerAttendanceEmployees,
);
router.post(
  "/attendance/punch-in",
  authorizeRoles("trainer"),
  selfieUpload,
  punchIn,
);
router.post(
  "/attendance/punch-out",
  authorizeRoles("trainer"),
  selfieUpload,
  punchOut,
);
router.get(
  "/attendance/today",
  authorizeRoles("trainer"),
  getTodayAttendance,
);
router.get(
  "/attendance",
  authorizeRoles("trainer"),
  (req, res, next) => {
    req.trainerAttendanceSelfOnly = true;
    next();
  },
  getAttendanceRecords,
);
router.get(
  "/attendance/records",
  authorizeRoles("trainer"),
  (req, res, next) => {
    req.trainerPunchInsOnly = true;
    next();
  },
  getAttendanceRecords,
);
router.get(
  "/project-onboarding-targets/summary",
  authorizeRoles("trainer"),
  getTrainerProjectOnboardingSummary,
);
router.get("/profile", getTrainerProfile);
router.get("/projects", getTrainerProjects);
router.get(
  "/client-projects",
  authorizeRoles("trainer"),
  getTrainerClientProjects,
);
router.post(
  "/client-project-assignments",
  authorizeRoles("trainer"),
  assignClientProjectToEmployee,
);
router.get(
  "/client-project-assignments",
  authorizeRoles("trainer"),
  getTrainerClientProjectAssignments,
);
router.get(
  "/client-project-assignments/:assignmentId/tasks",
  authorizeRoles("trainer"),
  getClientProjectAssignmentTasks,
);
router.get(
  "/client-project-assignment-employees",
  authorizeRoles("trainer"),
  getClientProjectAssignmentEmployees,
);
router.get(
  "/client-project-task-uploads",
  authorizeRoles("trainer"),
  getEmployeeClientProjectTaskUploads,
);
router.get(
  "/client-project-task-daily-report",
  authorizeRoles("trainer"),
  getTrainerEmployeeDailyProjectTasks,
);
router.delete(
  "/client-project-task-uploads/:taskId",
  authorizeRoles("trainer"),
  deleteEmployeeClientProjectTaskUpload,
);
router.post("/projects", authorizeRoles("trainer"), createTrainerProject);
router.get("/employees", getEmployeesList);
router.get("/productivity", authorizeRoles("trainer"), getTrainerProductivity);
router.get(
  "/project-upload-productivity/employees",
  authorizeRoles("trainer"),
  getTrainerProjectProductivityEmployees,
);
router.get(
  "/project-upload-productivity/employees/:employeeId",
  authorizeRoles("trainer"),
  getTrainerEmployeeProjectProductivity,
);
router.post(
  "/projects/:projectId/assign-employees",
  authorizeRoles("trainer"),
  assignProjectToEmployees,
);
router.patch(
  "/projects/:projectId/status",
  authorizeRoles("trainer"),
  updateTrainerProjectStatus,
);
router.get("/tasks", getTrainerDailyTasks);
router.post("/tasks", authorizeRoles("trainer"), createTrainerTask);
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

router.get(
  "/meeting-coordinator/tasks",
  authorizeRoles("trainer"),
  getTrainerMeetingCoordinatorTasks,
);
router.get(
  "/meeting-coordinator/activity",
  authorizeRoles("trainer"),
  getMeetingCoordinatorActivityReport,
);
router.get(
  "/meeting-coordinator/targets",
  authorizeRoles("trainer"),
  getMeetingCoordinatorTargets,
);
router.put(
  "/meeting-coordinator/targets",
  authorizeRoles("trainer"),
  updateMeetingCoordinatorTargets,
);
router.patch(
  "/meeting-coordinator/tasks/:taskId/review",
  authorizeRoles("trainer"),
  reviewMeetingCoordinatorTask,
);
router.delete(
  "/meeting-coordinator/tasks/:taskId",
  authorizeRoles("trainer"),
  deleteMeetingCoordinatorTask,
);
router.get(
  "/lead-generators/leads",
  authorizeRoles("trainer"),
  getTrainerLeadGeneratorTasks,
);
router.patch(
  "/lead-generators/leads/:taskId/review",
  authorizeRoles("trainer"),
  reviewLeadGeneratorTask,
);
router.delete(
  "/lead-generators/leads/:taskId",
  authorizeRoles("trainer"),
  deleteLeadGeneratorTask,
);

router.get("/marketing/dashboard", getTrainerMarketingDashboard);
router.get("/marketing/employees", getTrainerMarketingEmployees);
router.get(
  "/marketing/employees/targets",
  getMarketingEmployeesWithTargets,
);
router.get("/marketing/targets", getTrainerMarketingTargets);
router.post("/marketing/targets", createMarketingTarget);
router.patch("/marketing/targets/:targetId", updateMarketingTarget);
router.delete("/marketing/targets/:targetId", deleteMarketingTarget);
router.get("/marketing/submissions", getTrainerMarketingSubmissions);
router.patch(
  "/marketing/submissions/:submissionId/review",
  reviewMarketingSubmission,
);
router.delete(
  "/marketing/submissions/:submissionId",
  authorizeRoles("trainer"),
  deleteMarketingSubmission,
);

router.get(
  "/content-creators",
  authorizeRoles("trainer"),
  getTrainerContentCreators,
);
router.put(
  "/content-creators/:creatorId/contract",
  authorizeRoles("trainer"),
  setCreatorContract,
);
router.get(
  "/content-creator-tasks",
  authorizeRoles("trainer"),
  getTrainerCreatorTasks,
);
router.post(
  "/content-creator-tasks",
  authorizeRoles("trainer"),
  upload.single("logo"),
  createCreatorTask,
);
router.patch(
  "/content-creator-tasks/:taskId",
  authorizeRoles("trainer"),
  upload.single("logo"),
  updateCreatorTask,
);
router.delete(
  "/content-creator-tasks/:taskId",
  authorizeRoles("trainer"),
  deleteCreatorTask,
);
router.get(
  "/content-creator-videos",
  authorizeRoles("trainer"),
  getTrainerCreatorVideos,
);
router.patch(
  "/content-creator-videos/:submissionId/review",
  authorizeRoles("trainer"),
  reviewCreatorVideo,
);

module.exports = router;
