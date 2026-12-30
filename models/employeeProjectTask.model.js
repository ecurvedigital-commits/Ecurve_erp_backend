const mongoose = require("mongoose");

const employeeProjectTaskSchema = new mongoose.Schema(
  {
    assignmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ClientProjectAssignment",
      required: true,
    },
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
    trainerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    title: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    // First screenshot, kept so older clients keep working.
    screenshotUrl: { type: String, default: "" },
    screenshotUrls: { type: [String], default: [] },
  },
  { timestamps: true },
);

employeeProjectTaskSchema.index({ assignmentId: 1, createdAt: -1 });
employeeProjectTaskSchema.index({ trainerId: 1, createdAt: -1 });

module.exports = mongoose.model("EmployeeProjectTask", employeeProjectTaskSchema);
