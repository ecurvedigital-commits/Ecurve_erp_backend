const express = require("express");
const {
  getProjectRevenue,
  saveProjectRevenue,
} = require("../controllers/projectRevenue.controller");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");

const router = express.Router();

router.use(authMiddleware, authorizeRoles("admin"));

router.get("/", getProjectRevenue);
router.put("/", saveProjectRevenue);

module.exports = router;
