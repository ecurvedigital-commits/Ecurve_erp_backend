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

const promiseSchema = new mongoose.Schema({
  promise: { type: String, required: true, trim: true },
  lastDate: { type: String, required: true },
  // Every day (YYYY-MM-DD) on which this promise must be worked on.
  dates: [{ type: String }],
  completedDates: [{ type: String }],
  status: {
    type: String,
    enum: ["pending", "completed"],
    default: "pending",
  },
  assignedTo: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    default: null,
  },
  assignedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    default: null,
  },
  assignedAt: { type: Date, default: null },
  completedAt: { type: Date, default: null },
  completionNote: { type: String, trim: true, default: "" },
  // Units finished so far, for promises such as "8 Reels".
  doneCount: { type: Number, default: 0, min: 0 },
  // Set when the count is changed by hand; otherwise it is read from the promise text.
  targetCount: { type: Number, default: null, min: 1 },
  proofs: [
    {
      url: { type: String, required: true },
      count: { type: Number, default: 1 },
      // Which box (0-based) this screenshot fills.
      slot: { type: Number },
      title: { type: String, trim: true, default: "" },
      description: { type: String, trim: true, default: "" },
      by: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      at: { type: Date, default: Date.now },
    },
  ],
  // Screenshot uploaded as proof when the promise is completed.
  proofScreenshot: { type: String, default: "" },
  proofSubmittedAt: { type: Date, default: null },
  // Who handed the promise to whom, oldest first.
  assignmentHistory: [
    {
      from: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      to: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      at: { type: Date, default: Date.now },
    },
  ],
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  createdAt: { type: Date, default: Date.now },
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
    monthYear: { type: String, required: true },
    tasks: [taskSchema],
    promises: [promiseSchema],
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
