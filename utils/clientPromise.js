const mongoose = require("mongoose");
const User = require("../models/user.model");
const Notification = require("../models/notification.model");

const isValidDateOnly = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

const todayInIndia = () =>
  new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

// Returns a sorted, de-duplicated list of dates, or null when any value is invalid.
const normalizeDates = (value) => {
  if (!Array.isArray(value) || value.length === 0) return null;
  if (!value.every(isValidDateOnly)) return null;
  return [...new Set(value)].sort();
};

// Older promises only have lastDate, so treat that as their single due day.
const getPromiseDates = (promise) =>
  Array.isArray(promise.dates) && promise.dates.length > 0
    ? promise.dates
    : promise.lastDate
      ? [promise.lastDate]
      : [];

// "8 Creatives" means a target of 8, "8 Reels 4 Creatives" means 12; anything else is one job.
const COUNTED_WORK =
  /(\d+)\s*(creatives?|reels?|posts?|videos?|banners?|flyers?|posters?|thumbnails?|carousels?|stories|story|designs?|shorts|blogs?)/gi;

const MAX_TARGET = 40;

// Writes a new count into the text ("4 Creatives" -> "8 Creatives") when it holds just one number.
const withCount = (text, count) => {
  const matches = [...text.matchAll(COUNTED_WORK)];
  if (matches.length !== 1) return text;
  const { index } = matches[0];
  return text.slice(0, index) + count + text.slice(index + matches[0][1].length);
};

const getTarget = (promise) => {
  if (promise.targetCount) return promise.targetCount;
  const total = [...String(promise.promise || "").matchAll(COUNTED_WORK)].reduce(
    (sum, match) => sum + Number(match[1]),
    0,
  );
  return Math.max(1, total);
};

const refreshPromiseStatus = (promise) => {
  const dates = getPromiseDates(promise);
  const done = new Set(promise.completedDates || []);
  const allDone = dates.length > 0 && dates.every((date) => done.has(date));
  promise.status = allDone ? "completed" : "pending";
  promise.completedAt = allDone ? promise.completedAt || new Date() : null;
};

const serializePromise = (client, promise, usersById = new Map()) => {
  const dates = getPromiseDates(promise);
  const pick = (id) => {
    if (!id) return null;
    const user = usersById.get(String(id._id || id));
    return user
      ? { _id: user._id, name: user.name, role: user.role }
      : id._id
        ? { _id: id._id, name: id.name, role: id.role }
        : null;
  };
  const history = promise.assignmentHistory || [];
  const chainIds = history.length
    ? [history[0].from, ...history.map((step) => step.to)]
    : promise.assignedTo
      ? [promise.assignedBy, promise.assignedTo]
      : [];
  const assignmentChain = chainIds
    .map(pick)
    .filter(Boolean)
    .filter((user, i, list) => i === 0 || String(user._id) !== String(list[i - 1]._id));
  const target = getTarget(promise);
  return {
    target,
    doneCount:
      promise.status === "completed" ? target : Math.min(promise.doneCount || 0, target),
    proofs: (promise.proofs || []).map(({ url, count, at, slot, title, description }, index) => ({
      url,
      count,
      at,
      slot: slot ?? index,
      title: title || "",
      description: description || "",
    })),
    assignmentChain,
    proofScreenshot: promise.proofScreenshot || "",
    proofSubmittedAt: promise.proofSubmittedAt || null,
    _id: promise._id,
    activeClientId: client._id,
    clientName: client.clientName,
    projectName: client.projectName,
    promise: promise.promise,
    dates,
    lastDate: promise.lastDate,
    completedDates: promise.completedDates || [],
    status: promise.status || "pending",
    completionNote: promise.completionNote || "",
    completedAt: promise.completedAt || null,
    assignedAt: promise.assignedAt || null,
    assignedTo: pick(promise.assignedTo),
    assignedBy: pick(promise.assignedBy),
    createdAt: promise.createdAt,
  };
};

const loadUsersMap = async (clients) => {
  const ids = new Set();
  clients.forEach((client) =>
    (client.promises || []).forEach((promise) => {
      if (promise.assignedTo) ids.add(String(promise.assignedTo._id || promise.assignedTo));
      if (promise.assignedBy) ids.add(String(promise.assignedBy._id || promise.assignedBy));
      (promise.assignmentHistory || []).forEach((step) => {
        if (step.from) ids.add(String(step.from));
        if (step.to) ids.add(String(step.to));
      });
    }),
  );
  if (ids.size === 0) return new Map();
  const users = await User.find({ _id: { $in: [...ids] } }).select("name role").lean();
  return new Map(users.map((user) => [String(user._id), user]));
};

const formatDateList = (dates) => dates.join(", ");

const notifyPromiseAssigned = async ({ client, promise, assigneeId, senderId }) => {
  if (!assigneeId) return;
  const dates = getPromiseDates(promise);
  const base = {
    senderId,
    clientProjectId: client.clientProjectId || null,
    type: "promise_assigned",
  };
  const about = `Client "${client.clientName}" (${client.projectName}): ${promise.promise}`;
  const sender = await User.findById(senderId).select("name role").lean();
  const byCoordinator = sender?.role === "meeting_coordinator";
  const notifications = [];

  if (String(assigneeId) !== String(senderId)) {
    notifications.push({
      ...base,
      recipientId: assigneeId,
      title: byCoordinator
        ? "Meeting Coordinator assigned you a promise"
        : "Client promise assigned",
      message: `${about} - due ${formatDateList(dates)}. Please fulfil this as soon as possible.`,
    });
  }

  // Admins and trainers are told about anything the Meeting Coordinator hands out.
  if (byCoordinator) {
    const assignee = await User.findById(assigneeId).select("name").lean();
    const watchers = await User.find({
      role: { $in: ["admin", "trainer"] },
      isActive: { $ne: false },
    }).select("_id");
    watchers
      .filter((user) => String(user._id) !== String(assigneeId))
      .forEach((user) =>
        notifications.push({
          ...base,
          recipientId: user._id,
          title: "Assigned by Meeting Coordinator",
          message: `Meeting Coordinator ${sender.name} assigned this to ${assignee?.name || "a team member"}. ${about}.`,
        }),
      );
  }

  if (notifications.length) await Notification.insertMany(notifications);
};

// Tells the admins, and whoever handed the promise out, about progress on it.
// Trainers are included when the Meeting Coordinator did the handing out.
const notifyPromiseCompleted = async ({ client, promise, senderId, progress = "" }) => {
  const admins = await User.find({ role: "admin", isActive: { $ne: false } }).select("_id");
  const recipients = new Set(admins.map((admin) => String(admin._id)));
  if (promise.assignedBy) {
    recipients.add(String(promise.assignedBy));
    const assigner = await User.findById(promise.assignedBy).select("role").lean();
    if (assigner?.role === "meeting_coordinator") {
      const trainers = await User.find({ role: "trainer", isActive: { $ne: false } }).select("_id");
      trainers.forEach((trainer) => recipients.add(String(trainer._id)));
    }
  }
  recipients.delete(String(senderId));
  if (recipients.size === 0) return;
  await Notification.insertMany(
    [...recipients].map((recipientId) => ({
      recipientId,
      senderId,
      clientProjectId: client.clientProjectId || null,
      type: "promise_completed",
      title: progress ? "Client promise progress" : "Client promise completed",
      message: `Client "${client.clientName}" (${client.projectName}): ${promise.promise} ${progress ? `is at ${progress}` : "is completed"}.`,
    })),
  );
};

// Which roles may receive a promise from the given role.
const ASSIGNABLE_ROLES = {
  admin: ["admin", "trainer", "employee"],
  trainer: ["admin", "trainer", "employee"],
  meeting_coordinator: ["admin", "trainer", "employee"],
};

const resolveAssignee = async ({ assigneeId, actor }) => {
  if (!mongoose.isValidObjectId(assigneeId)) {
    return { error: "A valid assignee is required" };
  }
  const allowed = ASSIGNABLE_ROLES[actor.role] || [];
  const user = await User.findOne({
    _id: assigneeId,
    role: { $in: allowed },
    isActive: { $ne: false },
  }).select("_id name role");
  if (!user) {
    return { error: "You cannot assign a promise to this user" };
  }
  return { user };
};

module.exports = {
  isValidDateOnly,
  todayInIndia,
  normalizeDates,
  getPromiseDates,
  getTarget,
  withCount,
  MAX_TARGET,
  refreshPromiseStatus,
  serializePromise,
  loadUsersMap,
  notifyPromiseAssigned,
  notifyPromiseCompleted,
  resolveAssignee,
  ASSIGNABLE_ROLES,
};
