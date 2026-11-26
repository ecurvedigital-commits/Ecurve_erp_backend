const express = require("express");
const { loginLeadGenerator } = require("../controllers/admin.controller");
const {
  getLeadGeneratorDashboard,
  getLeadGeneratorTasks,
  getLeadGeneratorSalary,
  submitLeadGeneratorTask,
} = require("../controllers/leadGenerator.controller");
const { upload } = require("../config/cloudinary");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");
const requireActiveLeadGenerator = require("../middleware/leadGeneratorActive.middleware");

const router = express.Router();

router.post("/login", upload.none(), loginLeadGenerator);
router.use(
  authMiddleware,
  authorizeRoles("lead_generator"),
  requireActiveLeadGenerator,
);

router.get("/dashboard", getLeadGeneratorDashboard);
router.get("/salary", getLeadGeneratorSalary);
router.get("/leads", getLeadGeneratorTasks);
router.post(
  "/leads",
  upload.single("screenshot"),
  submitLeadGeneratorTask,
);

module.exports = router;
