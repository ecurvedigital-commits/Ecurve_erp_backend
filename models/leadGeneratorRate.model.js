const mongoose = require("mongoose");

const leadGeneratorRateSchema = new mongoose.Schema(
  {
    leadGeneratorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
    trainerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    perLeadRate: {
      type: Number,
      required: true,
      min: 0.01,
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model("LeadGeneratorRate", leadGeneratorRateSchema);
