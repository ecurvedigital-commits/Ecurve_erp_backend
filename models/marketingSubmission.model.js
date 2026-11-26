const mongoose = require("mongoose");

const marketingSubmissionSchema = new mongoose.Schema(
  {
    targetId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "MarketingTarget",
      required: true,
      index: true,
    },
    marketingEmployeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    trainerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    assignmentScope: {
      type: String,
      enum: ["trainer", "all_trainers"],
      default: "trainer",
      index: true,
    },
    workDate: {
      type: String,
      required: true,
    },
    channel: {
      type: String,
      enum: ["email", "whatsapp", "combined"],
      default: "combined",
      required: true,
    },
    activityCount: {
      type: Number,
      min: 0,
      default: 0,
    },
    emailsSent: {
      type: Number,
      min: 0,
      default: 0,
    },
    whatsappMessagesSent: {
      type: Number,
      min: 0,
      default: 0,
    },
    description: {
      type: String,
      required: true,
      trim: true,
    },
    attachmentUrl: {
      type: String,
      default: "",
    },
    reviewStatus: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
      index: true,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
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

marketingSubmissionSchema.index(
  { targetId: 1, workDate: 1, channel: 1 },
  { unique: true },
);

module.exports = mongoose.model(
  "MarketingSubmission",
  marketingSubmissionSchema,
);
