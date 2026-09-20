const express = require("express");
const {
  punchIn,
  getTodayAttendance,
} = require("../controllers/attendance.controller");
const authMiddleware = require("../middleware/auth.middleware");

const router = express.Router();

router.use(authMiddleware);

router.post("/punch-in", punchIn);
router.get("/today", getTodayAttendance);

module.exports = router;
