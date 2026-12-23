const mongoose = require("mongoose");

const TASK_TYPES = ["email", "one_to_one", "meeting_followup"];

const meetingCoordinatorTaskSchema = new mongoose.Schema(
  {
    coordinatorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    taskDate: {
      type: String,
      required: true,
      index: true,
    },
    // Older records were free-form meeting logs; they have no taskType.
    taskType: {
      type: String,
      enum: TASK_TYPES,
      default: "meeting_followup",
      index: true,
    },
    // How many emails / one-to-one messages / follow-ups the evidence covers.
    count: {
      type: Number,
      min: 0,
      default: 0,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      trim: true,
      default: "",
    },
    // First screenshot, kept so older clients keep working.
    screenshotUrl: {
      type: String,
      required: true,
    },
    screenshotUrls: {
      type: [String],
      default: [],
    },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
      index: true,
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    reviewComment: {
      type: String,
      trim: true,
      default: "",
    },
  },
  { timestamps: true },
);

const MeetingCoordinatorTask = mongoose.model(
  "MeetingCoordinatorTask",
  meetingCoordinatorTaskSchema,
);

MeetingCoordinatorTask.TASK_TYPES = TASK_TYPES;

module.exports = MeetingCoordinatorTask;
