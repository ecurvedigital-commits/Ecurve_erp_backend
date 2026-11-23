const mongoose = require("mongoose");

const contentCreatorTaskSchema = new mongoose.Schema(
  {
    creatorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    trainerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    topic: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
    },
    title: {
      type: String,
      trim: true,
      default: "",
    },
    script: {
      type: String,
      trim: true,
      default: "",
    },
    scheduleType: {
      type: String,
      enum: ["daily", "weekly", "monthly"],
      default: "daily",
    },
    periodStart: {
      type: String,
      default: null,
    },
    periodEnd: {
      type: String,
      default: null,
    },
    periodMonth: {
      type: String,
      default: null,
    },
    videoCount: {
      type: Number,
      min: 1,
      default: 1,
      validate: Number.isInteger,
    },
    logoUrl: {
      type: String,
      default: "",
    },
    status: {
      type: String,
      enum: ["Assigned", "In Progress", "Completed"],
      default: "Assigned",
    },
    completedAt: {
      type: Date,
      default: null,
    },
    completedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    taskDate: {
      type: String,
      required: true,
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model("ContentCreatorTask", contentCreatorTaskSchema);
