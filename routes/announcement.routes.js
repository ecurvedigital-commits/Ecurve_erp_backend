const express = require("express");
const {
  getEmployeeListForAnnouncement,
  sendDirectAnnouncement,
  getAnnouncementsForUser,
} = require("../controllers/announcement.controller");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");

const router = express.Router();

router.use(authMiddleware);

// HR / Admin employee list fetch karega
router.get(
  "/employees-list",
  authorizeRoles("hr", "admin"),
  getEmployeeListForAnnouncement,
);

// HR / Admin specific employee ko message send karega
router.post(
  "/send-direct",
  authorizeRoles("hr", "admin"),
  sendDirectAnnouncement,
);

// Employee/User apna inbox/feed dekhega
router.get("/my-feed", getAnnouncementsForUser);

module.exports = router;
