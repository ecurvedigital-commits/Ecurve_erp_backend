const express = require("express");
const {
  getHrDashboard,
  getHrProfile,
  getAllEmployeeLeaves,
  updateLeaveStatus,
  hrPunchIn,
  hrPunchOut,
  getHrTodayAttendance,
  getHrActiveClientsReport,
} = require("../controllers/hr.controller");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");
const { upload } = require("../config/cloudinary");

const router = express.Router();

router.use(authMiddleware, authorizeRoles("hr", "admin"));

router.get("/dashboard", getHrDashboard);
router.get("/profile", getHrProfile);
router.get("/leaves", getAllEmployeeLeaves);
router.patch("/leaves/status/:leaveId", updateLeaveStatus);

router.post("/punch-in", upload.single("image"), hrPunchIn);
router.post("/punch-out", upload.single("image"), hrPunchOut);
router.get("/today-attendance", getHrTodayAttendance);

router.get("/active-clients-report", getHrActiveClientsReport);

module.exports = router;
