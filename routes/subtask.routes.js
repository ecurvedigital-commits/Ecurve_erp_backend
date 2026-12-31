const express = require("express");
const controller = require("../controllers/subtask.controller");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");
const screenshotUpload = require("../utils/screenshotUpload");
const { ASSIGNEE_ROLES } = require("../utils/roles");

const router = express.Router();
router.use(authMiddleware);

const trainer = authorizeRoles("trainer");
const assignee = authorizeRoles(...ASSIGNEE_ROLES);

router.get("/options", trainer, controller.getOptions);
router.get("/mine", assignee, controller.getMySubtasks);
router.get("/", authorizeRoles("admin", "trainer"), controller.listSubtasks);
router.post("/", trainer, controller.createSubtask);
router.delete("/:subtaskId", trainer, controller.deleteSubtask);
router.patch("/:subtaskId/ongoing", assignee, controller.markOngoing);
router.post(
  "/:subtaskId/complete",
  assignee,
  screenshotUpload,
  controller.completeSubtask,
);

module.exports = router;
