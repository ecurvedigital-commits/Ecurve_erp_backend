const mongoose = require("mongoose");

const clientProjectSchema = new mongoose.Schema(
  {
    clientName: { type: String, required: true },
    projectName: { type: String, required: true },
  },
  { timestamps: true },
);

module.exports = mongoose.model("ClientProject", clientProjectSchema);
