const express = require("express");
const {
  getChatContacts,
  getChatMessages,
  readChatMessages,
  sendChatMessage,
} = require("../controllers/chat.controller");
const authMiddleware = require("../middleware/auth.middleware");

const router = express.Router();
router.use(authMiddleware);

router.get("/contacts", getChatContacts);
router.get("/messages/:userId", getChatMessages);
router.post("/messages/:userId", sendChatMessage);
router.post("/messages/:userId/read", readChatMessages);

module.exports = router;
