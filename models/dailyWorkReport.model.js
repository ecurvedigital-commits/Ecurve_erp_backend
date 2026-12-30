const mongoose = require("mongoose");

// Day's work that is not tied to an assigned client project.
const dailyWorkReportSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    projectName: { type: String, required: true, trim: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    screenshotUrls: { type: [String], default: [] },
  },
  { timestamps: true },
);

dailyWorkReportSchema.index({ createdAt: 1, userId: 1 });

module.exports = mongoose.model("DailyWorkReport", dailyWorkReportSchema);
