const mongoose = require("mongoose");

const marketingTargetSchema = new mongoose.Schema(
  {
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
    assignedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    assignmentScope: {
      type: String,
      enum: ["trainer", "all_trainers"],
      default: "trainer",
      index: true,
    },
    periodType: {
      type: String,
      enum: ["daily", "weekly", "monthly"],
      required: true,
    },
    periodStart: {
      type: String,
      required: true,
    },
    periodEnd: {
      type: String,
      required: true,
    },
    emailTarget: {
      type: Number,
      min: 0,
      required: true,
    },
    whatsappTarget: {
      type: Number,
      min: 0,
      required: true,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  { timestamps: true },
);

marketingTargetSchema.index(
  { marketingEmployeeId: 1, trainerId: 1, periodType: 1, periodStart: 1 },
  { unique: true },
);

module.exports = mongoose.model("MarketingTarget", marketingTargetSchema);
