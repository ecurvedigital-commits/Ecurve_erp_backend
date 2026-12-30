const mongoose = require("mongoose");

const STATUSES = [
  "in_progress",
  "client_pending",
  "stuck",
  "handover_delayed",
  "ready_for_handover",
];

// What an employee reports about a project. Every report is kept; the newest
// one is the project's current state.
const projectUpdateSchema = new mongoose.Schema(
  {
    clientProjectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ClientProject",
      required: true,
    },
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    status: { type: String, enum: STATUSES, required: true },
    reason: { type: String, trim: true, default: "", maxlength: 1000 },
  },
  { timestamps: true },
);

projectUpdateSchema.index({ clientProjectId: 1, createdAt: -1 });

const ProjectUpdate = mongoose.model("ProjectUpdate", projectUpdateSchema);
ProjectUpdate.STATUSES = STATUSES;

module.exports = ProjectUpdate;
