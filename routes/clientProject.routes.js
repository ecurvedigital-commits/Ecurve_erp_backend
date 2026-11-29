const express = require("express");
const {
  saveClientProject,
  getClientProjectDropdown,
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
router.delete("/:id", authorizeRoles("admin"), deleteClientProject);

module.exports = router;
