const express = require("express");
const {
  createActiveClientProject,
  getAllActiveClients,
  getActiveClientOptions,
  createActiveClientPromise,
  getActiveClientPromises,
  updateActiveClientPromise,
  deleteActiveClientPromise,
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
router.get(
  "/admin-list",
  authorizeRoles("admin"),
  getActiveClientOptions,
);
router.post(
  "/:id/promises",
  authorizeRoles("admin"),
  createActiveClientPromise,
);
router.get(
  "/:id/promises",
  authorizeRoles("admin"),
  getActiveClientPromises,
);
router.patch(
  "/:id/promises/:promiseId",
  authorizeRoles("admin"),
  updateActiveClientPromise,
);
router.delete(
  "/:id/promises/:promiseId",
  authorizeRoles("admin"),
  deleteActiveClientPromise,
);
router.get("/all", authorizeRoles("admin", "hr"), getAllActiveClients);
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
