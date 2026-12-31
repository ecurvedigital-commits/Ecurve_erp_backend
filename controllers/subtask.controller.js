const mongoose = require("mongoose");
const Subtask = require("../models/subtask.model");
const User = require("../models/user.model");
const ClientProject = require("../models/clientProject.model");
const ClientProjectAssignment = require("../models/clientProjectAssignment.model");
const { uploadToCloudinary } = require("../config/cloudinary");
const { getIndiaDateOf, getIndiaDayRange } = require("../utils/dailyWork");
const { isValidDateOnly } = require("../utils/clientProjectDailyTaskReport");
const Notification = require("../models/notification.model");
const { ASSIGNEE_ROLES, roleLabel } = require("../utils/roles");
const { REMOVED_ROLES } = require("../utils/roles");

const fail = (res, status, message) =>
  res.status(status).json({ success: false, message });
const serverError = (res, error) =>
  fail(res, 500, error.message || "Server error");
const text = (value) => (typeof value === "string" ? value.trim() : "");
const today = () => getIndiaDateOf(new Date());
const nextDay = (date) =>
  getIndiaDateOf(getIndiaDayRange(date).end.getTime() + 60 * 1000);

const populate = (query) =>
  query
    .populate("clientProjectId", "clientName projectName")
    .populate("employeeId", "name designation role")
    .populate("trainerId", "name");

const toView = (item) => {
  const state =
    item.status === "completed"
      ? "completed"
      : item.dueDate < today()
        ? "overdue"
        : item.carriedForward
          ? "ongoing"
          : "open";
  return {
    _id: item._id,
    title: item.title,
    details: item.details,
    projectName: item.clientProjectId?.projectName || "General task",
    clientName: item.clientProjectId?.clientName || "",
    employeeName: item.employeeId?.name || "Deleted user",
    employeeRole: roleLabel(item.employeeId?.role),
    trainerName: item.trainerId?.name || "",
    assignedDate: item.assignedDate,
    dueDate: item.dueDate,
    carriedForward: item.carriedForward,
    state,
    note: item.note,
    screenshotUrls: item.screenshotUrls,
    link: item.link || "",
    completedAt: item.completedAt,
  };
};

const getOptions = async (req, res) => {
  try {
    const [projects, employees] = await Promise.all([
      ClientProject.find({ completionPercentage: { $not: { $gte: 100 } } })
        .select("clientName projectName")
        .sort({ projectName: 1 })
        .lean(),
      User.find({
        role: { $in: ASSIGNEE_ROLES },
        isActive: { $ne: false },
        _id: { $ne: req.user.userId },
      })
        .select("name designation role")
        .sort({ role: 1, name: 1 })
        .lean(),
    ]);
    return res.json({
      success: true,
      projects,
      employees: employees.map((user) => ({
        ...user,
        roleLabel: roleLabel(user.role),
      })),
    });
  } catch (error) {
    return serverError(res, error);
  }
};

const createSubtask = async (req, res) => {
  try {
    const { clientProjectId, employeeId, title, details } = req.body || {};
    if (
      !mongoose.isValidObjectId(employeeId) ||
      (clientProjectId && !mongoose.isValidObjectId(clientProjectId)) ||
      !text(title)
    ) {
      return fail(res, 400, "Person and subtask are required");
    }
    const [project, employee] = await Promise.all([
      clientProjectId ? ClientProject.findById(clientProjectId) : null,
      User.findOne({
        _id: employeeId,
        role: { $in: ASSIGNEE_ROLES },
        isActive: { $ne: false },
      }),
    ]);
    if (clientProjectId && !project) {
      return fail(res, 404, "Project not found");
    }
    if (!employee) return fail(res, 404, "Active team member not found");

    // An employee has to be on the project to see it and upload work to it.
    if (project && employee.role === "employee") {
      await ClientProjectAssignment.updateOne(
        { clientProjectId: project._id, employeeId: employee._id },
        { $setOnInsert: { trainerId: req.user.userId } },
        { upsert: true },
      );
    }

    const date = today();
    const created = await Subtask.create({
      clientProjectId: project?._id || null,
      employeeId: employee._id,
      trainerId: req.user.userId,
      title: text(title),
      details: text(details),
      assignedDate: date,
      dueDate: date,
    });
    // The subtask is saved; a failed notification must not report otherwise.
    await Notification.create({
      recipientId: employee._id,
      senderId: req.user.userId,
      clientProjectId: project?._id || null,
      type: "subtask_assigned",
      title: "New subtask assigned",
      message: project
        ? `"${created.title}" on project "${project.projectName}" has been assigned to you.`
        : `"${created.title}" has been assigned to you.`,
    }).catch((error) =>
      console.error("Subtask notification failed:", error.message),
    );
    const data = await populate(Subtask.findById(created._id)).lean();
    return res.status(201).json({ success: true, data: toView(data) });
  } catch (error) {
    return serverError(res, error);
  }
};

const listSubtasks = async (req, res) => {
  try {
    const date = req.query.date || today();
    if (!isValidDateOnly(date)) return fail(res, 400, "date must be YYYY-MM-DD");
    const items = await populate(
      Subtask.find({ assignedDate: date }).sort({ createdAt: -1 }),
    ).lean();
    const current = items.filter(
      (item) => !REMOVED_ROLES.includes(item.employeeId?.role),
    );
    return res.json({ success: true, date, subtasks: current.map(toView) });
  } catch (error) {
    return serverError(res, error);
  }
};

const deleteSubtask = async (req, res) => {
  try {
    const removed = mongoose.isValidObjectId(req.params.subtaskId)
      ? await Subtask.findOneAndDelete({
          _id: req.params.subtaskId,
          status: "open",
        })
      : null;
    if (!removed) return fail(res, 404, "Open subtask not found");
    return res.json({ success: true });
  } catch (error) {
    return serverError(res, error);
  }
};

// Everything still open, plus what was finished today.
const getMySubtasks = async (req, res) => {
  try {
    const { start } = getIndiaDayRange(today());
    const items = await populate(
      Subtask.find({
        employeeId: req.user.userId,
        $or: [{ status: "open" }, { completedAt: { $gte: start } }],
      }).sort({ status: -1, dueDate: 1, createdAt: 1 }),
    ).lean();
    return res.json({ success: true, subtasks: items.map(toView) });
  } catch (error) {
    return serverError(res, error);
  }
};

const findMyOpenSubtask = (req) =>
  mongoose.isValidObjectId(req.params.subtaskId)
    ? Subtask.findOne({
        _id: req.params.subtaskId,
        employeeId: req.user.userId,
        status: "open",
      })
    : null;

const markOngoing = async (req, res) => {
  try {
    const item = await findMyOpenSubtask(req);
    if (!item) return fail(res, 404, "Open subtask not found");
    if (item.carriedForward) {
      return fail(
        res,
        409,
        "This subtask was already carried forward once. Complete it today.",
      );
    }
    const date = today();
    item.dueDate = nextDay(item.dueDate > date ? item.dueDate : date);
    item.carriedForward = true;
    await item.save();
    return res.json({ success: true, message: "Marked as ongoing" });
  } catch (error) {
    return serverError(res, error);
  }
};

const completeSubtask = async (req, res) => {
  try {
    const item = await findMyOpenSubtask(req);
    if (!item) return fail(res, 404, "Open subtask not found");
    const files = req.files || [];
    if (!files.length) {
      return fail(res, 400, "Attach at least one screenshot to complete it");
    }
    let link = text(req.body?.link);
    if (link) {
      if (!/^https?:\/\//i.test(link)) link = `https://${link}`;
      if (!URL.canParse(link) || /\s/.test(link)) {
        return fail(res, 400, "Enter a valid website link");
      }
    }
    item.link = link;
    item.screenshotUrls = await Promise.all(
      files.map((file) => uploadToCloudinary(file.buffer, "subtasks")),
    );
    item.note = text(req.body?.note);
    item.status = "completed";
    item.completedAt = new Date();
    await item.save();
    return res.json({ success: true, message: "Subtask completed" });
  } catch (error) {
    return serverError(res, error);
  }
};

module.exports = {
  getOptions,
  createSubtask,
  listSubtasks,
  deleteSubtask,
  getMySubtasks,
  markOngoing,
  completeSubtask,
};
