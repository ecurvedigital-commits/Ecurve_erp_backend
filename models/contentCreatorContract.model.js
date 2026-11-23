const mongoose = require("mongoose");

const contentCreatorContractSchema = new mongoose.Schema(
  {
    creatorId: {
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
    monthlyVideoTarget: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isInteger,
    },
    monthlySalary: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model(
  "ContentCreatorContract",
  contentCreatorContractSchema,
);
