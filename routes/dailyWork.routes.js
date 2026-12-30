const express = require("express");
const {
  getMyProjectOptions,
  submitDailyWork,
  getDailyWorkReport,
  downloadDailyWorkPdf,
} = require("../controllers/dailyWork.controller");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");
const screenshotUpload = require("../utils/screenshotUpload");

const router = express.Router();
router.use(authMiddleware);

router.get("/projects", getMyProjectOptions);
router.post("/", screenshotUpload, submitDailyWork);
router.get("/report", authorizeRoles("admin", "trainer"), getDailyWorkReport);
router.get(
  "/report/pdf",
  authorizeRoles("admin", "trainer"),
  downloadDailyWorkPdf,
);

module.exports = router;
