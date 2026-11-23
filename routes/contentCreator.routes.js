const express = require("express");
const { loginContentCreator } = require("../controllers/admin.controller");
const {
  getCreatorProfile,
  getCreatorDashboard,
  submitCreatorVideo,
} = require("../controllers/contentCreator.controller");
const { upload } = require("../config/cloudinary");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");
const requireActiveContentCreator = require("../middleware/contentCreatorActive.middleware");

const router = express.Router();

router.post("/login", upload.none(), loginContentCreator);
router.use(
  authMiddleware,
  authorizeRoles("content_creator"),
  requireActiveContentCreator,
);

router.get("/profile", getCreatorProfile);
router.get("/dashboard", getCreatorDashboard);
router.post("/videos", submitCreatorVideo);

module.exports = router;
