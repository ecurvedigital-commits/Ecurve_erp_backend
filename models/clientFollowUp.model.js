const mongoose = require("mongoose");

// One row per client call: what was discussed and what happens next.
const clientFollowUpSchema = new mongoose.Schema(
  {
    clientProjectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ClientProject",
      required: true,
    },
    clientName: { type: String, required: true },
    projectName: { type: String, default: "" },
    date: { type: String, required: true }, // YYYY-MM-DD, India time
    discussion: { type: String, required: true, trim: true, maxlength: 2000 },
    followUp: { type: String, trim: true, default: "", maxlength: 2000 },
    nextFollowUpDate: { type: String, default: "" },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  { timestamps: true },
);

clientFollowUpSchema.index({ date: -1, createdAt: -1 });

module.exports = mongoose.model("ClientFollowUp", clientFollowUpSchema);
