const mongoose = require("mongoose");

// One "Employee of the Month" per month/year.
const bscAwardSchema = new mongoose.Schema(
  {
    month: { type: Number, required: true, min: 1, max: 12 },
    year: { type: Number, required: true },
    employee: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    declaredBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    note: { type: String, trim: true, default: "" },
  },
  { timestamps: true },
);

bscAwardSchema.index({ month: 1, year: 1 }, { unique: true });

module.exports = mongoose.model("BscAward", bscAwardSchema);
