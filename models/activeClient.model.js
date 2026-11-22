const mongoose = require("mongoose");

const taskSchema = new mongoose.Schema({
  week: { type: String, required: true },
  days: [{ type: String, required: true }],
  text: { type: String, required: true },
  assignee: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
});

const activeClientSchema = new mongoose.Schema(
  {
    clientProjectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ClientProject",
      default: null,
    },
    clientName: { type: String, required: true },
    projectName: { type: String, required: true },
    description: { type: String },
    startDate: { type: String },
    endDate: { type: String },
    monthYear: { type: String, required: true },
    tasks: [taskSchema],
    submissions: [
      {
        employeeId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        taskId: { type: mongoose.Schema.Types.ObjectId },
        taskText: { type: String },
        comment: { type: String },
        screenshot: { type: String },
        submittedAt: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true },
);

module.exports = mongoose.model("ActiveClient", activeClientSchema);
