const express = require("express");
const {
  punchIn,
  punchOut,
  getTodayAttendance,
  getAttendanceRecords,
} = require("../controllers/attendance.controller");
const authMiddleware = require("../middleware/auth.middleware");

const router = express.Router();

router.use(authMiddleware);

router.post("/punch-in", punchIn);
router.post("/punch-out", punchOut);
router.get("/today", getTodayAttendance);
router.get("/records", getAttendanceRecords);

module.exports = router;
