const express = require("express");
const {
  listFollowUps,
  createFollowUp,
  updateFollowUp,
  deleteFollowUp,
} = require("../controllers/clientFollowUp.controller");
const { listClients } = require("../controllers/clientPromise.controller");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");
const requireActiveMeetingCoordinator = require("../middleware/meetingCoordinatorActive.middleware");

const router = express.Router();

router.use(authMiddleware);
router.use((req, res, next) =>
  req.user.role === "meeting_coordinator"
    ? requireActiveMeetingCoordinator(req, res, next)
    : next(),
);

const viewers = authorizeRoles("admin", "trainer", "meeting_coordinator");
const writers = authorizeRoles("admin", "meeting_coordinator");

router.get("/", viewers, listFollowUps);
router.get("/clients", viewers, listClients);
router.post("/", writers, createFollowUp);
router.patch("/:id", writers, updateFollowUp);
router.delete("/:id", writers, deleteFollowUp);

module.exports = router;
