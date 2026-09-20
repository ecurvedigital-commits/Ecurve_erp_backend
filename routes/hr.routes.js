const express = require("express");
const {
  getHrDashboard,
  getHrProfile,
  getAllEmployeeLeaves,
  updateLeaveStatus,
} = require("../controllers/hr.controller");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");

const router = express.Router();

router.use(authMiddleware, authorizeRoles("hr", "admin"));

router.get("/dashboard", getHrDashboard);
router.get("/profile", getHrProfile);
router.get("/leaves", getAllEmployeeLeaves);
router.patch("/leaves/status/:leaveId", updateLeaveStatus);

module.exports = router;
