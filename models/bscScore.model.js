const mongoose = require("mongoose");
const { METRIC_KEYS } = require("../utils/bsc");

const metricSchema = new mongoose.Schema(
  {
    key: { type: String, enum: METRIC_KEYS, required: true },
    // Points this metric is worth for this employee (all weights add up to 100)
    weight: { type: Number, required: true, min: 0, max: 100 },
    // Achievement in percent (0-100)
    achievement: { type: Number, required: true, min: 0, max: 100 },
  },
  { _id: false },
);

const bscScoreSchema = new mongoose.Schema(
  {
    employee: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    month: { type: Number, required: true, min: 1, max: 12 },
    year: { type: Number, required: true },
    metrics: { type: [metricSchema], default: [] },
    total: { type: Number, default: 0 },
    remarks: { type: String, trim: true, default: "" },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

bscScoreSchema.index({ employee: 1, month: 1, year: 1 }, { unique: true });

module.exports = mongoose.model("BscScore", bscScoreSchema);
