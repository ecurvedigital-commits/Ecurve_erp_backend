const express = require("express");
const { loginMarketingEmployee } = require("../controllers/admin.controller");
const {
  getTodayAttendance,
  getMyAttendanceRecords,
} = require("../controllers/attendance.controller");
const { getMySalary } = require("../controllers/employee.controller");
const {
  getMarketingDashboard,
  getMarketingProfile,
  updateMarketingProfile,
  deleteMarketingProfile,
  getMarketingSubmissions,
  submitMarketingWork,
} = require("../controllers/marketing.controller");
const { upload } = require("../config/cloudinary");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");
const requireActiveMarketingEmployee = require("../middleware/marketingEmployeeActive.middleware");

const router = express.Router();

router.post("/login", upload.none(), loginMarketingEmployee);
router.use(
  authMiddleware,
  authorizeRoles("marketing_employee"),
  requireActiveMarketingEmployee,
);

router.get("/dashboard", getMarketingDashboard);
router.get("/profile", getMarketingProfile);
router.patch(
  "/profile",
  upload.single("profilePhoto"),
  updateMarketingProfile,
);
router.delete("/profile", deleteMarketingProfile);
router.get("/attendance/today", getTodayAttendance);
router.get("/attendance", getMyAttendanceRecords);
router.get("/salary", getMySalary);
router.get("/submissions", getMarketingSubmissions);
router.post("/submissions", upload.single("attachment"), submitMarketingWork);

module.exports = router;
