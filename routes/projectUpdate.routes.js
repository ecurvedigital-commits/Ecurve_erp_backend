const express = require("express");
const controller = require("../controllers/projectUpdate.controller");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");

const router = express.Router();
router.use(authMiddleware);

router.get(
  "/mine",
  authorizeRoles("employee"),
  controller.getMyProjectUpdates,
);
router.post("/", authorizeRoles("employee"), controller.createProjectUpdate);
router.get(
  "/",
  authorizeRoles("admin", "trainer"),
  controller.listProjectUpdates,
);

module.exports = router;
