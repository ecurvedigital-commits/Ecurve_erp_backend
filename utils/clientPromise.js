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
  return {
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
    }),
  );
  if (ids.size === 0) return new Map();
  const users = await User.find({ _id: { $in: [...ids] } }).select("name role").lean();
  return new Map(users.map((user) => [String(user._id), user]));
};

const formatDateList = (dates) => dates.join(", ");

const notifyPromiseAssigned = async ({ client, promise, assigneeId, senderId }) => {
  if (!assigneeId || String(assigneeId) === String(senderId)) return;
  const dates = getPromiseDates(promise);
  await Notification.create({
    recipientId: assigneeId,
    senderId,
    clientProjectId: client.clientProjectId || null,
    type: "promise_assigned",
    title: "Client promise assigned",
    message: `Client "${client.clientName}" (${client.projectName}): ${promise.promise} - due ${formatDateList(dates)}. Please fulfil this as soon as possible.`,
  });
};

// Which roles may receive a promise from the given role.
const ASSIGNABLE_ROLES = {
  admin: ["admin", "trainer", "employee"],
  trainer: ["trainer", "employee"],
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
  refreshPromiseStatus,
  serializePromise,
  loadUsersMap,
  notifyPromiseAssigned,
  resolveAssignee,
  ASSIGNABLE_ROLES,
};
