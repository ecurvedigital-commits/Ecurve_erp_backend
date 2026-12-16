const mongoose = require("mongoose");
const ActiveClient = require("../models/activeClient.model");
const User = require("../models/user.model");
const ClientProject = require("../models/clientProject.model");
const { uploadToCloudinary } = require("../config/cloudinary");
const {
  todayInIndia,
  isValidDateOnly,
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
} = require("../utils/clientPromise");

// These roles may tick work off, change its count and upload for anyone.
const MANAGERS = ["admin", "trainer", "meeting_coordinator"];

// Adds per-viewer permission flags so the UI never has to guess.
const withPermissions = (row, user) => {
  const mine = Boolean(row.assignedTo) && String(row.assignedTo._id) === String(user.userId);
  return {
    ...row,
    mine,
    canComplete: MANAGERS.includes(user.role) || mine,
    canAssign:
      row.status !== "completed" &&
      (user.role === "admin" ||
        (["trainer", "meeting_coordinator"].includes(user.role) &&
          (row.assignedTo?.role !== "admin" ||
            String(row.assignedBy?._id) === String(user.userId)))),
  };
};

const fail = (res, status, message) =>
  res.status(status).json({ success: false, message });

// admin & trainer see every promise (trainers hand them out); employees only their own.
const listPromises = async (req, res) => {
  try {
    const { role, userId } = req.user;
    const filter =
      role === "employee"
        ? { "promises.assignedTo": userId }
        : { "promises.0": { $exists: true } };

    const clients = await ActiveClient.find(filter)
      .select("clientName projectName clientProjectId promises")
      .lean();
    const usersById = await loadUsersMap(clients);

    const rows = [];
    clients.forEach((client) =>
      client.promises.forEach((promise) => {
        if (role === "employee" && String(promise.assignedTo) !== String(userId)) {
          return;
        }
        rows.push(withPermissions(serializePromise(client, promise, usersById), req.user));
      }),
    );

    rows.sort((a, b) => {
      if (a.status !== b.status) return a.status === "pending" ? -1 : 1;
      const nextA = a.dates.find((d) => !a.completedDates.includes(d)) || a.lastDate;
      const nextB = b.dates.find((d) => !b.completedDates.includes(d)) || b.lastDate;
      return String(nextA).localeCompare(String(nextB));
    });

    return res.status(200).json({
      success: true,
      today: todayInIndia(),
      total: rows.length,
      data: rows,
    });
  } catch (error) {
    return fail(res, 500, error.message || "Server error");
  }
};

const listAssignees = async (req, res) => {
  try {
    const roles = ASSIGNABLE_ROLES[req.user.role] || [];
    const users = await User.find({
      role: { $in: roles },
      isActive: { $ne: false },
    })
      .select("_id name email role designation")
      .sort({ name: 1 })
      .lean();
    return res.status(200).json({
      success: true,
      selfId: req.user.userId,
      data: users,
    });
  } catch (error) {
    return fail(res, 500, error.message || "Server error");
  }
};

// Clients a new promise can be recorded against.
const listClients = async (req, res) => {
  try {
    const clients = await ClientProject.find()
      .select("clientName projectName")
      .sort({ clientName: 1 })
      .lean();
    return res.status(200).json({ success: true, data: clients });
  } catch (error) {
    return fail(res, 500, error.message || "Server error");
  }
};

const findPromise = async (req, res) => {
  const { clientId, promiseId } = req.params;
  if (!mongoose.isValidObjectId(clientId) || !mongoose.isValidObjectId(promiseId)) {
    fail(res, 400, "Valid active client ID and promise ID are required");
    return null;
  }
  const client = await ActiveClient.findById(clientId);
  const promise = client?.promises.id(promiseId);
  if (!promise) {
    fail(res, 404, "Promise not found");
    return null;
  }
  return { client, promise };
};

const respondWithPromise = async (req, res, client, promise, message) => {
  const usersById = await loadUsersMap([client.toObject()]);
  return res.status(200).json({
    success: true,
    message,
    data: withPermissions(serializePromise(client, promise, usersById), req.user),
  });
};

const assignPromise = async (req, res) => {
  try {
    const found = await findPromise(req, res);
    if (!found) return null;
    const { client, promise } = found;
    const { assigneeId } = req.body || {};

    const resolved = await resolveAssignee({ assigneeId, actor: req.user });
    if (resolved.error) return fail(res, 400, resolved.error);

    if (
      req.user.role !== "admin" &&
      promise.assignedTo &&
      String(promise.assignedBy) !== String(req.user.userId)
    ) {
      const current = await User.findById(promise.assignedTo).select("role");
      if (current?.role === "admin") {
        return fail(res, 403, "This promise is assigned to the admin");
      }
    }
    if (promise.status === "completed") {
      return fail(res, 400, "This promise is already completed");
    }

    promise.assignmentHistory.push({ from: req.user.userId, to: resolved.user._id });
    promise.assignedTo = resolved.user._id;
    promise.assignedBy = req.user.userId;
    promise.assignedAt = new Date();
    await client.save();

    await notifyPromiseAssigned({
      client,
      promise,
      assigneeId: resolved.user._id,
      senderId: req.user.userId,
    });

    return respondWithPromise(
      req,
      res,
      client,
      promise,
      `Promise assigned to ${resolved.user.name}`,
    );
  } catch (error) {
    return fail(res, 500, error.message || "Server error");
  }
};

// Raises or lowers how many pieces a promise needs, e.g. 4 creatives to 8.
const updatePromiseTarget = async (req, res) => {
  try {
    const found = await findPromise(req, res);
    if (!found) return null;
    const { client, promise } = found;
    const target = Number(req.body?.target);
    const oldTarget = getTarget(promise);
    const done =
      promise.status === "completed" ? oldTarget : Math.min(promise.doneCount || 0, oldTarget);

    if (!Number.isInteger(target) || target < 1 || target > MAX_TARGET) {
      return fail(res, 400, `Count must be a whole number from 1 to ${MAX_TARGET}`);
    }
    if (target < done) {
      return fail(res, 400, `${done} already done, so the count cannot be lower than that`);
    }

    promise.promise = withCount(promise.promise, target);
    promise.targetCount = target;
    promise.doneCount = done;
    promise.completedDates = done >= target ? getPromiseDates(promise) : [];
    refreshPromiseStatus(promise);
    await client.save();

    return respondWithPromise(req, res, client, promise, `Count changed to ${target}`);
  } catch (error) {
    return fail(res, 500, error.message || "Server error");
  }
};

// Marks one scheduled day (default: today / first pending day) as done, or undoes it.
const completePromise = async (req, res) => {
  try {
    const found = await findPromise(req, res);
    if (!found) return null;
    const { client, promise } = found;
    const { date, note } = req.body || {};
    const undo = [true, "true"].includes(req.body?.undo);
    const title = String(req.body?.title || "").trim();
    const description = String(req.body?.description || "").trim();

    const isAssignee =
      promise.assignedTo && String(promise.assignedTo) === String(req.user.userId);
    const isManager = MANAGERS.includes(req.user.role);
    if (!isManager && !isAssignee) {
      return fail(res, 403, "Only the assigned person can update this promise");
    }
    // Undoing clears the screenshot, so only its owner or the admin may do that.
    if (undo && promise.proofScreenshot && !isAssignee && req.user.role !== "admin" && getTarget(promise) === 1) {
      return fail(res, 400, "Work with an uploaded screenshot cannot be unticked");
    }

    const dates = getPromiseDates(promise);
    const done = new Set(promise.completedDates || []);
    let target = date;
    if (target !== undefined && !isValidDateOnly(target)) {
      return fail(res, 400, "date must be a valid YYYY-MM-DD date");
    }
    if (!target) {
      const today = todayInIndia();
      target = dates.includes(today)
        ? today
        : dates.find((d) => !done.has(d)) || dates[dates.length - 1];
    }
    if (!dates.includes(target)) {
      return fail(res, 400, "That date is not part of this promise");
    }

    const wasCompleted = promise.status === "completed";
    if (req.file && !req.file.mimetype.startsWith("image/")) {
      return fail(res, 400, "The screenshot must be an image");
    }
    if (req.file && (!title || !description)) {
      return fail(res, 400, "Add a title and description for the screenshot");
    }
    // Assignees need proof; managers may tick work off without it.
    const needsProof = !undo && !isManager;
    const total = getTarget(promise);
    // A promise with a quantity is filled up one piece per screenshot.
    const counted = total > 1;

    // A manager ticking the box, rather than one date, covers the whole job.
    const wholeJob = isManager && !date && !req.file;
    const slot = counted ? promise.doneCount || 0 : 0;

    if (counted && !undo) {
      if (wasCompleted || (promise.doneCount || 0) >= total) {
        return fail(res, 400, "This promise is already completed");
      }
      if (needsProof && !req.file) {
        return fail(res, 400, "Upload a screenshot to record progress");
      }
      promise.doneCount = (promise.doneCount || 0) + 1;
      if (promise.doneCount >= total) dates.forEach((d) => done.add(d));
    } else if (counted) {
      // Takes back the last tick. A box holding a screenshot stays.
      const last = Math.min(promise.doneCount || 0, total) - 1;
      if (!isManager || last < 0) {
        return fail(res, 403, "There is no tick you can remove");
      }
      if (promise.proofs.some((proof, index) => (proof.slot ?? index) === last)) {
        return fail(res, 400, "Work with an uploaded screenshot cannot be unticked");
      }
      done.clear();
      promise.doneCount = last;
    } else if (undo) {
      if (wholeJob) done.clear();
      else done.delete(target);
    } else if (wholeJob) {
      dates.forEach((d) => done.add(d));
    } else {
      done.add(target);
    }

    const completes = !undo && !wasCompleted && dates.every((d) => done.has(d));
    if (completes && needsProof && !req.file) {
      return fail(res, 400, "Upload a screenshot to complete this promise");
    }
    if (undo && !counted) {
      promise.proofScreenshot = "";
      promise.proofSubmittedAt = null;
      promise.proofs = [];
    } else if (req.file) {
      promise.proofScreenshot = await uploadToCloudinary(req.file.buffer, "promise_proofs");
      promise.proofSubmittedAt = new Date();
      promise.proofs.push({
        url: promise.proofScreenshot,
        count: 1,
        slot,
        title,
        description,
        by: req.user.userId,
        at: promise.proofSubmittedAt,
      });
    }
    promise.completedDates = [...done];
    if (typeof note === "string" && note.trim()) {
      promise.completionNote = note.trim();
    }
    promise.completedAt = null;
    refreshPromiseStatus(promise);
    await client.save();
    const progressed = counted && !undo && !completes;
    if (completes || progressed) {
      await notifyPromiseCompleted({
        client,
        promise,
        senderId: req.user.userId,
        progress: progressed ? `${promise.doneCount}/${total}` : "",
      });
    }

    return respondWithPromise(
      req,
      res,
      client,
      promise,
      promise.status === "completed" ? "Promise completed" : "Progress saved",
    );
  } catch (error) {
    return fail(res, 500, error.message || "Server error");
  }
};

module.exports = {
  listPromises,
  listAssignees,
  listClients,
  assignPromise,
  updatePromiseTarget,
  completePromise,
};
