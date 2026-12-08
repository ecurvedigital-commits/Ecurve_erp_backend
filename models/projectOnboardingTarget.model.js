const mongoose = require("mongoose");

const projectOnboardingTargetSchema = new mongoose.Schema(
  {
    month: {
      type: String,
      required: true,
      match: /^\d{4}-(0[1-9]|1[0-2])$/,
      unique: true,
    },
    targetProjects: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isInteger,
    },
    // { website: 60, seo: 10, ... }. targetProjects is the sum of these.
    categoryTargets: {
      type: Map,
      of: { type: Number, min: 0, validate: Number.isInteger },
      default: {},
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model(
  "ProjectOnboardingTarget",
  projectOnboardingTargetSchema,
);
