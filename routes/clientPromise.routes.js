const express = require("express");
const {
  listPromises,
  listAssignees,
  assignPromise,
  completePromise,
} = require("../controllers/clientPromise.controller");
const {
  getMyNotifications,
  markNotificationAsRead,
} = require("../controllers/notification.controller");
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
router.get("/", authorizeRoles("admin", "trainer", "employee"), listPromises);
router.get("/assignees", authorizeRoles("admin", "trainer"), listAssignees);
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
