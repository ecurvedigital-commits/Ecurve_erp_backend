const mongoose = require("mongoose");
const { PROJECT_CATEGORY_KEYS } = require("../utils/projectCategories");

const clientProjectSchema = new mongoose.Schema(
  {
    clientName: { type: String, required: true },
    projectName: { type: String, required: true },
    // Not required: projects saved before categories existed have none.
    category: { type: String, enum: PROJECT_CATEGORY_KEYS },
    description: { type: String, trim: true, default: "" },
    completionPercentage: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

module.exports = mongoose.model("ClientProject", clientProjectSchema);
