const express = require("express");
const {
  loginEmployee,
  getEmployeeDashboard,
  getEmployeeProfile,
} = require("../controllers/employee.controller");
const { upload } = require("../config/cloudinary");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");

const router = express.Router();

router.post("/login", upload.none(), loginEmployee);

router.use(authMiddleware, authorizeRoles("employee", "admin"));

router.get("/dashboard", getEmployeeDashboard);
router.get("/profile", getEmployeeProfile);

module.exports = router;
