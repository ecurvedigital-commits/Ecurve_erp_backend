const express = require("express");
const {
  saveClientProject,
  getClientProjectDropdown,
} = require("../controllers/clientProject.controller");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");

const router = express.Router();

router.use(authMiddleware);

router.post("/add", authorizeRoles("admin"), saveClientProject);
router.get(
  "/list",
  authorizeRoles("admin", "hr", "employee"),
  getClientProjectDropdown,
);

module.exports = router;
