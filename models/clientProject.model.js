const mongoose = require("mongoose");

const clientProjectSchema = new mongoose.Schema(
  {
    clientName: { type: String, required: true },
    projectName: { type: String, required: true },
    completionPercentage: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model("ClientProject", clientProjectSchema);
