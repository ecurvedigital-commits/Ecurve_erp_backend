const mongoose = require("mongoose");
const ChatGroup = require("../models/chatGroup.model");
const ChatMessage = require("../models/chatMessage.model");
const User = require("../models/user.model");
const { emitToUsers } = require("../utils/chatSocket");

const fail = (res, status, message) =>
  res.status(status).json({ success: false, message });

// Groups of one user, with unread count and last message.
const getGroupsForUser = async (userId) => {
  const groups = await ChatGroup.find({ members: userId })
    .populate("members", "name email role")
    .lean();

  return Promise.all(
    groups.map(async (group) => {
      const readAt = group.lastRead?.[String(userId)] || new Date(0);
      const [last, unread] = await Promise.all([
        ChatMessage.findOne({ group: group._id })
          .sort({ createdAt: -1 })
          .lean(),
        ChatMessage.countDocuments({
          group: group._id,
          from: { $ne: userId },
          createdAt: { $gt: readAt },
        }),
      ]);
      return {
        _id: group._id,
        name: group.name,
        members: group.members,
        isGroup: true,
        lastText: last?.text || "",
        lastAt: last?.createdAt || group.createdAt,
        unread,
      };
    }),
  );
};

// Returns the name and member ids from the request, or an error message.
const readGroupInput = async (req) => {
  const name =
    typeof req.body?.name === "string" ? req.body.name.trim() : "";
  if (!name || name.length > 60) {
    return { error: "Group name must be 1 to 60 characters" };
  }
  const requested = Array.isArray(req.body?.memberIds)
    ? req.body.memberIds.filter((id) => mongoose.isValidObjectId(id))
    : [];
  const members = await User.distinct("_id", {
    _id: { $in: [...requested, req.user.userId] },
    isActive: { $ne: false },
  });
  if (members.length < 2) {
    return { error: "Select at least one member" };
  }
  return { name, members };
};

const createGroup = async (req, res) => {
  try {
    const { name, members, error } = await readGroupInput(req);
    if (error) return fail(res, 400, error);
    const group = await ChatGroup.create({
      name,
      members,
      createdBy: req.user.userId,
    });
    emitToUsers(members, "chat:group", { _id: group._id });
    return res.status(201).json({ success: true, data: group });
  } catch (error) {
    return fail(res, 500, error.message || "Server error");
  }
};

// Loads the group only if the signed-in user belongs to it.
const withGroup = (handler) => async (req, res) => {
  try {
    const { groupId } = req.params;
    const group = mongoose.isValidObjectId(groupId)
      ? await ChatGroup.findOne({ _id: groupId, members: req.user.userId })
      : null;
    if (!group) return fail(res, 404, "Group not found");
    return await handler(req, res, group);
  } catch (error) {
    return fail(res, 500, error.message || "Server error");
  }
};

const updateGroup = withGroup(async (req, res, group) => {
  const { name, members, error } = await readGroupInput(req);
  if (error) return fail(res, 400, error);

  const before = group.members.map(String);
  // New members start with nothing unread.
  members
    .filter((id) => !before.includes(String(id)))
    .forEach((id) => group.lastRead.set(String(id), new Date()));
  group.name = name;
  group.members = members;
  await group.save();

  emitToUsers([...before, ...members], "chat:group", { _id: group._id });
  return res.status(200).json({ success: true, data: group });
});

const markGroupRead = (groupId, userId) =>
  ChatGroup.updateOne(
    { _id: groupId },
    { $set: { [`lastRead.${userId}`]: new Date() } },
    { timestamps: false },
  );

const getGroupMessages = withGroup(async (req, res, group) => {
  const messages = await ChatMessage.find({ group: group._id })
    .populate("from", "name")
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
  await markGroupRead(group._id, req.user.userId);
  return res.status(200).json({
    success: true,
    data: messages.reverse().map((message) => ({
      ...message,
      from: message.from?._id || null,
      fromName: message.from?.name || "Deleted user",
    })),
  });
});

const readGroupMessages = withGroup(async (req, res, group) => {
  await markGroupRead(group._id, req.user.userId);
  return res.status(200).json({ success: true });
});

const sendGroupMessage = withGroup(async (req, res, group) => {
  const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  if (!text || text.length > 2000) {
    return fail(res, 400, "Message must be 1 to 2000 characters");
  }
  const [message, sender] = await Promise.all([
    ChatMessage.create({ from: req.user.userId, group: group._id, text }),
    User.findById(req.user.userId).select("name").lean(),
  ]);
  const data = { ...message.toObject(), fromName: sender?.name || "" };
  emitToUsers(group.members, "chat:message", data);
  return res.status(201).json({ success: true, data });
});

module.exports = {
  getGroupsForUser,
  createGroup,
  updateGroup,
  getGroupMessages,
  readGroupMessages,
  sendGroupMessage,
};
