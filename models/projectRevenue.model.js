const mongoose = require("mongoose");

// One row per project per calendar month: how much that project earned.
const projectRevenueSchema = new mongoose.Schema(
  {
    project: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ClientProject",
      required: true,
      index: true,
    },
    month: { type: Number, required: true, min: 1, max: 12 },
    year: { type: Number, required: true, min: 2000, max: 2100 },
    amount: { type: Number, required: true, min: 0 },
    note: { type: String, trim: true, default: "" },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

projectRevenueSchema.index({ project: 1, month: 1, year: 1 }, { unique: true });

module.exports = mongoose.model("ProjectRevenue", projectRevenueSchema);
