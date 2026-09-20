const express = require("express");
const {
  assignTask,
  getAllTasks,
  getTrainerTasks,
  updateTaskStatus,
} = require("../controllers/task.controller");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");

const router = express.Router();

router.use(authMiddleware);

router.post("/assign", authorizeRoles("admin", "hr"), assignTask);
router.get("/all", authorizeRoles("admin", "hr"), getAllTasks);
router.get("/my-tasks", authorizeRoles("trainer"), getTrainerTasks);
router.put("/update-status/:taskId", updateTaskStatus);

module.exports = router;
