const express = require("express");
const {
  listPromises,
  listAssignees,
  assignPromise,
  completePromise,
} = require("../controllers/clientPromise.controller");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");

const router = express.Router();

router.use(authMiddleware);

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
  completePromise,
);

module.exports = router;
