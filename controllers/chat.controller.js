const mongoose = require("mongoose");
const ChatMessage = require("../models/chatMessage.model");
const User = require("../models/user.model");
const { emitChatMessage } = require("../utils/chatSocket");
const { getGroupsForUser } = require("./chatGroup.controller");

const serverError = (res, error) =>
  res
    .status(500)
    .json({ success: false, message: error.message || "Server error" });

const invalidUser = (res) =>
  res.status(400).json({ success: false, message: "A valid user is required" });

// Everyone the signed-in user can chat with, with unread count and last message.
const getChatContacts = async (req, res) => {
  try {
    const me = new mongoose.Types.ObjectId(req.user.userId);
    const [users, conversations, groups] = await Promise.all([
      User.find({ _id: { $ne: me }, isActive: { $ne: false } })
        .select("name email role designation department")
        .sort({ name: 1 })
        .lean(),
      ChatMessage.aggregate([
        // group: null leaves out group messages
        { $match: { group: null, $or: [{ from: me }, { to: me }] } },
        { $sort: { createdAt: -1 } },
        {
          $group: {
            _id: { $cond: [{ $eq: ["$from", me] }, "$to", "$from"] },
            lastText: { $first: "$text" },
            lastAt: { $first: "$createdAt" },
            unread: {
              $sum: {
                $cond: [
                  { $and: [{ $eq: ["$to", me] }, { $eq: ["$readAt", null] }] },
                  1,
                  0,
                ],
              },
            },
          },
        },
      ]),
      getGroupsForUser(me),
    ]);

    const byUser = new Map(conversations.map((c) => [String(c._id), c]));
    return res.status(200).json({
      success: true,
      groups,
      data: users.map((user) => {
        const chat = byUser.get(String(user._id));
        return {
          ...user,
          lastText: chat?.lastText || "",
          lastAt: chat?.lastAt || null,
          unread: chat?.unread || 0,
        };
      }),
    });
  } catch (error) {
    return serverError(res, error);
  }
};

const markConversationRead = (me, other) =>
  ChatMessage.updateMany(
    { from: other, to: me, readAt: null },
    { $set: { readAt: new Date() } },
  );

// The latest 100 messages with one person; opening them marks them read.
const getChatMessages = async (req, res) => {
  try {
    const { userId: other } = req.params;
    if (!mongoose.isValidObjectId(other)) return invalidUser(res);
    const me = req.user.userId;
    const messages = await ChatMessage.find({
      $or: [
        { from: me, to: other },
        { from: other, to: me },
      ],
    })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    await markConversationRead(me, other);
    return res.status(200).json({ success: true, data: messages.reverse() });
  } catch (error) {
    return serverError(res, error);
  }
};

const readChatMessages = async (req, res) => {
  try {
    const { userId: other } = req.params;
    if (!mongoose.isValidObjectId(other)) return invalidUser(res);
    await markConversationRead(req.user.userId, other);
    return res.status(200).json({ success: true });
  } catch (error) {
    return serverError(res, error);
  }
};

const sendChatMessage = async (req, res) => {
  try {
    const { userId: to } = req.params;
    const text =
      typeof req.body?.text === "string" ? req.body.text.trim() : "";
    if (!mongoose.isValidObjectId(to) || to === String(req.user.userId)) {
      return invalidUser(res);
    }
    if (!text || text.length > 2000) {
      return res.status(400).json({
        success: false,
        message: "Message must be 1 to 2000 characters",
      });
    }
    if (!(await User.exists({ _id: to, isActive: { $ne: false } }))) {
      return res
        .status(404)
        .json({ success: false, message: "User not found" });
    }

    const message = await ChatMessage.create({
      from: req.user.userId,
      to,
      text,
    });
    emitChatMessage(message.toObject());
    return res.status(201).json({ success: true, data: message });
  } catch (error) {
    return serverError(res, error);
  }
};

module.exports = {
  getChatContacts,
  getChatMessages,
  readChatMessages,
  sendChatMessage,
};
