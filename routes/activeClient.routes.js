const express = require("express");
const {
  createActiveClientProject,
  getAllActiveClients,
  assignTaskToActiveClient,
  getEmployeeAssignedProjects,
  submitDailyResponsibility,
  deleteActiveClientProject,
} = require("../controllers/activeClient.controller");
const { upload } = require("../config/cloudinary");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");

const router = express.Router();

router.use(authMiddleware);

router.post("/assign", authorizeRoles("admin"), createActiveClientProject);
router.get("/all", authorizeRoles("admin", "hr"), getAllActiveClients);
router.post(
  "/:projectId/tasks",
  authorizeRoles("admin"),
  assignTaskToActiveClient,
);
router.delete("/:id", authorizeRoles("admin"), deleteActiveClientProject);

router.get(
  "/my-projects",
  authorizeRoles("employee"),
  getEmployeeAssignedProjects,
);
router.post(
  "/submit-daily",
  authorizeRoles("employee"),
  upload.single("screenshot"),
  submitDailyResponsibility,
);

module.exports = router;
