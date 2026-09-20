const express = require("express");
const {
  getEmployeeDashboard,
  getEmployeeProfile,
} = require("../controllers/employee.controller");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");

const router = express.Router();

router.use(authMiddleware, authorizeRoles("employee", "admin"));

router.get("/dashboard", getEmployeeDashboard);
router.get("/profile", getEmployeeProfile);

module.exports = router;
