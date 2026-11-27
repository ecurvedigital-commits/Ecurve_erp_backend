const mongoose = require("mongoose");

const leadGeneratorTaskSchema = new mongoose.Schema(
  {
    leadGeneratorId: {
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
    title: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
    },
    screenshotUrl: {
      type: String,
      required: true,
    },
    rateAtSubmission: {
      type: Number,
      required: true,
      min: 0.01,
    },
    incentiveAmount: {
      type: Number,
      default: 0,
      min: 0,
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
    meetingStatus: {
      type: String,
      enum: ["pending", "in_discussion", "rejected", "successful"],
      default: null,
    },
    meetingStatusScreenshotUrl: {
      type: String,
      default: null,
    },
    meetingStatusUpdatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    meetingStatusUpdatedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model("LeadGeneratorTask", leadGeneratorTaskSchema);
