const express = require("express");
const {
  getLeaveEmployees,
  getEmployeeMonthlyLeaveSummary,
  getAllEmployeeLeaves,
  updateLeaveStatus,
} = require("../controllers/leave.controller");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");

const router = express.Router();

// HR, Trainer aur Admin sabhi leaves dekh sakte hain aur update kar sakte hain
router.use(authMiddleware, authorizeRoles("hr", "trainer", "admin"));

// Sabhi leaves dekhna (query filter: ?status=pending)
router.get("/employees", getLeaveEmployees);
router.get("/employee-summary", getEmployeeMonthlyLeaveSummary);
router.get("/all", getAllEmployeeLeaves);

// Leave ko approve ya reject karna
router.patch("/status/:leaveId", updateLeaveStatus);

module.exports = router;
