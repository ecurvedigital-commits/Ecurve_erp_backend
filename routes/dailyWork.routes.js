const express = require("express");
const multer = require("multer");
const {
  getMyProjectOptions,
  submitDailyWork,
  getDailyWorkReport,
  downloadDailyWorkPdf,
} = require("../controllers/dailyWork.controller");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");

const router = express.Router();
router.use(authMiddleware);

const screenshots = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 10 },
  fileFilter: (req, file, done) =>
    file.mimetype.startsWith("image/")
      ? done(null, true)
      : done(new Error("Only image screenshots are allowed")),
}).array("screenshots", 10);

router.get("/projects", getMyProjectOptions);
router.post(
  "/",
  (req, res, next) =>
    screenshots(req, res, (error) =>
      error
        ? res.status(400).json({ success: false, message: error.message })
        : next(),
    ),
  submitDailyWork,
);
router.get("/report", authorizeRoles("admin", "trainer"), getDailyWorkReport);
router.get(
  "/report/pdf",
  authorizeRoles("admin", "trainer"),
  downloadDailyWorkPdf,
);

module.exports = router;
