const express = require("express");
const {
  listPromises,
  listAssignees,
  listClients,
  assignPromise,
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

const router = express.Router();

router.use(authMiddleware);

// Own notifications, for every role that can hold a promise.
router.get("/notifications", authorizeRoles("admin", "trainer", "employee"), getMyNotifications);
router.patch(
  "/notifications/:notificationId/read",
  authorizeRoles("admin", "trainer", "employee"),
  markNotificationAsRead,
);
// The meeting coordinator sees everything but cannot assign or complete.
router.get(
  "/",
  authorizeRoles("admin", "trainer", "employee", "meeting_coordinator"),
  listPromises,
);
router.get("/assignees", authorizeRoles("admin", "trainer"), listAssignees);
router.get("/clients", authorizeRoles("admin", "trainer"), listClients);
router.post("/clients/:id", authorizeRoles("admin", "trainer"), createActiveClientPromise);
router.patch(
  "/:clientId/:promiseId/assign",
  authorizeRoles("admin", "trainer"),
  assignPromise,
);
router.patch(
  "/:clientId/:promiseId/complete",
  authorizeRoles("admin", "trainer", "employee"),
  upload.single("screenshot"),
  completePromise,
);

module.exports = router;
