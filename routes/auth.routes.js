const express = require("express");
const {
  createEmployee,
  createHr,
  createTrainer,
  getAllUsers,
  getAdminDashboard,
} = require("../controllers/admin.controller");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");

const router = express.Router();

router.use(authMiddleware, authorizeRoles("admin"));

router.post("/create-employee", createEmployee);
router.post("/create-hr", createHr);
router.post("/create-trainer", createTrainer);
router.get("/users", getAllUsers);
router.get("/dashboard", getAdminDashboard);

module.exports = router;
