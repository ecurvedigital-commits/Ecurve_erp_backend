const express = require("express");
const {
  getChatContacts,
  getChatMessages,
  readChatMessages,
  sendChatMessage,
} = require("../controllers/chat.controller");
const {
  createGroup,
  updateGroup,
  getGroupMessages,
  readGroupMessages,
  sendGroupMessage,
} = require("../controllers/chatGroup.controller");
const authMiddleware = require("../middleware/auth.middleware");
const authorizeRoles = require("../middleware/role.middleware");

const router = express.Router();
router.use(authMiddleware);

router.get("/contacts", getChatContacts);
router.get("/messages/:userId", getChatMessages);
router.post("/messages/:userId", sendChatMessage);
router.post("/messages/:userId/read", readChatMessages);

// Only admins and trainers create or change groups.
router.post("/groups", authorizeRoles("admin", "trainer"), createGroup);
router.patch(
  "/groups/:groupId",
  authorizeRoles("admin", "trainer"),
  updateGroup,
);
router.get("/groups/:groupId/messages", getGroupMessages);
router.post("/groups/:groupId/messages", sendGroupMessage);
router.post("/groups/:groupId/messages/read", readGroupMessages);

module.exports = router;
