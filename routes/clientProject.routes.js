const express = require("express");
const {
  saveClientProject,
  getClientProjectDropdown,
  getClientProjectById,
  updateClientProject,
  updateClientProjectProgress,
  deleteClientProject,
} = require("../controllers/clientProject.controller");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");

const router = express.Router();

router.use(authMiddleware);

router.post("/add", authorizeRoles("admin", "trainer"), saveClientProject);
router.get(
  "/list",
  authorizeRoles("admin", "hr", "employee", "trainer"),
  getClientProjectDropdown,
);
router.get("/:id", authorizeRoles("admin", "trainer"), getClientProjectById);
router.patch(
  "/:id",
  authorizeRoles("admin", "trainer"),
  updateClientProject,
);
router.patch(
  "/:id/progress",
  authorizeRoles("admin", "trainer"),
  updateClientProjectProgress,
);
router.delete("/:id", authorizeRoles("admin", "trainer"), deleteClientProject);

module.exports = router;
