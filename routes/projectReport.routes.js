const express = require("express");
const { getMonthlyProjectReport } = require("../controllers/projectReport.controller");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");

const router = express.Router();

router.get(
  "/projects",
  authMiddleware,
  authorizeRoles("admin", "trainer"),
  getMonthlyProjectReport,
);

module.exports = router;
