const mongoose = require("mongoose");

// A month's salary slip as it was sent. Sending again replaces it, so
// corrected attendance reaches the slip.
const salarySlipSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    year: { type: Number, required: true },
    monthIndex: { type: Number, required: true, min: 0, max: 11 },
    data: { type: mongoose.Schema.Types.Mixed, required: true },
    sentBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

salarySlipSchema.index({ userId: 1, year: 1, monthIndex: 1 }, { unique: true });

module.exports = mongoose.model("SalarySlip", salarySlipSchema);
