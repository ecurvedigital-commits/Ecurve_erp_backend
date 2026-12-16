const express = require("express");
const {
  listPromises,
  listAssignees,
  listClients,
  assignPromise,
  updatePromiseTarget,
  completePromise,
} = require("../controllers/clientPromise.controller");
const {
  getMyNotifications,
  markNotificationAsRead,
} = require("../controllers/notification.controller");
const { createActiveClientPromise } = require("../controllers/activeClient.controller");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");
const { upload } = require("../config/cloudinary");
const requireActiveMeetingCoordinator = require("../middleware/meetingCoordinatorActive.middleware");

const router = express.Router();

router.use(authMiddleware);
router.use((req, res, next) =>
  req.user.role === "meeting_coordinator"
    ? requireActiveMeetingCoordinator(req, res, next)
    : next(),
);

const holders = authorizeRoles("admin", "trainer", "employee", "meeting_coordinator");
const assigners = authorizeRoles("admin", "trainer", "meeting_coordinator");

// Own notifications, for every role that can hold or hand out a promise.
router.get("/notifications", holders, getMyNotifications);
router.patch("/notifications/:notificationId/read", holders, markNotificationAsRead);
router.get("/", holders, listPromises);
router.get("/assignees", assigners, listAssignees);
router.get("/clients", assigners, listClients);
router.post("/clients/:id", assigners, createActiveClientPromise);
router.patch(
  "/:clientId/:promiseId/assign",
  assigners,
  assignPromise,
);
router.patch("/:clientId/:promiseId/target", assigners, updatePromiseTarget);
router.patch(
  "/:clientId/:promiseId/complete",
  holders,
  upload.single("screenshot"),
  completePromise,
);

module.exports = router;
