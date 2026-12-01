const express = require("express");
const {
  punchIn,
  punchOut,
  getTodayAttendance,
  getTodayAbsentEmployees,
  getAttendanceRecords,
  getTrainerAttendanceEmployees,
  correctTrainerAttendance,
} = require("../controllers/attendance.controller");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");
const { upload } = require("../config/cloudinary");

const router = express.Router();
router.use(authMiddleware);

const selfieUpload = upload.fields([
  { name: "image", maxCount: 1 },
  { name: "selfie", maxCount: 1 },
]);

router.post("/punch-in", selfieUpload, punchIn);
router.post("/punch-out", selfieUpload, punchOut);
router.get("/today", getTodayAttendance);
router.get(
  "/absent-today",
  authorizeRoles("admin", "trainer"),
  getTodayAbsentEmployees,
);
router.get(
  "/trainer/employees",
  authorizeRoles("trainer"),
  getTrainerAttendanceEmployees,
);
router.patch(
  "/trainer/records/correction",
  authorizeRoles("trainer"),
  correctTrainerAttendance,
);
router.patch(
  "/trainer/records/:attendanceId/correction",
  authorizeRoles("trainer"),
  correctTrainerAttendance,
);
router.get("/records", getAttendanceRecords);

module.exports = router;
