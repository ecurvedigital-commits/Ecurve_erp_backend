const express = require("express");
const {
  punchIn,
  punchOut,
  getTodayAttendance,
  getAttendanceRecords,
} = require("../controllers/attendance.controller");
const authMiddleware = require("../middleware/auth.middleware");
const { upload } = require("../config/cloudinary");

const router = express.Router();
router.use(authMiddleware);

router.post("/punch-in", upload.single("image"), punchIn);
router.post("/punch-out", upload.single("image"), punchOut);
router.get("/today", getTodayAttendance);
router.get("/records", getAttendanceRecords);

module.exports = router;
