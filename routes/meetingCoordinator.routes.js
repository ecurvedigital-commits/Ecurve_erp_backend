const express = require("express");
const {
  loginMeetingCoordinator,
} = require("../controllers/admin.controller");
const {
  getMeetingCoordinatorDashboard,
  getMeetingCoordinatorTasks,
  getMeetingCoordinatorTaskSummary,
  getApprovedLeadGeneratorLeads,
  getMeetingCoordinatorLeadGeneratorSubmissions,
  updateApprovedLeadMeetingStatus,
  replaceApprovedLeadMeetingScreenshot,
  removeApprovedLeadMeetingScreenshot,
  uploadMeetingCoordinatorTask,
} = require("../controllers/meetingCoordinator.controller");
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
router.get(
  "/lead-generator-submissions",
  getMeetingCoordinatorLeadGeneratorSubmissions,
);
router.get("/approved-leads", getApprovedLeadGeneratorLeads);
router.patch(
  "/approved-leads/:leadId/meeting-status",
  upload.single("screenshot"),
  updateApprovedLeadMeetingStatus,
);
router.put(
  "/approved-leads/:leadId/meeting-screenshot",
  upload.single("screenshot"),
  replaceApprovedLeadMeetingScreenshot,
);
router.delete(
  "/approved-leads/:leadId/meeting-screenshot",
  removeApprovedLeadMeetingScreenshot,
);
router.get("/tasks", getMeetingCoordinatorTasks);
router.post(
  "/tasks",
  upload.single("screenshot"),
  uploadMeetingCoordinatorTask,
);

module.exports = router;
