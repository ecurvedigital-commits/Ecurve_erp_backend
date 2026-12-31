const express = require("express");
const {
  loginMeetingCoordinator,
} = require("../controllers/admin.controller");
const {
  getMeetingCoordinatorDashboard,
  getMeetingCoordinatorTasks,
  getMeetingCoordinatorTaskSummary,
  uploadMeetingCoordinatorTask,
} = require("../controllers/meetingCoordinator.controller");
const {
  getTodayAttendance,
  getMyAttendanceRecords,
} = require("../controllers/attendance.controller");
const { getMySalary } = require("../controllers/employee.controller");
const { upload } = require("../config/cloudinary");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");
const requireActiveMeetingCoordinator = require("../middleware/meetingCoordinatorActive.middleware");

const router = express.Router();

router.post("/login", upload.none(), loginMeetingCoordinator);
router.use(
  authMiddleware,
  authorizeRoles("meeting_coordinator"),
  requireActiveMeetingCoordinator,
);

router.get("/dashboard", getMeetingCoordinatorDashboard);
router.get("/tasks/summary", getMeetingCoordinatorTaskSummary);
router.get("/attendance/today", getTodayAttendance);
router.get("/attendance", getMyAttendanceRecords);
router.get("/salary", getMySalary);
router.get("/tasks", getMeetingCoordinatorTasks);
router.post(
  "/tasks",
  upload.array("screenshots", 30),
  uploadMeetingCoordinatorTask,
);

module.exports = router;
