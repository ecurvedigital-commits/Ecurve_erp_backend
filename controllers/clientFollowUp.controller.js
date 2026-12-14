const mongoose = require("mongoose");
const ClientFollowUp = require("../models/clientFollowUp.model");
const ClientProject = require("../models/clientProject.model");
const { isValidDateOnly, todayInIndia } = require("../utils/clientPromise");

const fail = (res, status, message) =>
  res.status(status).json({ success: false, message });

// Only the person who wrote a row (or the admin) may change it.
const canEdit = (row, user) =>
  user.role === "admin" || String(row.createdBy?._id || row.createdBy) === String(user.userId);

const serialize = (row, user) => ({
  _id: row._id,
  clientProjectId: row.clientProjectId,
  clientName: row.clientName,
  projectName: row.projectName,
  date: row.date,
  discussion: row.discussion,
  followUp: row.followUp,
  nextFollowUpDate: row.nextFollowUpDate,
  createdByName: row.createdBy?.name || "",
  canEdit: canEdit(row, user),
});

// Validates the editable columns that are present in the body.
const readFields = (body = {}) => {
  const fields = {};
  if (body.discussion !== undefined) {
    if (typeof body.discussion !== "string" || !body.discussion.trim()) {
      return { error: "Write what was discussed on the call" };
    }
    fields.discussion = body.discussion.trim();
  }
  if (body.followUp !== undefined) {
    if (typeof body.followUp !== "string") return { error: "followUp must be text" };
    fields.followUp = body.followUp.trim();
  }
  if (body.nextFollowUpDate !== undefined) {
    if (body.nextFollowUpDate !== "" && !isValidDateOnly(body.nextFollowUpDate)) {
      return { error: "Next follow-up date must be YYYY-MM-DD" };
    }
    fields.nextFollowUpDate = body.nextFollowUpDate;
  }
  return { fields };
};

const listFollowUps = async (req, res) => {
  try {
    const { date } = req.query;
    if (date && !isValidDateOnly(date)) return fail(res, 400, "date must be YYYY-MM-DD");
    const rows = await ClientFollowUp.find(date ? { date } : {})
      .populate("createdBy", "name")
      .sort({ date: -1, createdAt: -1 })
      .limit(1000)
      .lean();
    return res.status(200).json({
      success: true,
      today: todayInIndia(),
      data: rows.map((row) => serialize(row, req.user)),
    });
  } catch (error) {
    return fail(res, 500, error.message || "Server error");
  }
};

const createFollowUp = async (req, res) => {
  try {
    const { clientProjectId, discussion, date = todayInIndia() } = req.body || {};
    if (!mongoose.isValidObjectId(clientProjectId)) return fail(res, 400, "Select a client");
    if (discussion === undefined) return fail(res, 400, "Write what was discussed on the call");
    if (!isValidDateOnly(date) || date > todayInIndia()) {
      return fail(res, 400, "Call date must be today or earlier");
    }
    const { fields, error } = readFields(req.body);
    if (error) return fail(res, 400, error);
    const client = await ClientProject.findById(clientProjectId);
    if (!client) return fail(res, 404, "Client not found");

    const row = await ClientFollowUp.create({
      ...fields,
      clientProjectId: client._id,
      clientName: client.clientName,
      projectName: client.projectName,
      date,
      createdBy: req.user.userId,
    });
    return res.status(201).json({ success: true, data: serialize(row, req.user) });
  } catch (error) {
    return fail(res, 500, error.message || "Server error");
  }
};

const findOwnRow = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    fail(res, 400, "Valid follow-up ID is required");
    return null;
  }
  const row = await ClientFollowUp.findById(req.params.id);
  if (!row) {
    fail(res, 404, "Follow-up not found");
    return null;
  }
  if (!canEdit(row, req.user)) {
    fail(res, 403, "You can only change your own entries");
    return null;
  }
  return row;
};

const updateFollowUp = async (req, res) => {
  try {
    const row = await findOwnRow(req, res);
    if (!row) return null;
    const { fields, error } = readFields(req.body);
    if (error) return fail(res, 400, error);
    row.set(fields);
    await row.save();
    return res.status(200).json({ success: true, data: serialize(row, req.user) });
  } catch (error) {
    return fail(res, 500, error.message || "Server error");
  }
};

const deleteFollowUp = async (req, res) => {
  try {
    const row = await findOwnRow(req, res);
    if (!row) return null;
    await row.deleteOne();
    return res.status(200).json({ success: true });
  } catch (error) {
    return fail(res, 500, error.message || "Server error");
  }
};

module.exports = { listFollowUps, createFollowUp, updateFollowUp, deleteFollowUp };
