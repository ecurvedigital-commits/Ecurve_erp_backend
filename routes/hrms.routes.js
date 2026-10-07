const express = require("express");
const {
  getHrmsEmployees,
  getHrmsMonthlyReport,
  getHrmsYearlyReport,
} = require("../controllers/hrms.controller");
const authMiddleware = require("../middleware/auth.middleware");

const router = express.Router();

router.use(authMiddleware);

router.get("/employees", getHrmsEmployees);
router.get("/monthly-report", getHrmsMonthlyReport);
router.get("/yearly-report", getHrmsYearlyReport);

module.exports = router;
