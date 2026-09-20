const express = require("express");
const {
  getEmployeeDashboard,
  getEmployeeProfile,
  applyLeave,
  getMyLeaves,
} = require("../controllers/employee.controller");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");

const router = express.Router();

router.use(authMiddleware, authorizeRoles("employee", "admin"));

router.get("/dashboard", getEmployeeDashboard);
router.get("/profile", getEmployeeProfile);

// Leave routes for Employee
router.post("/leave/apply", applyLeave);
router.get("/leave/my-leaves", getMyLeaves);

module.exports = router;
