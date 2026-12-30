const mongoose = require("mongoose");
const ProjectUpdate = require("../models/projectUpdate.model");
const ClientProjectAssignment = require("../models/clientProjectAssignment.model");
require("../models/clientProject.model");

// These need no explanation; every other status is a problem that does.
const REASON_OPTIONAL = ["in_progress", "ready_for_handover"];

const fail = (res, status, message) =>
  res.status(status).json({ success: false, message });
const serverError = (res, error) =>
  fail(res, 500, error.message || "Server error");

// Newest update of each project, keyed by project id.
const latestByProject = async (projectIds) => {
  const updates = await ProjectUpdate.find(
    projectIds ? { clientProjectId: { $in: projectIds } } : {},
  )
    .sort({ createdAt: -1 })
    .populate("employeeId", "name")
    .populate("clientProjectId", "clientName projectName completionPercentage")
    .lean();

  const latest = new Map();
  for (const update of updates) {
    const project = update.clientProjectId;
    if (!project || latest.has(String(project._id))) continue;
    latest.set(String(project._id), {
      projectId: project._id,
      projectName: project.projectName,
      clientName: project.clientName,
      completionPercentage: project.completionPercentage || 0,
      status: update.status,
      reason: update.reason,
      updatedBy: update.employeeId?.name || "Deleted user",
      updatedAt: update.createdAt,
    });
  }
  return latest;
};

const getMyProjectUpdates = async (req, res) => {
  try {
    const assignments = await ClientProjectAssignment.find({
      employeeId: req.user.userId,
    })
      .populate("clientProjectId", "clientName projectName completionPercentage")
      .lean();
    const projects = assignments
      .map((item) => item.clientProjectId)
      .filter((project) => project && !(project.completionPercentage >= 100));
    const latest = await latestByProject(projects.map((project) => project._id));

    return res.json({
      success: true,
      projects: projects.map((project) => ({
        projectId: project._id,
        projectName: project.projectName,
        clientName: project.clientName,
        latest: latest.get(String(project._id)) || null,
      })),
    });
  } catch (error) {
    return serverError(res, error);
  }
};

const createProjectUpdate = async (req, res) => {
  try {
    const { projectId, status } = req.body || {};
    const reason =
      typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
    if (
      !mongoose.isValidObjectId(projectId) ||
      !ProjectUpdate.STATUSES.includes(status)
    ) {
      return fail(res, 400, "Project and status are required");
    }
    if (!reason && !REASON_OPTIONAL.includes(status)) {
      return fail(res, 400, "Write the reason for this status");
    }
    const assigned = await ClientProjectAssignment.exists({
      clientProjectId: projectId,
      employeeId: req.user.userId,
    });
    if (!assigned) return fail(res, 404, "Assigned project not found");

    await ProjectUpdate.create({
      clientProjectId: projectId,
      employeeId: req.user.userId,
      status,
      reason: reason.slice(0, 1000),
    });
    return res.status(201).json({ success: true, message: "Status updated" });
  } catch (error) {
    return serverError(res, error);
  }
};

// Current state of every running project that has been reported on.
const listProjectUpdates = async (req, res) => {
  try {
    const projects = [...(await latestByProject()).values()].filter(
      (project) => project.completionPercentage < 100,
    );
    return res.json({ success: true, projects });
  } catch (error) {
    return serverError(res, error);
  }
};

module.exports = {
  getMyProjectUpdates,
  createProjectUpdate,
  listProjectUpdates,
};
