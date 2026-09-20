const express = require("express");
const {
  loginAdmin,
  loginHr,
  loginTrainer,
  loginEmployee,
  createAdmin,
  createEmployee,
  createHr,
  createTrainer,
  getAllUsers,
  getAdminDashboard,
  getAllTrainers,
  assignProjectToTrainer,
  getAllProjects,
  getStaffAttendanceReview,
  adjustStaffSalary,
} = require("../controllers/admin.controller");
const { upload } = require("../config/cloudinary");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");

const router = express.Router();

router.post("/login", upload.none(), loginAdmin);
router.post("/register", upload.single("profilePhoto"), createAdmin);
router.post("/hr/login", upload.none(), loginHr);
router.post("/trainer/login", upload.none(), loginTrainer);
router.post("/employee/login", upload.none(), loginEmployee);

router.use(authMiddleware, authorizeRoles("admin"));

router.post("/create-admin", upload.single("profilePhoto"), createAdmin);
router.post("/create-employee", upload.single("profilePhoto"), createEmployee);
router.post("/create-hr", upload.single("profilePhoto"), createHr);
router.post("/create-trainer", upload.single("profilePhoto"), createTrainer);
router.get("/users", getAllUsers);
router.get("/dashboard", getAdminDashboard);

router.get("/trainers", getAllTrainers);
router.post(
  "/assign-project",
  upload.single("attachment"),
  assignProjectToTrainer,
);
router.get("/projects", getAllProjects);

router.get("/staff-review/:userId", getStaffAttendanceReview);
router.put("/adjust-salary/:userId", adjustStaffSalary);

module.exports = router;
